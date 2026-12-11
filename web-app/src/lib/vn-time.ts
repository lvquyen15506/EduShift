import { parseApiDate } from '@/components/employer/vnTime';

/** Date helpers that always render in Vietnam time, whatever the browser time zone is. */

export const VN_TIME_ZONE = 'Asia/Ho_Chi_Minh';

const VN_OFFSET_MS = 7 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;

function toDate(value: string | number | Date): Date {
  return typeof value === 'string' ? parseApiDate(value) : new Date(value);
}

function format(value: string | number | Date, options: Intl.DateTimeFormatOptions): string {
  const date = toDate(value);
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

/** How many Vietnam calendar days after `start` the `end` falls (0 = same day). */
function daysLater(start: string, end: string): number {
  const dayNumber = (value: string) => Math.floor((toDate(value).getTime() + VN_OFFSET_MS) / DAY_MS);
  return dayNumber(end) - dayNumber(start);
}

/** End of a shift: "12:00", "02:00 (hôm sau)", or "02:00 ngày 23/12/2026" for an even later day. */
export function formatShiftEnd(start: string, end: string): string {
  const days = daysLater(start, end);
  if (days === 1) return `${formatTime(end)} (hôm sau)`;
  return days > 1 ? `${formatTime(end)} ngày ${formatDate(end)}` : formatTime(end);
}

/** "08:00 – 12:00", or "22:00 – 02:00 (hôm sau)" for an overnight shift. */
export function formatShiftTimes(start: string, end: string): string {
  return `${formatTime(start)} – ${formatShiftEnd(start, end)}`;
}

/** "dd/mm/yyyy · 08:00 – 12:00" for a shift. */
export function formatShiftRange(start: string, end: string): string {
  return `${formatDate(start)} · ${formatShiftTimes(start, end)}`;
}

/** For places that only show the start: " – 02:00 (hôm sau)" when overnight, otherwise nothing. */
export function overnightEnd(start: string, end: string): string {
  return daysLater(start, end) > 0 ? ` – ${formatShiftEnd(start, end)}` : '';
}

/* ---- Calendar days. A day key is a Vietnam date, YYYY-MM-DD. ---- */

export function vnDayKey(value: string | number | Date): string {
  return new Date(toDate(value).getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(dayKey: string, days: number): string {
  return new Date(Date.parse(dayKey + 'T00:00:00Z') + days * DAY_MS).toISOString().slice(0, 10);
}

/** Monday of the week that contains this day. */
export function weekMonday(dayKey: string): string {
  return addDays(dayKey, -((new Date(dayKey + 'T00:00:00Z').getUTCDay() + 6) % 7));
}

export type DaySlot = { label: string; continued: boolean };

/**
 * How an item looks on one calendar day, or null when it does not touch that day. An item that ends
 * exactly at midnight does not reach the next day.
 */
export function slotOnDay(item: { start_time: string; end_time: string }, dayKey: string): DaySlot | null {
  const dayStart = Date.parse(dayKey + 'T00:00:00+07:00');
  const dayEnd = dayStart + DAY_MS;
  const start = toDate(item.start_time).getTime();
  const end = toDate(item.end_time).getTime();
  if (start >= dayEnd || end <= dayStart) return null;
  if (start >= dayStart) {
    return { label: formatShiftTimes(item.start_time, item.end_time), continued: false };
  }
  return { label: end >= dayEnd ? 'cả ngày' : `đến ${formatTime(end)}`, continued: true };
}
