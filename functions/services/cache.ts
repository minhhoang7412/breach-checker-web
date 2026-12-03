import type {
  BreachRecord,
  EmailCheckResponse,
  SourceStatus,
} from '../../src/types/breach';

type CachedBreachRecord = Omit<BreachRecord, 'targetEmail'> & {
  targetEmail?: string;
};

interface CachedEmailPayload {
  records: CachedBreachRecord[];
  sources: SourceStatus[];
}

function isValidCachedPayload(value: unknown): value is CachedEmailPayload {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<CachedEmailPayload>;
  return Array.isArray(candidate.records) && Array.isArray(candidate.sources);
}

/**
 * Đọc kết quả từ KV cache an toàn; tự gắn lại email hiện tại do cache không lưu PII.
 */
export async function readCachedEmailResult(
  kv: KVNamespace | undefined,
  cacheKey: string,
  email: string
): Promise<EmailCheckResponse | null> {
  if (!kv) return null;

  try {
    const raw = await kv.get(cacheKey);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (!isValidCachedPayload(parsed)) {
      console.warn('[kv-cache-invalid-shape]');
      return null;
    }

    return {
      email,
      records: parsed.records.map((rec) => ({
        ...rec,
        targetEmail: email,
      })),
      sources: parsed.sources,
      cached: true,
    };
  } catch (err: unknown) {
    console.warn('[kv-cache-read-error]', {
      reason: err instanceof Error ? err.name : 'UnknownError',
    });
    return null;
  }
}

/**
 * Lưu kết quả vào KV cache sau khi đã loại bỏ email/targetEmail (không lưu PII vào KV).
 */
export async function writeCachedEmailResult(
  kv: KVNamespace | undefined,
  cacheKey: string,
  records: BreachRecord[],
  sources: SourceStatus[],
  ttlSeconds: number
): Promise<void> {
  if (!kv) return;

  const sanitizedRecords: CachedBreachRecord[] = records.map(
    ({ targetEmail: _omit, ...rest }) => rest
  );

  const payload: CachedEmailPayload = {
    records: sanitizedRecords,
    sources,
  };

  try {
    await kv.put(cacheKey, JSON.stringify(payload), {
      expirationTtl: ttlSeconds,
    });
  } catch (err: unknown) {
    console.warn('[kv-cache-write-error]', {
      reason: err instanceof Error ? err.name : 'UnknownError',
    });
  }
}
