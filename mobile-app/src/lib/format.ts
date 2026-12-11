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

/** Turns a typed dd/mm/yyyy date into YYYY-MM-DD; null when it is not a real calendar date. */
export function parseVnDate(value: string): string | null {
  const match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value.trim());
  if (!match) return null;
  const iso = `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  const date = new Date(iso + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

/** YYYY-MM-DD back to dd/mm/yyyy for an input; empty stays empty. */
export function toVnDateInput(iso: string): string {
  return iso ? iso.split('-').reverse().join('/') : '';
}
