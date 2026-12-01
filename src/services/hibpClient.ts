async function sha1UpperHex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-1', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

export async function checkPasswordHibp(password: string): Promise<number> {
  const sha1 = await sha1UpperHex(password);
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);

  const response = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
    method: 'GET',
    headers: { 'Add-Padding': 'true' },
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
}