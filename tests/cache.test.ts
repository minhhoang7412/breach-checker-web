import { describe, expect, it, vi } from 'vitest';
import {
  readCachedEmailResult,
  writeCachedEmailResult,
} from '../functions/services/cache';
import type { BreachRecord, SourceStatus } from '../src/types/breach';

describe('KV cache service', () => {
  it('stores cache without raw email PII and re-attaches email on read', async () => {
    const store = new Map<string, string>();
    const kv = {
      get: vi.fn(async (key: string) => store.get(key) ?? null),
      put: vi.fn(async (key: string, value: string) => {
        store.set(key, value);
      }),
    } as unknown as KVNamespace;

    const records: BreachRecord[] = [
      {
        targetEmail: 'secret@example.com',
        breachName: 'Adobe',
        domain: 'adobe.com',
        breachDate: '2013-10-04',
        exposedRecords: 100,
        passwordRisk: 'CAO',
        industry: 'Software',
        exposedData: 'Email',
        description: 'Test',
        apiSource: 'XposedOrNot',
      },
    ];
    const sources: SourceStatus[] = [{ name: 'XposedOrNot', status: 'ok' }];

    await writeCachedEmailResult(kv, 'email:v2:hash', records, sources, 86400);

    const savedRaw = store.get('email:v2:hash') ?? '';
    expect(savedRaw).not.toContain('secret@example.com');

    const restored = await readCachedEmailResult(
      kv,
      'email:v2:hash',
      'secret@example.com'
    );
    expect(restored).not.toBeNull();
    expect(restored?.cached).toBe(true);
    expect(restored?.email).toBe('secret@example.com');
    expect(restored?.records[0].targetEmail).toBe('secret@example.com');
  });

  it('degrades gracefully when KV throws or contains invalid JSON', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const brokenKv = {
      get: vi.fn(async () => '{invalid-json'),
      put: vi.fn(async () => {
        throw new Error('KV write quota exceeded');
      }),
    } as unknown as KVNamespace;

    const readResult = await readCachedEmailResult(
      brokenKv,
      'email:v2:hash',
      'user@example.com'
    );
    expect(readResult).toBeNull();

    await expect(
      writeCachedEmailResult(brokenKv, 'email:v2:hash', [], [], 86400)
    ).resolves.toBeUndefined();

    warnSpy.mockRestore();
  });
});
