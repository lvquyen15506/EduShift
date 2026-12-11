/** Date helpers. Every time is shown in Vietnam time, whatever the phone's time zone is. */
export const VN_TIME_ZONE = 'Asia/Ho_Chi_Minh';

const VN_OFFSET_MS = 7 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;

type Style = 'full' | 'long' | 'medium' | 'short';

export function formatDateTime(iso: string, dateStyle: Style = 'medium'): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('vi-VN', { dateStyle, timeStyle: 'short', timeZone: VN_TIME_ZONE });
}

export function formatTime(value: string | number): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: VN_TIME_ZONE });
}

/** Vietnam calendar date of an instant, YYYY-MM-DD. */
export function vnDayKey(value: string | number): string {
  return new Date(new Date(value).getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

/** How many Vietnam calendar days after `start` the `end` falls (0 = same day). */
function daysLater(start: string, end: string): number {
  const dayNumber = (iso: string) => Math.floor((new Date(iso).getTime() + VN_OFFSET_MS) / DAY_MS);
  return dayNumber(end) - dayNumber(start);
}

/** End of a shift: "12:00", "02:00 (hôm sau)", or "02:00 ngày 23/12/2026" for an even later day. */
export function formatShiftEnd(start: string, end: string): string {
  const days = daysLater(start, end);
  if (days === 1) return `${formatTime(end)} (hôm sau)`;
  return days > 1 ? `${formatTime(end)} ngày ${toVnDateInput(vnDayKey(end))}` : formatTime(end);
}

/** Start date and time – end of a shift. */
export function formatShiftRange(start: string, end: string): string {
  return `${formatDateTime(start)} – ${formatShiftEnd(start, end)}`;
}

/** For cards that only show the start: " – 02:00 (hôm sau)" when overnight, otherwise nothing. */
export function overnightEnd(start: string, end: string): string {
  return daysLater(start, end) > 0 ? ` – ${formatShiftEnd(start, end)}` : '';
}

/** For lines that already show the full end date: " (hôm sau)" when it is the next day. */
export function nextDayNote(start: string, end: string): string {
  return daysLater(start, end) === 1 ? ' (hôm sau)' : '';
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
