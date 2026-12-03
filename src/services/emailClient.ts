import type { EmailCheckResponse } from '../types/breach';

/**
 * Gọi API kiểm tra rò rỉ email và chuẩn hóa dữ liệu phản hồi.
 */
export async function checkEmailBreaches(
  email: string,
  signal?: AbortSignal
): Promise<EmailCheckResponse> {
  const res = await fetch(`/api/check-email?email=${encodeURIComponent(email)}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });

  const rawText = await res.text();
  let parsed: Partial<EmailCheckResponse> | null = null;
  try {
    parsed = rawText ? (JSON.parse(rawText) as Partial<EmailCheckResponse>) : null;
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    throw new Error(parsed?.error || `Lỗi máy chủ (HTTP ${res.status})`);
  }
  if (!parsed) {
    throw new Error('Phản hồi từ máy chủ không đúng định dạng JSON.');
  }

  return {
    email: parsed.email || email,
    records: Array.isArray(parsed.records) ? parsed.records : [],
    sources: Array.isArray(parsed.sources) ? parsed.sources : [],
    cached: Boolean(parsed.cached),
  };
}
