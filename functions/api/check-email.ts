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

interface SourceStatus {
  name: string;
  status: 'ok' | 'limited' | 'error';
  detail?: string;
}

interface SourceFetchResult {
  records: BreachRecord[];
  source: SourceStatus;
}

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CACHE_TTL_SECONDS = 86400; // 24 giờ

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const email = (url.searchParams.get('email') || '').trim().toLowerCase();
  console.log('>>> [API HIT]', email);
  if (!EMAIL_REGEX.test(email)) {
    return jsonResponse({ error: 'Địa chỉ email không hợp lệ.' }, 400);
  }

  // 1. Kiểm tra Cache theo mã băm SHA-256 (không lưu email thô vào KV)
  const cacheKey = `email:v2:${await sha256Hex(email)}`;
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

  const sources: SourceStatus[] = [xonRes.source, lcRes.source, hrRes.source];
  const allOk = sources.every((s) => s.status === 'ok');
  // const warnings = [xonRes.warning, lcRes.warning, hrRes.warning].filter(Boolean) as string[];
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

  // const payload = { email, records: combined, warnings, cached: false };
  const payload = { email, records: combined, sources, cached: false };

  // Chỉ cache khi cả 3 API đều không lỗi để tránh lưu kết quả thiếu
  // if (env.BREACH_CACHE && warnings.length === 0) {
  //   await env.BREACH_CACHE.put(cacheKey, JSON.stringify(payload), {
  //     expirationTtl: CACHE_TTL_SECONDS,
  //   });
  // }
  if (env.BREACH_CACHE && allOk) {
  await env.BREACH_CACHE.put(cacheKey, JSON.stringify(payload), {
    expirationTtl: CACHE_TTL_SECONDS,
    });
  }

  return jsonResponse(payload, 200);
};

async function fetchXposedOrNot(email: string): Promise<SourceFetchResult> {
  const name = 'XposedOrNot';
  const records: BreachRecord[] = [];
  try {
    const res = await fetch(
      `https://api.xposedornot.com/v1/breach-analytics?email=${encodeURIComponent(email)}`,
      { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(12000) }
    );

    if (res.status === 404) {
      return { records, source: { name, status: 'ok' } };
    }
    if (res.status === 403 || res.status === 429) {
      return { records, source: { name, status: 'limited', detail: `HTTP ${res.status}` } };
    }
    if (!res.ok) {
      return { records, source: { name, status: 'error', detail: `HTTP ${res.status}` } };
    }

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
          apiSource: name,
        });
      }
    }
    return { records, source: { name, status: 'ok' } };
  } catch {
    return { records, source: { name, status: 'error', detail: 'Timeout' } };
  }
}

async function fetchLeakCheck(email: string): Promise<SourceFetchResult> {
  const sourceName = 'LeakCheck';
  const records: BreachRecord[] = [];
  const url = `https://leakcheck.io/api/public?check=${encodeURIComponent(email)}`;
  const options = {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(12000),
  };

  try {
    let res = await fetch(url, options);

    // LeakCheck Public giới hạn 1 request/giây -> chờ 1.2s rồi thử lại 1 lần
    // if (res.status === 429) {
    //   await new Promise((r) => setTimeout(r, 1200));
    //   res = await fetch(url, options);
    // }

    if (res.status === 429 || res.status === 403) {
      return { records, source: { name: sourceName, status: 'limited', detail: `HTTP ${res.status}` } };
    }
    if (!res.ok) {
      return { records, source: { name: sourceName, status: 'error', detail: `HTTP ${res.status}` } };
    }

    const data: any = await res.json();
    if (!data?.success) {
      const errMsg = String(data?.error || '').trim();
      // "Not found" nghĩa là email sạch -> trả về status 'ok'
      if (!errMsg || errMsg.toLowerCase() === 'not found') {
        return { records, source: { name: sourceName, status: 'ok' } };
      }
      if (errMsg.toLowerCase().includes('limit') || errMsg.toLowerCase().includes('too many')) {
        return { records, source: { name: sourceName, status: 'limited', detail: errMsg } };
      }
      return { records, source: { name: sourceName, status: 'error', detail: errMsg } };
    }

    if (data.found > 0 && Array.isArray(data.sources)) {
      const fieldsStr =
        Array.isArray(data.fields) && data.fields.length > 0
          ? data.fields.join(', ')
          : 'Email, Mật khẩu (có thể)';

      for (const src of data.sources) {
        const breachName = src.name || 'Không rõ';
        records.push({
          targetEmail: email,
          breachName,
          domain: breachName.includes('.') ? breachName : 'Không rõ',
          breachDate: src.date || 'Không rõ',
          exposedRecords: 0,
          passwordRisk: 'Cần kiểm tra',
          industry: 'Không rõ',
          exposedData: fieldsStr,
          description: `Ghi nhận rò rỉ từ nguồn '${breachName}' qua LeakCheck Public API.`,
          apiSource: sourceName,
        });
      }
    }

    return { records, source: { name: sourceName, status: 'ok' } };
  } catch (err: any) {
    return {
      records,
      source: { name: sourceName, status: 'error', detail: err?.message || 'Timeout' },
    };
  }
}

