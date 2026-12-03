import type { EmailCheckResponse, SourceStatus } from '../../src/types/breach';
import { isValidEmail, normalizeEmail } from '../../src/utils/emailValidation';
import { aggregateBreaches } from '../services/breachAggregator';
import { readCachedEmailResult, writeCachedEmailResult } from '../services/cache';
import { fetchHudsonRock } from '../services/providers/hudsonRock';
import { fetchLeakCheck } from '../services/providers/leakCheck';
import { fetchOrelys } from '../services/providers/orelys';
import { fetchXposedOrNot } from '../services/providers/xposedOrNot';
import type { Env } from '../types';
import { sha256Hex } from '../utils/crypto';
import { jsonResponse } from '../utils/http';

const CACHE_TTL_SECONDS = 86_400; // 24 giờ

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const email = normalizeEmail(url.searchParams.get('email') || '');

  if (!isValidEmail(email)) {
    return jsonResponse({ error: 'Địa chỉ email không hợp lệ.' }, 400);
  }

  const cacheKey = `email:v3:${await sha256Hex(email)}`;
  const cached = await readCachedEmailResult(env.BREACH_CACHE, cacheKey, email);
  if (cached) {
    return jsonResponse(cached, 200);
  }

  const [xonRes, lcRes, hrRes, orelysRes] = await Promise.all([
    fetchXposedOrNot(email),
    fetchLeakCheck(email),
    fetchHudsonRock(email),
    fetchOrelys(email),
  ]);

  const sources: SourceStatus[] = [
    xonRes.source,
    lcRes.source,
    hrRes.source,
    orelysRes.source,
  ];
  const allOk = sources.every((s) => s.status === 'ok');
  const records = aggregateBreaches(
    xonRes.records,
    lcRes.records,
    hrRes.records,
    orelysRes.records
  );

  if (allOk) {
    await writeCachedEmailResult(
      env.BREACH_CACHE,
      cacheKey,
      records,
      sources,
      CACHE_TTL_SECONDS
    );
  }

  const payload: EmailCheckResponse = {
    email,
    records,
    sources,
    cached: false,
  };

  return jsonResponse(payload, 200);
};
