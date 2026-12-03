import type { BreachRecord } from '../../../src/types/breach';
import { UNKNOWN_VALUE, type SourceFetchResult } from '../../types';
import { fetchSourceJson } from '../../utils/http';

const SOURCE_NAME = 'Orelys';
// Orelys breach-check có thể mất đến ~45s khi tải cao; giới hạn 30s để cân bằng trải nghiệm UI
const ORELYS_TIMEOUT_MS = 30_000;

const DATA_TYPE_LABELS: Record<string, string> = {
  email: 'Email',
  pass: 'Mật khẩu',
  hash: 'Mật khẩu (băm)',
  phone: 'Số điện thoại',
  username: 'Tên đăng nhập',
  name: 'Họ tên',
  ip: 'Địa chỉ IP',
  address: 'Địa chỉ',
};

interface OrelysBreachItem {
  id?: string;
  name?: string;
  breach_date?: string | null;
  added_date?: string | null;
  records?: number | string | null;
  data_types?: string[];
  summary?: string | null;
  found_types?: string[];
}

export interface OrelysApiResponse {
  found?: boolean;
  count?: number;
  hidden?: number;
  breaches?: OrelysBreachItem[];
  error?: string;
}

function formatDataTypes(types?: string[]): string {
  if (!Array.isArray(types) || types.length === 0) return UNKNOWN_VALUE;
  return types
    .map((type) => DATA_TYPE_LABELS[type.toLowerCase()] ?? type)
    .join(', ');
}

function resolvePasswordRisk(foundTypes?: string[], dataTypes?: string[]): string {
  const matched = new Set((foundTypes ?? []).map((t) => t.toLowerCase()));
  if (matched.has('pass')) return 'CAO (Lộ mật khẩu)';
  if (matched.has('hash')) return 'TRUNG BÌNH (Mật khẩu dạng băm)';

  const catalog = new Set((dataTypes ?? []).map((t) => t.toLowerCase()));
  if (catalog.has('pass') || catalog.has('hash')) {
    return 'Cần kiểm tra';
  }

  return matched.size > 0 ? 'Thấp (Không ghi nhận mật khẩu)' : UNKNOWN_VALUE;
}

export function mapOrelysResponse(
  email: string,
  data: OrelysApiResponse
): SourceFetchResult {
  const records: BreachRecord[] = [];
  const breaches = Array.isArray(data?.breaches) ? data.breaches : [];

  for (const item of breaches) {
    const breachName = item.name || item.id || UNKNOWN_VALUE;
    const exposedTypes =
      Array.isArray(item.found_types) && item.found_types.length > 0
        ? item.found_types
        : item.data_types;

    records.push({
      targetEmail: email,
      breachName,
      domain: breachName.includes('.') ? breachName : UNKNOWN_VALUE,
      breachDate: item.breach_date || item.added_date || UNKNOWN_VALUE,
      exposedRecords: Number(item.records) || 0,
      passwordRisk: resolvePasswordRisk(item.found_types, item.data_types),
      industry: UNKNOWN_VALUE,
      exposedData: formatDataTypes(exposedTypes),
      description:
        item.summary?.trim() ||
        `Ghi nhận rò rỉ từ nguồn '${breachName}' qua Orelys Breach Search API.`,
      apiSource: SOURCE_NAME,
    });
  }

  const hiddenCount = Number(data?.hidden) || 0;
  if (hiddenCount > 0) {
    records.push({
      targetEmail: email,
      breachName: `[Orelys] ${hiddenCount} vụ rò rỉ ẩn danh`,
      domain: UNKNOWN_VALUE,
      breachDate: UNKNOWN_VALUE,
      exposedRecords: 0,
      passwordRisk: 'Cần kiểm tra',
      industry: 'Hidden Breach',
      exposedData: 'Không công khai chi tiết',
      description: `Orelys ghi nhận email xuất hiện trong ${hiddenCount} vụ rò rỉ nhạy cảm bị ẩn tên công khai.`,
      apiSource: SOURCE_NAME,
    });
  }

  return { records, source: { name: SOURCE_NAME, status: 'ok' } };
}

export async function fetchOrelys(email: string): Promise<SourceFetchResult> {
  const url = 'https://api.orelys.io/v1/breaches/check';
  const result = await fetchSourceJson<OrelysApiResponse>(url, SOURCE_NAME, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
    limitedStatuses: [403, 429, 503],
    timeoutMs: ORELYS_TIMEOUT_MS,
  });

  if (result.kind === 'limited') {
    return {
      records: [],
      source: { name: SOURCE_NAME, status: 'limited', detail: result.detail },
    };
  }
  if (result.kind === 'error' || result.kind === 'empty') {
    return {
      records: [],
      source: {
        name: SOURCE_NAME,
        status: 'error',
        detail: result.kind === 'error' ? result.detail : 'HTTP 404',
      },
    };
  }

  return mapOrelysResponse(email, result.data);
}
