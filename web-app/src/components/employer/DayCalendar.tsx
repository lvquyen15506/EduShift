'use client';

import { useState } from 'react';
import { WEEKDAYS, formatDayLong, monthCells, shiftMonth } from './shiftSlots';

type Props = {
  selected: string[];
  /** Earliest day that can be chosen. */
  today: string;
  onToggle: (day: string) => void;
};

export default function DayCalendar({ selected, today, onToggle }: Props) {
  const [month, setMonth] = useState((selected[0] ?? today).slice(0, 7));
  const [year, number] = month.split('-');
  return (
    <div className="day-calendar" role="group" aria-label="Chọn từng ngày trên lịch">
      <div className="day-calendar-head">
        <button
          type="button"
          aria-label="Tháng trước"
          disabled={month <= today.slice(0, 7)}
          onClick={() => setMonth(shiftMonth(month, -1))}
        >
          ‹
        </button>
        <strong aria-live="polite">{`Tháng ${Number(number)}/${year}`}</strong>
        <button type="button" aria-label="Tháng sau" onClick={() => setMonth(shiftMonth(month, 1))}>
          ›
        </button>
      </div>
      <div className="day-calendar-grid">
        {WEEKDAYS.map((weekday) => (
          <span key={weekday.value} aria-hidden="true">
            {weekday.short}
          </span>
        ))}
        {monthCells(month).map((day, index) =>
          day ? (
            <button
              key={day}
              type="button"
              aria-label={formatDayLong(day)}
              aria-pressed={selected.includes(day)}
              aria-current={day === today ? 'date' : undefined}
              disabled={day < today}
              onClick={() => onToggle(day)}
            >
              {Number(day.slice(8))}
            </button>
          ) : (
            <span key={'blank-' + index} />
          ),
        )}
      </div>
    </div>
  );
}
