/** Date helpers that always render in Vietnam time, whatever the browser time zone is. */

export const VN_TIME_ZONE = 'Asia/Ho_Chi_Minh';

function format(value: string | number | Date, options: Intl.DateTimeFormatOptions): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('vi-VN', { timeZone: VN_TIME_ZONE, ...options });
}

export function formatTime(value: string | number | Date): string {
  return format(value, { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function formatDate(value: string | number | Date): string {
  return format(value, { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function formatLongDate(value: string | number | Date): string {
  return format(value, { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function formatDateTime(value: string | number | Date): string {
  return format(value, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** "dd/mm/yyyy · 08:00 – 12:00" for a shift. */
export function formatShiftRange(start: string, end: string): string {
  return `${formatDate(start)} · ${formatTime(start)} – ${formatTime(end)}`;
}
