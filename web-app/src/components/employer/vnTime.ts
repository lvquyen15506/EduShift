/** Date helpers pinned to Vietnam time (UTC+7, no daylight saving), whatever the browser timezone. */
const TIME_ZONE = 'Asia/Ho_Chi_Minh';
const VN_OFFSET_MS = 7 * 3600 * 1000;

/** The API sometimes returns naive UTC timestamps; make the zone explicit before parsing. */
export function parseApiDate(value: string): Date {
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : value + 'Z');
}

export function formatVnDateTime(value: string): string {
  return parseApiDate(value).toLocaleString('vi-VN', {
    timeZone: TIME_ZONE,
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

export function formatVnDate(value: string): string {
  return parseApiDate(value).toLocaleDateString('vi-VN', { timeZone: TIME_ZONE });
}

export function formatVnTime(value: string): string {
  return parseApiDate(value).toLocaleTimeString('vi-VN', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Split an instant into the `date` (YYYY-MM-DD) and `time` (HH:mm) values of Vietnam wall time. */
export function toVnInputs(value: string): { date: string; time: string } {
  const shifted = new Date(parseApiDate(value).getTime() + VN_OFFSET_MS).toISOString();
  return { date: shifted.slice(0, 10), time: shifted.slice(11, 16) };
}

/** Build the instant for a Vietnam wall-time date and time; returns an invalid Date for bad input. */
export function fromVnInputs(date: string, time: string): Date {
  return new Date(`${date}T${time}:00+07:00`);
}
