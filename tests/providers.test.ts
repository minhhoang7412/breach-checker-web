import { afterEach, describe, expect, it, vi } from 'vitest';
import { mapHudsonRockResponse } from '../functions/services/providers/hudsonRock';
import { mapLeakCheckResponse } from '../functions/services/providers/leakCheck';
import {
  fetchOrelys,
  mapOrelysResponse,
} from '../functions/services/providers/orelys';
import {
  mapXposedOrNotResponse,
  translatePasswordRisk,
} from '../functions/services/providers/xposedOrNot';

describe('provider mappers', () => {
  it('translates XposedOrNot risk labels and records', () => {
    expect(translatePasswordRisk('plaintext')).toBe('RẤT CAO (Chữ thô)');
    expect(translatePasswordRisk('easytocrack')).toBe('CAO (Dễ bẻ khóa)');

    const records = mapXposedOrNotResponse('user@example.com', {
      ExposedBreaches: {
        breaches_details: [
          {
            breach: 'Dropbox',
            domain: 'dropbox.com',
            xposed_date: '2012-07',
            xposed_records: '68648009',
            password_risk: 'hardtocrack',
            industry: 'Cloud',
            xposed_data: 'Email addresses;Passwords',
            details: 'Breached in 2012',
          },
        ],
      },
    });

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      targetEmail: 'user@example.com',
      breachName: 'Dropbox',
      exposedRecords: 68648009,
      passwordRisk: 'TRUNG BÌNH',
      exposedData: 'Email addresses, Passwords',
      apiSource: 'XposedOrNot',
    });
  });

  it('handles LeakCheck ok, not found, and rate-limit responses', () => {
    expect(
      mapLeakCheckResponse('user@example.com', {
        success: false,
        error: 'Not found',
      }).source.status
    ).toBe('ok');

    expect(
      mapLeakCheckResponse('user@example.com', {
        success: false,
        error: 'Too many requests',
      }).source.status
    ).toBe('limited');

    const okRes = mapLeakCheckResponse('user@example.com', {
      success: true,
      found: 1,
      fields: ['email', 'password'],
      sources: [{ name: 'canva.com', date: '2019-05' }],
    });
    expect(okRes.source.status).toBe('ok');
    expect(okRes.records).toHaveLength(1);
    expect(okRes.records[0].domain).toBe('canva.com');
  });

  it('handles Hudson Rock rate-limit message and stealer mapping', () => {
    const limited = mapHudsonRockResponse('user@example.com', {
      message: 'Rate limit exceeded',
    });
    expect(limited.source.status).toBe('limited');

    const ok = mapHudsonRockResponse('user@example.com', {
      stealers: [
        {
          date_compromised: '2025-01-12T10:20:30Z',
          computer_name: 'PC-TEST',
          operating_system: 'Windows 11',
          total_user_services: 5,
          total_corporate_services: 2,
        },
      ],
    });
    expect(ok.source.status).toBe('ok');
    expect(ok.records).toHaveLength(1);
    expect(ok.records[0].breachDate).toBe('2025-01-12');
    expect(ok.records[0].exposedRecords).toBe(7);
  });

  it('maps Orelys named breaches and hidden breaches', () => {
    const clean = mapOrelysResponse('clean@example.com', {
      found: false,
      count: 0,
      hidden: 0,
      breaches: [],
    });
    expect(clean.source.status).toBe('ok');
    expect(clean.records).toHaveLength(0);

    const hit = mapOrelysResponse('user@example.com', {
      found: true,
      count: 1,
      hidden: 2,
      breaches: [
        {
          id: 'example-shop-2024',
          name: 'Example Shop',
          breach_date: '2024-05-15',
          records: 125000,
          data_types: ['email', 'pass', 'phone'],
          summary: 'A short plain-text summary of the breach.',
          found_types: ['email', 'pass'],
        },
      ],
    });

    expect(hit.source.status).toBe('ok');
    expect(hit.records).toHaveLength(2);
    expect(hit.records[0]).toMatchObject({
      targetEmail: 'user@example.com',
      breachName: 'Example Shop',
      breachDate: '2024-05-15',
      exposedRecords: 125000,
      passwordRisk: 'CAO (Lộ mật khẩu)',
      exposedData: 'Email, Mật khẩu',
      description: 'A short plain-text summary of the breach.',
      apiSource: 'Orelys',
    });
    expect(hit.records[1]).toMatchObject({
      breachName: '[Orelys] 2 vụ rò rỉ ẩn danh',
      industry: 'Hidden Breach',
      apiSource: 'Orelys',
    });
  });

  it('sends POST JSON to Orelys and maps HTTP 503 to limited', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = vi.fn(
      async () => new Response('breach_check_unavailable', { status: 503 })
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await fetchOrelys('user@example.com');
    expect(res.source).toEqual({
      name: 'Orelys',
      status: 'limited',
      detail: 'HTTP 503',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.orelys.io/v1/breaches/check',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ email: 'user@example.com' }),
      })
    );

    vi.restoreAllMocks();
    warnSpy.mockRestore();
  });
});
