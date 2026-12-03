import type { BreachRecord } from '../../src/types/breach';
import { UNKNOWN_VALUE } from '../types';

function normalizeKey(value: string): string {
  return value.trim().toLowerCase().replace(/^www\./, '');
}

function indexRecord(
  indexByKey: Map<string, BreachRecord>,
  record: BreachRecord
): void {
  const nameKey = normalizeKey(record.breachName);
  if (nameKey && record.breachName !== UNKNOWN_VALUE) {
    indexByKey.set(`name:${nameKey}`, record);
  }
  const domainKey = normalizeKey(record.domain);
  if (domainKey && record.domain !== UNKNOWN_VALUE) {
    indexByKey.set(`domain:${domainKey}`, record);
  }
}

function findMatchingRecord(
  indexByKey: Map<string, BreachRecord>,
  candidate: BreachRecord
): BreachRecord | undefined {
  const nameKey = normalizeKey(candidate.breachName);
  const domainKey = normalizeKey(candidate.domain);

  return (
    (nameKey ? indexByKey.get(`name:${nameKey}`) : undefined) ??
    (nameKey ? indexByKey.get(`domain:${nameKey}`) : undefined) ??
    (domainKey && candidate.domain !== UNKNOWN_VALUE
      ? indexByKey.get(`domain:${domainKey}`) ?? indexByKey.get(`name:${domainKey}`)
      : undefined)
  );
}

function isGenericDescription(description: string): boolean {
  return (
    !description ||
    description === 'Không có mô tả chi tiết.' ||
    description.includes('qua LeakCheck Public API.') ||
    description.includes('qua Orelys Breach Search API.')
  );
}

function mergeSourceRecords(
  combined: BreachRecord[],
  indexByKey: Map<string, BreachRecord>,
  incoming: BreachRecord[],
  sourceLabel: string
): void {
  for (const item of incoming) {
    const existing = findMatchingRecord(indexByKey, item);
    if (existing) {
      if (!existing.apiSource.includes(sourceLabel)) {
        existing.apiSource += ` + ${sourceLabel}`;
      }
      if (existing.breachDate === UNKNOWN_VALUE && item.breachDate !== UNKNOWN_VALUE) {
        existing.breachDate = item.breachDate;
      }
      if (existing.exposedRecords === 0 && item.exposedRecords > 0) {
        existing.exposedRecords = item.exposedRecords;
      }
      if (isGenericDescription(existing.description) && !isGenericDescription(item.description)) {
        existing.description = item.description;
      }
    } else {
      const cloned = { ...item };
      combined.push(cloned);
      indexRecord(indexByKey, cloned);
    }
  }
}

/**
 * Chuyển chuỗi ngày rò rỉ về số nguyên YYYYMMDD để sắp xếp giảm dần ổn định.
 * Các giá trị không phải ngày (như 'Không rõ') luôn trả về -1 để nằm cuối danh sách.
 */
export function parseBreachDateRank(dateStr: string): number {
  const trimmed = dateStr.trim();
  const match = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?/.exec(trimmed);
  if (!match) return -1;

  const year = Number.parseInt(match[1], 10);
  const month = match[2] ? Number.parseInt(match[2], 10) : 1;
  const day = match[3] ? Number.parseInt(match[3], 10) : 1;

  return year * 10000 + month * 100 + day;
}

export function compareBreachDatesDesc(a: BreachRecord, b: BreachRecord): number {
  const rankDiff = parseBreachDateRank(b.breachDate) - parseBreachDateRank(a.breachDate);
  if (rankDiff !== 0) return rankDiff;
  return a.breachName.localeCompare(b.breachName);
}

/**
 * Hợp nhất kết quả từ 4 nguồn, khử trùng lặp giữa XposedOrNot, LeakCheck & Orelys,
 * giữ riêng cảnh báo Infostealer từ Hudson Rock và sắp xếp mới nhất lên đầu.
 */
export function aggregateBreaches(
  xposedRecords: BreachRecord[],
  leakCheckRecords: BreachRecord[],
  hudsonRockRecords: BreachRecord[],
  orelysRecords: BreachRecord[] = []
): BreachRecord[] {
  const combined: BreachRecord[] = xposedRecords.map((item) => ({ ...item }));
  const indexByKey = new Map<string, BreachRecord>();

  for (const record of combined) {
    indexRecord(indexByKey, record);
  }

  mergeSourceRecords(combined, indexByKey, leakCheckRecords, 'LeakCheck');
  mergeSourceRecords(combined, indexByKey, orelysRecords, 'Orelys');

  combined.push(...hudsonRockRecords.map((item) => ({ ...item })));
  combined.sort(compareBreachDatesDesc);
  return combined;
}
