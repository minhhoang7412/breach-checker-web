import type { SourceStatus } from '../types/breach';

export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

export function isTimeoutError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'TimeoutError';
}

export function getErrorMessage(err: unknown, fallback: string): string {
  if (isTimeoutError(err)) {
    return 'Quá thời gian kết nối tới máy chủ. Vui lòng thử lại.';
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

export function formatSourceReason(source: SourceStatus): string {
  const raw = (source.detail || '').trim();
  const lower = raw.toLowerCase();

  if (lower.includes('government domain')) return 'Không hỗ trợ tên miền chính phủ';
  if (lower.includes('timeout') || lower.includes('abort')) return 'Quá thời gian phản hồi';
  if (lower.includes('429') || lower.includes('rate limit') || lower.includes('too many')) {
    return 'Giới hạn tốc độ (429)';
  }
  if (lower.includes('503') || lower.includes('unavailable')) {
    return 'Tạm quá tải dịch vụ (503)';
  }
  if (lower.includes('403')) return 'Bị chặn tạm thời (403)';
  if (raw) return raw;
  return source.status === 'limited' ? 'Đang giới hạn tốc độ' : 'Không thể kiểm tra';
}
