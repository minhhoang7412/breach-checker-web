const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const DEFAULT_TIMEOUT_MS = 12_000;

export type FetchJsonResult<T> =
  | { kind: 'ok'; data: T }
  | { kind: 'empty' }
  | { kind: 'limited'; detail: string }
  | { kind: 'error'; detail: string };

export interface FetchSourceJsonOptions {
  method?: 'GET' | 'POST';
  body?: string;
  headers?: Record<string, string>;
  treat404AsEmpty?: boolean;
  limitedStatuses?: number[];
  timeoutMs?: number;
}

/**
 * Tạo JSON response chuẩn kèm các security headers cơ bản.
 */
export function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function classifyFetchError(err: unknown): { detail: string; reason: string } {
  if (err instanceof Error) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      return { detail: 'Timeout', reason: err.name };
    }
    if (err instanceof SyntaxError) {
      return { detail: 'Invalid JSON response', reason: 'SyntaxError' };
    }
    return {
      detail: err.message || 'Network error',
      reason: err.name || 'Error',
    };
  }
  return { detail: 'Network error', reason: 'UnknownError' };
}

/**
 * Gọi HTTP tới API bên thứ ba với timeout chuẩn và phân loại lỗi thống nhất.
 * Không ghi log URL hoặc email để tránh rò rỉ PII.
 */
export async function fetchSourceJson<T>(
  url: string,
  sourceName: string,
  options: FetchSourceJsonOptions = {}
): Promise<FetchJsonResult<T>> {
  const {
    method = 'GET',
    body,
    headers: extraHeaders,
    treat404AsEmpty = false,
    limitedStatuses = [403, 429],
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = options;

  try {
    const res = await fetch(url, {
      method,
      headers: {
        'User-Agent': DEFAULT_USER_AGENT,
        Accept: 'application/json',
        ...extraHeaders,
      },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (treat404AsEmpty && res.status === 404) {
      return { kind: 'empty' };
    }

    if (limitedStatuses.includes(res.status)) {
      console.warn('[upstream-limited]', { source: sourceName, status: res.status });
      return { kind: 'limited', detail: `HTTP ${res.status}` };
    }

    if (!res.ok) {
      console.error('[upstream-http-error]', { source: sourceName, status: res.status });
      return { kind: 'error', detail: `HTTP ${res.status}` };
    }

    const data = (await res.json()) as T;
    return { kind: 'ok', data };
  } catch (err: unknown) {
    const classified = classifyFetchError(err);
    console.error('[upstream-exception]', {
      source: sourceName,
      reason: classified.reason,
    });
    return { kind: 'error', detail: classified.detail };
  }
}
