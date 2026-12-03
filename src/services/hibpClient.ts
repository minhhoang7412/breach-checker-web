const HIBP_TIMEOUT_MS = 12_000;

async function sha1UpperHex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-1', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

function createTimeoutController(
  timeoutMs: number,
  externalSignal?: AbortSignal
): { controller: AbortController; cleanup: () => void } {
  const controller = new AbortController();

  const timer = setTimeout(() => {
    controller.abort(new DOMException('Request timed out', 'TimeoutError'));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    controller,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    },
  };
}

/**
 * Kiểm tra mật khẩu qua HIBP Pwned Passwords theo mô hình k-Anonymity.
 */
export async function checkPasswordHibp(
  password: string,
  signal?: AbortSignal
): Promise<number> {
  const sha1 = await sha1UpperHex(password);
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);

  const { controller, cleanup } = createTimeoutController(HIBP_TIMEOUT_MS, signal);

  try {
    const response = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      method: 'GET',
      headers: { 'Add-Padding': 'true' },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`HIBP trả về mã lỗi HTTP ${response.status}`);
    }

    const body = await response.text();
    for (const line of body.split(/\r?\n/)) {
      const [returnedSuffix, countStr] = line.split(':');
      if (returnedSuffix && returnedSuffix.trim().toUpperCase() === suffix) {
        return Math.max(0, Number.parseInt(countStr?.trim() || '0', 10) || 0);
      }
    }
    return 0;
  } finally {
    cleanup();
  }
}
