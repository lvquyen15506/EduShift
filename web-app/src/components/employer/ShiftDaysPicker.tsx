'use client';

import { useRef, useState } from 'react';
import DayCalendar from './DayCalendar';
import DayRangeFields from './DayRangeFields';
import {
  MAX_DAYS,
  addRange,
  formatDayLong,
  formatDayShort,
  rangeError,
  vnToday,
  type DayRange,
} from './shiftSlots';

type Props = { days: string[]; onChange: (days: string[]) => void };

const FULL_MESSAGE = `Mỗi lần đăng tối đa ${MAX_DAYS} ngày.`;

function rangeMessage(added: number, full: boolean): string {
  if (full) return `Đã thêm ${added} ngày. ${FULL_MESSAGE}`;
  return added ? `Đã thêm ${added} ngày.` : 'Không có ngày mới nào khớp trong khoảng này.';
}

export default function ShiftDaysPicker({ days, onChange }: Props) {
  const [message, setMessage] = useState('');
  const chosen = useRef<HTMLDivElement>(null);
  const today = vnToday();

  function remove(day: string) {
    setMessage('');
    onChange(days.filter((item) => item !== day));
  }

  function toggle(day: string) {
    if (days.includes(day)) return remove(day);
    if (days.length >= MAX_DAYS) return setMessage(FULL_MESSAGE);
    setMessage('');
    onChange([...days, day].sort());
  }

  function addFromRange(range: DayRange) {
    const error = rangeError(range, today);
    if (error) return setMessage(error);
    const result = addRange(days, range, today);
    setMessage(rangeMessage(result.added, result.full));
    onChange(result.days);
  }

  return (
    <div className="shift-days">
      <div className="shift-days-sources">
        <DayCalendar selected={days} today={today} onToggle={toggle} />
        <DayRangeFields onAdd={addFromRange} />
      </div>
      <div
        className="shift-days-chosen"
        role="group"
        aria-label="Các ngày đã chọn"
        ref={chosen}
        tabIndex={-1}
      >
        <p role="status">{`Đã chọn ${days.length}/${MAX_DAYS} ngày. ${message}`}</p>
        {days.map((day) => (
          <button
            key={day}
            type="button"
            className="shift-day-chip"
            aria-label={'Bỏ ' + formatDayLong(day)}
            onClick={() => {
              remove(day);
              // The chip disappears; keep keyboard focus in the list.
              chosen.current?.focus();
            }}
          >
            {formatDayShort(day)} <span aria-hidden="true">×</span>
          </button>
        ))}
      </div>
    </div>
  );
}
