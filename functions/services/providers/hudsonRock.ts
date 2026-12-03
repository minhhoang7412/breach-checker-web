import type { BreachRecord } from '../../../src/types/breach';
import { UNKNOWN_VALUE, type SourceFetchResult } from '../../types';
import { fetchSourceJson } from '../../utils/http';

const SOURCE_NAME = 'Hudson Rock';

interface HudsonRockStealerItem {
  date_compromised?: string;
  computer_name?: string;
  operating_system?: string;
  total_user_services?: number | string;
  total_corporate_services?: number | string;
}

export interface HudsonRockApiResponse {
  message?: string;
  stealers?: HudsonRockStealerItem[];
}

export function mapHudsonRockResponse(
  email: string,
  data: HudsonRockApiResponse
): SourceFetchResult {
  const msg = String(data?.message || '').toLowerCase();
  if (msg.includes('rate limit') || msg.includes('too many')) {
    return {
      records: [],
      source: { name: SOURCE_NAME, status: 'limited', detail: data.message },
    };
  }

  const records: BreachRecord[] = [];
  if (Array.isArray(data?.stealers)) {
    data.stealers.forEach((s, idx) => {
      const rawDate = String(s.date_compromised || UNKNOWN_VALUE);
      const userServices = Number(s.total_user_services) || 0;
      const corpServices = Number(s.total_corporate_services) || 0;
      const computerName = s.computer_name || UNKNOWN_VALUE;

      records.push({
        targetEmail: email,
        breachName: `[Infostealer #${idx + 1}] Máy tính nhiễm mã độc`,
        domain: computerName,
        breachDate: rawDate.length >= 10 ? rawDate.slice(0, 10) : rawDate,
        exposedRecords: userServices + corpServices,
        passwordRisk: 'CỰC KỲ NGUY HIỂM (Mã độc)',
        industry: 'Infostealer Log',
        exposedData: 'Mật khẩu trình duyệt, Cookies phiên đăng nhập, Thông tin máy',
        description: `Email nằm trong log mã độc Infostealer. Máy: ${computerName} | HĐH: ${s.operating_system || UNKNOWN_VALUE} | Dịch vụ cá nhân: ${userServices} | Dịch vụ doanh nghiệp: ${corpServices}.`,
        apiSource: SOURCE_NAME,
      });
    });
  }

  return { records, source: { name: SOURCE_NAME, status: 'ok' } };
}

export async function fetchHudsonRock(email: string): Promise<SourceFetchResult> {
  const url = `https://cavalier.hudsonrock.com/api/json/v2/osint-tools/search-by-email?email=${encodeURIComponent(email)}`;
  const result = await fetchSourceJson<HudsonRockApiResponse>(url, SOURCE_NAME, {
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

  return mapHudsonRockResponse(email, result.data);
}
