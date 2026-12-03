import { describe, expect, it } from 'vitest';
import {
  isValidEmail,
  MAX_EMAIL_LENGTH,
  normalizeEmail,
} from '../src/utils/emailValidation';

describe('emailValidation', () => {
  it('normalizes whitespace and casing', () => {
    expect(normalizeEmail('  User.Name+Test@Example.COM  ')).toBe(
      'user.name+test@example.com'
    );
  });

  it('accepts valid email addresses', () => {
    expect(isValidEmail('user@gmail.com')).toBe(true);
    expect(isValidEmail('first.last+tag@sub.domain.vn')).toBe(true);
  });

  it('rejects malformed or oversized emails', () => {
    expect(isValidEmail('')).toBe(false);
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(isValidEmail('user@localhost')).toBe(false);
    expect(isValidEmail('user..name@gmail.com')).toBe(false);
    expect(isValidEmail('user@-bad.com')).toBe(false);

    const longLocal = `${'a'.repeat(65)}@example.com`;
    expect(isValidEmail(longLocal)).toBe(false);

    const longEmail = `${'a'.repeat(60)}@${'b'.repeat(200)}.com`;
    expect(longEmail.length).toBeGreaterThan(MAX_EMAIL_LENGTH);
    expect(isValidEmail(longEmail)).toBe(false);
  });
});
