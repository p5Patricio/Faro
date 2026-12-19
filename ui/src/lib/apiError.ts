import axios from 'axios';

function isAxiosErrorLike(error: unknown): error is { isAxiosError: true; response?: { data?: unknown } } {
  return typeof error === 'object' && error !== null && 'isAxiosError' in error && error.isAxiosError === true;
}

/**
 * Extracts a non-empty FastAPI `detail` string from an Axios error, falling
 * back to `fallback` when the error carries no usable server message.
 */
export function apiErrorDetail(error: unknown, fallback: string): string {
  if (!axios.isAxiosError(error) && !isAxiosErrorLike(error)) {
    return fallback;
  }
  const data = error.response?.data;
  if (typeof data !== 'object' || data === null || !('detail' in data)) {
    return fallback;
  }
  const detail = (data as { detail?: unknown }).detail;
  return typeof detail === 'string' && detail.trim() ? detail.trim() : fallback;
}
