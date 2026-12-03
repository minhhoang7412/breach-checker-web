import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkPasswordHibp } from '../src/services/hibpClient';

describe('hibpClient', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('matches SHA-1 suffix for known password ("password") and parses count', async () => {
    // SHA-1("password") = 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
    const suffix = '1E4C9B93F3F0682250B6CF8331B7EE68FD8';
    const fetchMock = vi.fn(async () => {
      return new Response(
        `00000000000000000000000000000000000:0\r\n${suffix}:10435281\r\n`,
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const count = await checkPasswordHibp('password');
    expect(count).toBe(10435281);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.pwnedpasswords.com/range/5BAA6',
      expect.objectContaining({
        method: 'GET',
        headers: { 'Add-Padding': 'true' },
      })
    );
  });

  it('returns 0 when suffix is not present', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA:5\n', { status: 200 }))
    );

    const count = await checkPasswordHibp('some-unique-passphrase-123!');
    expect(count).toBe(0);
  });

  it('throws descriptive error when HIBP returns non-200 status', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('Too Many Requests', { status: 429 }))
    );

    await expect(checkPasswordHibp('password')).rejects.toThrow(
      'HIBP trả về mã lỗi HTTP 429'
    );
  });
});
