/** Date helpers. Every time is shown in Vietnam time, whatever the phone's time zone is. */
export const VN_TIME_ZONE = 'Asia/Ho_Chi_Minh';

type Style = 'full' | 'long' | 'medium' | 'short';

export function formatDateTime(iso: string, dateStyle: Style = 'medium'): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('vi-VN', { dateStyle, timeStyle: 'short', timeZone: VN_TIME_ZONE });
}

export function formatMoney(value: number | null | undefined): string {
  return Number(value || 0).toLocaleString('vi-VN') + ' đ/giờ';
}

/** True for a real calendar date written as YYYY-MM-DD. */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}
