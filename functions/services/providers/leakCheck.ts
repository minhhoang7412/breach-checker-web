import type { BreachRecord } from '../../../src/types/breach';
import { UNKNOWN_VALUE, type SourceFetchResult } from '../../types';
import { fetchSourceJson } from '../../utils/http';

const SOURCE_NAME = 'LeakCheck';

interface LeakCheckSourceItem {
  name?: string;
  date?: string;
}

export interface LeakCheckApiResponse {
  success?: boolean;
  error?: string;
  found?: number;
  fields?: string[];
  sources?: LeakCheckSourceItem[];
}

export function mapLeakCheckResponse(
  email: string,
  data: LeakCheckApiResponse
): SourceFetchResult {
  if (!data?.success) {
    const errMsg = String(data?.error || '').trim();
    const lowerErr = errMsg.toLowerCase();

    // "Not found" nghĩa là email sạch -> trả về status 'ok'
    if (!errMsg || lowerErr === 'not found') {
      return { records: [], source: { name: SOURCE_NAME, status: 'ok' } };
    }
    if (lowerErr.includes('limit') || lowerErr.includes('too many')) {
      return {
        records: [],
        source: { name: SOURCE_NAME, status: 'limited', detail: errMsg },
      };
    }
    return {
      records: [],
      source: { name: SOURCE_NAME, status: 'error', detail: errMsg },
    };
  }

  const records: BreachRecord[] = [];
  if ((data.found ?? 0) > 0 && Array.isArray(data.sources)) {
    const fieldsStr =
      Array.isArray(data.fields) && data.fields.length > 0
        ? data.fields.join(', ')
        : 'Email, Mật khẩu (có thể)';

    for (const src of data.sources) {
      const breachName = src.name || UNKNOWN_VALUE;
      records.push({
        targetEmail: email,
        breachName,
        domain: breachName.includes('.') ? breachName : UNKNOWN_VALUE,
        breachDate: src.date || UNKNOWN_VALUE,
        exposedRecords: 0,
        passwordRisk: 'Cần kiểm tra',
        industry: UNKNOWN_VALUE,
        exposedData: fieldsStr,
        description: `Ghi nhận rò rỉ từ nguồn '${breachName}' qua LeakCheck Public API.`,
        apiSource: SOURCE_NAME,
      });
    }
  }

  return { records, source: { name: SOURCE_NAME, status: 'ok' } };
}

export async function fetchLeakCheck(email: string): Promise<SourceFetchResult> {
  const url = `https://leakcheck.io/api/public?check=${encodeURIComponent(email)}`;
  const result = await fetchSourceJson<LeakCheckApiResponse>(url, SOURCE_NAME);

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

  return mapLeakCheckResponse(email, result.data);
}