async function fetchHudsonRock(email: string): Promise<SourceFetchResult> {
  const sourceName = 'Hudson Rock';
  const records: BreachRecord[] = [];
  const url = `https://cavalier.hudsonrock.com/api/json/v2/osint-tools/search-by-email?email=${encodeURIComponent(email)}`;
  const options = {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(12000),
  };

  try {
    let res = await fetch(url, options);

    // Thử lại 1 lần nếu gặp HTTP 429 tạm thời
    // if (res.status === 429) {
    //   await new Promise((r) => setTimeout(r, 1200));
    //   res = await fetch(url, options);
    // }

    if (res.status === 404) {
      return { records, source: { name: sourceName, status: 'ok' } };
    }
    if (res.status === 429 || res.status === 403) {
      return { records, source: { name: sourceName, status: 'limited', detail: `HTTP ${res.status}` } };
    }
    if (!res.ok) {
      return { records, source: { name: sourceName, status: 'error', detail: `HTTP ${res.status}` } };
    }

    const data: any = await res.json();

    // Phòng trường hợp API trả HTTP 200 nhưng thông báo giới hạn trong nội dung JSON
    const msg = String(data?.message || '').toLowerCase();
    if (msg.includes('rate limit') || msg.includes('too many')) {
      return { records, source: { name: sourceName, status: 'limited', detail: data.message } };
    }

    if (Array.isArray(data?.stealers)) {
      data.stealers.forEach((s: any, idx: number) => {
        const rawDate = String(s.date_compromised || 'Không rõ');
        const userServices = Number(s.total_user_services) || 0;
        const corpServices = Number(s.total_corporate_services) || 0;

        records.push({
          targetEmail: email,
          breachName: `[Infostealer #${idx + 1}] Máy tính nhiễm mã độc`,
          domain: s.computer_name || 'Không rõ',
          breachDate: rawDate.length >= 10 ? rawDate.slice(0, 10) : rawDate,
          exposedRecords: userServices + corpServices,
          passwordRisk: 'CỰC KỲ NGUY HIỂM (Mã độc)',
          industry: 'Infostealer Log',
          exposedData: 'Mật khẩu trình duyệt, Cookies phiên đăng nhập, Thông tin máy',
          description: `Email nằm trong log mã độc Infostealer. Máy: ${s.computer_name || 'Không rõ'} | HĐH: ${s.operating_system || 'Không rõ'} | Dịch vụ cá nhân: ${userServices} | Dịch vụ doanh nghiệp: ${corpServices}.`,
          apiSource: sourceName,
        });
      });
    }

    return { records, source: { name: sourceName, status: 'ok' } };
  } catch (err: any) {
    return {
      records,
      source: { name: sourceName, status: 'error', detail: err?.message || 'Timeout' },
    };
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