import { formatShiftRange, formatTime, toVnDateInput, vnDayKey } from './format';
import type { ScheduleItem } from './types';

/** One row of the schedule list: an item on one Vietnam calendar day. */
export type ScheduleRow = { key: string; item: ScheduleItem; time: string; continued: boolean; at: number };

const DAY_MS = 24 * 3600 * 1000;

/** The day an item starts, then one more row for every later day it reaches into. */
function rowsOf(item: ScheduleItem): ScheduleRow[] {
  const start = new Date(item.start_time).getTime();
  const end = new Date(item.end_time).getTime();
  const rows: ScheduleRow[] = [
    {
      key: item.id,
      item,
      time: formatShiftRange(item.start_time, item.end_time),
      continued: false,
      at: start,
    },
  ];
  // Strictly before the end: an item ending exactly at midnight does not reach the next day.
  let day = Date.parse(vnDayKey(start) + 'T00:00:00+07:00') + DAY_MS;
  for (; day < end; day += DAY_MS) {
    const date = vnDayKey(day);
    const until = day + DAY_MS <= end ? 'cả ngày' : `đến ${formatTime(end)}`;
    rows.push({
      key: `${item.id}:${date}`,
      item,
      time: `${toVnDateInput(date)} · ${until}`,
      continued: true,
      at: day,
    });
  }
  return rows;
}

export function scheduleRows(items: ScheduleItem[]): ScheduleRow[] {
  return items.flatMap(rowsOf).sort((a, b) => a.at - b.at);
}
