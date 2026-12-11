'use client';

import { KeyboardEvent, useState } from 'react';
import { WEEKDAYS, type DayRange } from './shiftSlots';

/** Choose days by range and weekday. The inputs have no `name`: they only help to fill the day list. */
export default function DayRangeFields({ onAdd }: { onAdd: (range: DayRange) => void }) {
  const [range, setRange] = useState<DayRange>({ from: '', to: '', weekdays: [] });

  function toggleWeekday(value: number) {
    const weekdays = range.weekdays.includes(value)
      ? range.weekdays.filter((item) => item !== value)
      : [...range.weekdays, value];
    setRange({ ...range, weekdays });
  }

  // Enter in these fields would otherwise post the whole form.
  function addOnEnter(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    onAdd(range);
  }

  return (
    <div className="day-range" role="group" aria-label="Thêm ngày theo khoảng">
      <strong>Thêm nhanh theo khoảng</strong>
      <div className="day-range-dates">
        <label>
          Từ ngày
          <input
            type="date"
            value={range.from}
            onChange={(event) => setRange({ ...range, from: event.target.value })}
            onKeyDown={addOnEnter}
          />
        </label>
        <label>
          Đến ngày
          <input
            type="date"
            value={range.to}
            onChange={(event) => setRange({ ...range, to: event.target.value })}
            onKeyDown={addOnEnter}
          />
        </label>
      </div>
      <div className="day-range-weekdays" role="group" aria-label="Các thứ trong tuần">
        {WEEKDAYS.map((weekday) => (
          <label key={weekday.value} className="shift-choice">
            <input
              type="checkbox"
              aria-label={weekday.long}
              checked={range.weekdays.includes(weekday.value)}
              onChange={() => toggleWeekday(weekday.value)}
              onKeyDown={addOnEnter}
            />
            {weekday.short}
          </label>
        ))}
      </div>
      <button type="button" className="secondary" onClick={() => onAdd(range)}>
        Thêm các ngày này
      </button>
    </div>
  );
}
