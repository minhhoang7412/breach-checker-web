import type { BreachRecord, SourceStatus } from '../src/types/breach';

export interface Env {
  BREACH_CACHE?: KVNamespace;
}

export interface SourceFetchResult {
  records: BreachRecord[];
  source: SourceStatus;
}

export const UNKNOWN_VALUE = 'Không rõ';
