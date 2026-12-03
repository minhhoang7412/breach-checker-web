import type { BreachRecord } from '../../../src/types/breach';
import { UNKNOWN_VALUE, type SourceFetchResult } from '../../types';
import { fetchSourceJson } from '../../utils/http';

const SOURCE_NAME = 'XposedOrNot';

interface XposedOrNotBreachItem {
  breach?: string;
  domain?: string;
  xposed_date?: string;
  xposed_records?: number | string;
  password_risk?: string;
  industry?: string;
  xposed_data?: string;
  details?: string;
}

export interface XposedOrNotApiResponse {
  ExposedBreaches?: {
    breaches_details?: XposedOrNotBreachItem[];
  };
}

export function translatePasswordRisk(risk?: string): string {
  switch ((risk || '').toLowerCase()) {
    case 'plaintext':
      return 'RẤT CAO (Chữ thô)';
    case 'easytocrack':
      return 'CAO (Dễ bẻ khóa)';
    case 'hardtocrack':
      return 'TRUNG BÌNH';
    case 'unknown':
      return UNKNOWN_VALUE;
    default:
      return risk || UNKNOWN_VALUE;
  }
}

export function mapXposedOrNotResponse(
  email: string,
  data: XposedOrNotApiResponse
): BreachRecord[] {
  const details = data?.ExposedBreaches?.breaches_details;
  if (!Array.isArray(details)) return [];

  return details.map((item) => ({
    targetEmail: email,
    breachName: item.breach || UNKNOWN_VALUE,
    domain: item.domain || UNKNOWN_VALUE,
    breachDate: item.xposed_date || UNKNOWN_VALUE,
    exposedRecords: Number(item.xposed_records) || 0,
    passwordRisk: translatePasswordRisk(item.password_risk),
    industry: item.industry || UNKNOWN_VALUE,
    exposedData: String(item.xposed_data || UNKNOWN_VALUE).replace(/;/g, ', '),
    description: item.details || 'Không có mô tả chi tiết.',
    apiSource: SOURCE_NAME,
  }));
}

export async function fetchXposedOrNot(email: string): Promise<SourceFetchResult> {
  const url = `https://api.xposedornot.com/v1/breach-analytics?email=${encodeURIComponent(email)}`;
  const result = await fetchSourceJson<XposedOrNotApiResponse>(url, SOURCE_NAME, {
    treat404AsEmpty: true,
  });

  if (result.kind === 'empty') {
    return { records: [], source: { name: SOURCE_NAME, status: 'ok' } };
  }
  if (result.kind === 'limited') {
    return {
      records: [],
      source: { name: SOURCE_NAME, status: 'limited', detail: result.detail },
    };
  }
  if (result.kind === 'error') {
    return {
      records: [],
      source: { name: SOURCE_NAME, status: 'error', detail: result.detail },
    };
  }

  return {
    records: mapXposedOrNotResponse(email, result.data),
    source: { name: SOURCE_NAME, status: 'ok' },
  };
}
