export interface BreachRecord {
  targetEmail: string;
  breachName: string;
  domain: string;
  breachDate: string;
  exposedRecords: number;
  passwordRisk: string;
  industry: string;
  exposedData: string;
  description: string;
  apiSource: string;
}

export interface EmailCheckResponse {
  email: string;
  records: BreachRecord[];
  warnings: string[];
  cached: boolean;
  error?: string;
}

export interface PasswordResult {
  leakCount: number;
  checkedAt: string;
}