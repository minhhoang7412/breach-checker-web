interface Env {
  BREACH_CACHE?: KVNamespace; // Tùy chọn: gắn KV để cache kết quả 24h
}

interface BreachRecord {
  targetEmail: string;
  breachName: string;
  domain: string;
  breachDate: string;
  exposedRecords: number;
  passwordRisk: string;
  industry: string;
  exposedData: string;
  description: string;
  apiSource: string;
}

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CACHE_TTL_SECONDS = 86400; // 24 giờ

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const email = (url.searchParams.get('email') || '').trim().toLowerCase();

  if (!EMAIL_REGEX.test(email)) {
    return jsonResponse({ error: 'Địa chỉ email không hợp lệ.' }, 400);
  }

  // 1. Kiểm tra Cache theo mã băm SHA-256 (không lưu email thô vào KV)
  const cacheKey = `email:${await sha256Hex(email)}`;
  if (env.BREACH_CACHE) {
    const cached = await env.BREACH_CACHE.get(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached);
      return jsonResponse({ ...parsed, cached: true }, 200);
    }
  }

  // 2. Gọi song song 3 nguồn API
  const [xonRes, lcRes, hrRes] = await Promise.all([
    fetchXposedOrNot(email),
    fetchLeakCheck(email),
    fetchHudsonRock(email),
  ]);

  const warnings = [xonRes.warning, lcRes.warning, hrRes.warning].filter(Boolean) as string[];
  const combined: BreachRecord[] = [...xonRes.records];

  // Gộp LeakCheck và khử trùng lặp với XposedOrNot
  for (const lc of lcRes.records) {
    const existing = combined.find(
      (x) =>
        x.breachName.toLowerCase() === lc.breachName.toLowerCase() ||
        (x.domain !== 'Không rõ' && x.domain.toLowerCase() === lc.breachName.toLowerCase())
    );
    if (existing) {
      existing.apiSource += ' + LeakCheck';
      if (existing.breachDate === 'Không rõ' && lc.breachDate !== 'Không rõ') {
        existing.breachDate = lc.breachDate;
      }
    } else {
      combined.push(lc);
    }
  }

  // Giữ riêng cảnh báo Infostealer từ Hudson Rock
  combined.push(...hrRes.records);
  combined.sort((a, b) => b.breachDate.localeCompare(a.breachDate));

  const payload = { email, records: combined, warnings, cached: false };

  // Chỉ cache khi cả 3 API đều không lỗi để tránh lưu kết quả thiếu
  if (env.BREACH_CACHE && warnings.length === 0) {
    await env.BREACH_CACHE.put(cacheKey, JSON.stringify(payload), {
      expirationTtl: CACHE_TTL_SECONDS,
    });
  }

  return jsonResponse(payload, 200);
};

async function fetchXposedOrNot(email: string) {
  const records: BreachRecord[] = [];
  try {
    const res = await fetch(
      `https://api.xposedornot.com/v1/breach-analytics?email=${encodeURIComponent(email)}`,
      { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(12000) }
    );

    if (res.status === 404) return { records, warning: null };
    if (res.status === 429) return { records, warning: 'XposedOrNot đang giới hạn tốc độ (429).' };
    if (!res.ok) return { records, warning: `XposedOrNot trả về HTTP ${res.status}.` };

    const data: any = await res.json();
    const details = data?.ExposedBreaches?.breaches_details;
    if (Array.isArray(details)) {
      for (const item of details) {
        records.push({
          targetEmail: email,
          breachName: item.breach || 'Không rõ',
          domain: item.domain || 'Không rõ',
          breachDate: item.xposed_date || 'Không rõ',
          exposedRecords: Number(item.xposed_records) || 0,
          passwordRisk: translateRisk(item.password_risk),
          industry: item.industry || 'Không rõ',
          exposedData: String(item.xposed_data || 'Không rõ').replace(/;/g, ', '),
          description: item.details || 'Không có mô tả chi tiết.',
          apiSource: 'XposedOrNot',
        });
      }
    }
    return { records, warning: null };
  } catch (err: any) {
    return { records, warning: `XposedOrNot lỗi kết nối: ${err?.message || 'Timeout'}` };
  }
}

