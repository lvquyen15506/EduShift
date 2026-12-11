/**
 * Pure date logic of the shift form. A "day" is a Vietnam calendar day written YYYY-MM-DD, so days
 * compare and sort as plain strings and never depend on the browser time zone.
 */
import type { ShiftSlot } from './types';
import { fromVnInputs, parseApiDate, toVnInputs } from './vnTime';

/** The API accepts at most this many shifts in one post. */
export const MAX_DAYS = 31;

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** Monday first; `value` follows Date.getUTCDay(). */
export const WEEKDAYS = [
  { value: 1, short: 'T2', long: 'Thứ Hai' },
  { value: 2, short: 'T3', long: 'Thứ Ba' },
  { value: 3, short: 'T4', long: 'Thứ Tư' },
  { value: 4, short: 'T5', long: 'Thứ Năm' },
  { value: 5, short: 'T6', long: 'Thứ Sáu' },
  { value: 6, short: 'T7', long: 'Thứ Bảy' },
  { value: 0, short: 'CN', long: 'Chủ Nhật' },
];

// ---- Days ----

function utcMidnight(day: string): Date {
  return new Date(day + 'T00:00:00Z');
}

/** True for a real day with a four-digit year; a half-typed date input is not one. */
export function isDay(value: string): boolean {
  return /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(utcMidnight(value).getTime());
}

/** Today's date in Vietnam. */
export function vnToday(now = new Date()): string {
  return toVnInputs(now.toISOString()).date;
}

export function addDays(day: string, count: number): string {
  return new Date(utcMidnight(day).getTime() + count * DAY_MS).toISOString().slice(0, 10);
}

function weekdayOf(day: string) {
  const value = utcMidnight(day).getUTCDay();
  return WEEKDAYS.find((weekday) => weekday.value === value)!;
}

/** "18/12/2026" */
export function formatDay(day: string): string {
  return day.split('-').reverse().join('/');
}

/** "Thứ Sáu, 18/12/2026" */
export function formatDayLong(day: string): string {
  return `${weekdayOf(day).long}, ${formatDay(day)}`;
}

/** "T6 18/12/2026" */
export function formatDayShort(day: string): string {
  return `${weekdayOf(day).short} ${formatDay(day)}`;
}

// ---- Months (YYYY-MM) ----

export function shiftMonth(month: string, count: number): string {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + count, 1)).toISOString().slice(0, 7);
}

/** Days of a month for a Monday-first grid; null fills the cells before day 1. */
export function monthCells(month: string): (string | null)[] {
  const first = month + '-01';
  const blanks = WEEKDAYS.indexOf(weekdayOf(first));
  const length = Number(addDays(shiftMonth(month, 1) + '-01', -1).slice(8));
  return [...Array<null>(blanks).fill(null), ...Array.from({ length }, (_, index) => addDays(first, index))];
}

// ---- Choosing days ----

export type DayRange = { from: string; to: string; weekdays: number[] };

/** Why a range cannot be used, or '' when it can. */
export function rangeError({ from, to, weekdays }: DayRange, today: string): string {
  if (!isDay(from) || !isDay(to)) return 'Chọn đủ từ ngày và đến ngày.';
  if (to < from) return 'Đến ngày phải bằng hoặc sau từ ngày.';
  if (to < today) return 'Khoảng ngày này đã qua.';
  if (!weekdays.length) return 'Chọn ít nhất một thứ trong tuần.';
  return '';
}

/** Add the matching days that are not past, earliest first, until MAX_DAYS is reached. */
export function addRange(
  selected: string[],
  { from, to, weekdays }: DayRange,
  today: string,
): { days: string[]; added: number; full: boolean } {
  const days = new Set(selected);
  let full = false;
  for (let day = from > today ? from : today; day <= to; day = addDays(day, 1)) {
    if (days.has(day) || !weekdays.includes(weekdayOf(day).value)) continue;
    full = days.size >= MAX_DAYS;
    if (full) break;
    days.add(day);
  }
  return { days: [...days].sort(), added: days.size - selected.length, full };
}

// ---- Shifts ----

/** The shift on one day; an end time before the start belongs to the next day. Null if invalid. */
export function buildSlot(day: string, start: string, end: string): ShiftSlot | null {
  if (!isDay(day) || !start || !end || start === end) return null;
  const startAt = fromVnInputs(day, start);
  const endAt = fromVnInputs(day, end);
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) return null;
  const lastsUntil = endAt > startAt ? endAt : new Date(endAt.getTime() + DAY_MS);
  return { start_time: startAt.toISOString(), end_time: lastsUntil.toISOString() };
}

/** One shift per day, in time order. */
export function buildSlots(days: string[], start: string, end: string): ShiftSlot[] {
  return [...days].sort().flatMap((day) => buildSlot(day, start, end) ?? []);
}

/** Why these shifts cannot be posted, naming the day; '' when they can. */
export function slotsError(slots: ShiftSlot[], now = new Date()): string {
  let previousEnd = 0;
  for (const slot of slots) {
    const start = parseApiDate(slot.start_time);
    const day = formatDay(toVnInputs(slot.start_time).date);
    if (start <= now) return `Giờ bắt đầu ngày ${day} đã qua. Hãy chọn giờ hoặc ngày khác.`;
    if (start.getTime() < previousEnd) return `Ca ngày ${day} bắt đầu khi ca trước đó chưa kết thúc.`;
    previousEnd = parseApiDate(slot.end_time).getTime();
  }
  return '';
}

/** Check what the user entered: days, times, then the shifts they make. */
export function scheduleError(days: string[], start: string, end: string, now = new Date()): string {
  if (!days.length) return 'Chọn ít nhất một ngày làm việc.';
  if (!days.every(isDay)) return 'Ngày làm việc không hợp lệ.';
  if (!start || !end) return 'Nhập giờ bắt đầu và giờ kết thúc.';
  if (start === end) return 'Giờ kết thúc phải khác giờ bắt đầu.';
  return slotsError(buildSlots(days, start, end), now);
}

function endDayLabel(slot: ShiftSlot): string {
  const startDay = toVnInputs(slot.start_time).date;
  const endDay = toVnInputs(slot.end_time).date;
  if (endDay === startDay) return '';
  return endDay === addDays(startDay, 1) ? 'hôm sau' : 'ngày ' + formatDay(endDay);
}

function formatDuration(slot: ShiftSlot): string {
  const ms = parseApiDate(slot.end_time).getTime() - parseApiDate(slot.start_time).getTime();
  const total = Math.round(ms / MINUTE_MS);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return [hours && `${hours} giờ`, minutes && `${minutes} phút`].filter(Boolean).join(' ');
}

/** "Kết thúc 02:00 hôm sau · ca dài 4 giờ" */
export function describeEnd(slot: ShiftSlot): string {
  const { time } = toVnInputs(slot.end_time);
  return `Kết thúc ${time} ${endDayLabel(slot) || 'cùng ngày'} · ca dài ${formatDuration(slot)}`;
}

/** "22:00 – 02:00 (hôm sau)" */
export function formatSlotTimes(slot: ShiftSlot): string {
  const label = endDayLabel(slot);
  const times = `${toVnInputs(slot.start_time).time} – ${toVnInputs(slot.end_time).time}`;
  return label ? `${times} (${label})` : times;
}
