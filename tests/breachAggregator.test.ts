import { describe, expect, it } from 'vitest';
import {
  aggregateBreaches,
  parseBreachDateRank,
} from '../functions/services/breachAggregator';
import type { BreachRecord } from '../src/types/breach';

function makeRecord(overrides: Partial<BreachRecord>): BreachRecord {
  return {
    targetEmail: 'user@example.com',
    breachName: 'ExampleBreach',
    domain: 'example.com',
    breachDate: '2024-01-15',
    exposedRecords: 1000,
    passwordRisk: 'CAO',
    industry: 'Tech',
    exposedData: 'Email, Password',
    description: 'Sample breach',
    apiSource: 'XposedOrNot',
    ...overrides,
  };
}

describe('breachAggregator', () => {
  it('parses valid dates and puts unknown dates at rank -1', () => {
    expect(parseBreachDateRank('2025-08-20')).toBe(20250820);
    expect(parseBreachDateRank('2024-03')).toBe(20240301);
    expect(parseBreachDateRank('2021')).toBe(20210101);
    expect(parseBreachDateRank('Không rõ')).toBe(-1);
  });

  it('deduplicates LeakCheck against XposedOrNot and enriches date/source', () => {
    const xon = [
      makeRecord({
        breachName: 'Adobe',
        domain: 'www.adobe.com',
        breachDate: 'Không rõ',
        apiSource: 'XposedOrNot',
      }),
    ];
    const leakCheck = [
      makeRecord({
        breachName: 'adobe.com',
        domain: 'adobe.com',
        breachDate: '2013-10-04',
        apiSource: 'LeakCheck',
      }),
      makeRecord({
        breachName: 'Canva',
        domain: 'canva.com',
        breachDate: '2019-05-24',
        exposedRecords: 0,
        description: "Ghi nhận rò rỉ từ nguồn 'Canva' qua LeakCheck Public API.",
        apiSource: 'LeakCheck',
      }),
    ];
    const hudsonRock = [
      makeRecord({
        breachName: '[Infostealer #1] Máy tính nhiễm mã độc',
        domain: 'DESKTOP-123',
        breachDate: '2025-02-01',
        apiSource: 'Hudson Rock',
      }),
    ];

    const orelys = [
      makeRecord({
        breachName: 'Canva',
        domain: 'Không rõ',
        breachDate: '2019-05-24',
        exposedRecords: 137000000,
        description: 'Canva breach summary from Orelys.',
        apiSource: 'Orelys',
      }),
      makeRecord({
        breachName: 'Example Shop',
        domain: 'Không rõ',
        breachDate: '2024-05-15',
        exposedRecords: 125000,
        apiSource: 'Orelys',
      }),
    ];

    const result = aggregateBreaches(xon, leakCheck, hudsonRock, orelys);

    expect(result).toHaveLength(4);
    expect(result[0].apiSource).toBe('Hudson Rock');
    expect(result[1].breachName).toBe('Example Shop');
    expect(result[1].apiSource).toBe('Orelys');
    expect(result[2].breachName).toBe('Canva');
    expect(result[2].apiSource).toBe('LeakCheck + Orelys');
    expect(result[2].exposedRecords).toBe(137000000);
    expect(result[2].description).toBe('Canva breach summary from Orelys.');
    expect(result[3].breachName).toBe('Adobe');
    expect(result[3].apiSource).toBe('XposedOrNot + LeakCheck');
    expect(result[3].breachDate).toBe('2013-10-04');
  });

  it('sorts unknown dates after dated breaches', () => {
    const xon = [
      makeRecord({ breachName: 'UnknownDate', breachDate: 'Không rõ' }),
      makeRecord({ breachName: 'Older', breachDate: '2020-01-01' }),
      makeRecord({ breachName: 'Newest', breachDate: '2026-01-01' }),
    ];

    const result = aggregateBreaches(xon, [], []);
    expect(result.map((r) => r.breachName)).toEqual([
      'Newest',
      'Older',
      'UnknownDate',
    ]);
  });
});