async function fetchLeakCheck(email: string) {
  const records: BreachRecord[] = [];
  try {
    const res = await fetch(
      `https://leakcheck.io/api/public?check=${encodeURIComponent(email)}`,
      { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(12000) }
    );
    if (res.status === 429) return { records, warning: 'LeakCheck đang giới hạn tốc độ (429).' };
    if (!res.ok) return { records, warning: `LeakCheck trả về HTTP ${res.status}.` };

    const data: any = await res.json();
    if (!data?.success) {
      if (data?.error && String(data.error).toLowerCase() !== 'not found') {
        return { records, warning: `LeakCheck: ${data.error}` };
      }
      return { records, warning: null };
    }

    if (data.found > 0 && Array.isArray(data.sources)) {
      const fieldsStr =
        Array.isArray(data.fields) && data.fields.length > 0
          ? data.fields.join(', ')
          : 'Email, Mật khẩu (có thể)';

      for (const src of data.sources) {
        const name = src.name || 'Không rõ';
        records.push({
          targetEmail: email,
          breachName: name,
          domain: name.includes('.') ? name : 'Không rõ',
          breachDate: src.date || 'Không rõ',
          exposedRecords: 0,
          passwordRisk: 'Cần kiểm tra',
          industry: 'Không rõ',
          exposedData: fieldsStr,
          description: `Ghi nhận rò rỉ từ nguồn '${name}' qua LeakCheck Public API.`,
          apiSource: 'LeakCheck',
        });
      }
    }
    return { records, warning: null };
  } catch (err: any) {
    return { records, warning: `LeakCheck lỗi kết nối: ${err?.message || 'Timeout'}` };
  }
}

async function fetchHudsonRock(email: string) {
  const records: BreachRecord[] = [];
  try {
    const res = await fetch(
      `https://cavalier.hudsonrock.com/api/json/v2/osint-tools/search-by-email?email=${encodeURIComponent(email)}`,
      { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(12000) }
    );
    if (res.status === 404) return { records, warning: null };
    if (res.status === 429) return { records, warning: 'Hudson Rock đang giới hạn tốc độ (429).' };
    if (!res.ok) return { records, warning: `Hudson Rock trả về HTTP ${res.status}.` };

    const data: any = await res.json();
    if (Array.isArray(data?.stealers)) {
      data.stealers.forEach((s: any, idx: number) => {
        const rawDate = String(s.date_compromised || 'Không rõ');
        records.push({
          targetEmail: email,
          breachName: `[Infostealer #${idx + 1}] Máy tính nhiễm mã độc`,
          domain: s.computer_name || 'Không rõ',
          breachDate: rawDate.length >= 10 ? rawDate.slice(0, 10) : rawDate,
          exposedRecords: (Number(s.total_user_services) || 0) + (Number(s.total_corporate_services) || 0),
          passwordRisk: 'CỰC KỲ NGUY HIỂM (Mã độc)',
          industry: 'Infostealer Log',
          exposedData: 'Mật khẩu trình duyệt, Cookies phiên đăng nhập, Thông tin máy',
          description: `Email nằm trong log mã độc Infostealer. Máy: ${s.computer_name || 'Không rõ'} | HĐH: ${s.operating_system || 'Không rõ'}.`,
          apiSource: 'Hudson Rock',
        });
      });
    }
    return { records, warning: null };
  } catch (err: any) {
    return { records, warning: `Hudson Rock lỗi kết nối: ${err?.message || 'Timeout'}` };
  }
}

function translateRisk(risk?: string): string {
  switch ((risk || '').toLowerCase()) {
    case 'plaintext': return 'RẤT CAO (Chữ thô)';
    case 'easytocrack': return 'CAO (Dễ bẻ khóa)';
    case 'hardtocrack': return 'TRUNG BÌNH';
    case 'unknown': return 'Không rõ';
    default: return risk || 'Không rõ';
  }
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}