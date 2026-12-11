'use client';

import type { ReactNode } from 'react';
import ShiftDaysPicker from './ShiftDaysPicker';
import type { DayMode, ShiftSchedule } from './useShiftSchedule';

type Props = {
  schedule: ShiftSchedule;
  /** Offer posting on several days (new shifts only). */
  allowMultiple: boolean;
  disabled: boolean;
  /** The wage field, shown next to the date. */
  children: ReactNode;
};

const MODES: { value: DayMode; label: string }[] = [
  { value: 'single', label: 'Một ngày' },
  { value: 'multiple', label: 'Nhiều ngày' },
];

function ModeSwitch({ schedule }: { schedule: ShiftSchedule }) {
  return (
    <fieldset className="shift-mode">
      <legend>Đăng ca cho</legend>
      {MODES.map((mode) => (
        <label key={mode.value} className="shift-choice">
          <input
            type="radio"
            name="day_mode"
            value={mode.value}
            checked={schedule.mode === mode.value}
            onChange={() => schedule.changeMode(mode.value)}
          />
          {mode.label}
        </label>
      ))}
    </fieldset>
  );
}

export default function ShiftScheduleFields({ schedule, allowMultiple, disabled, children }: Props) {
  const multiple = schedule.mode === 'multiple';
  return (
    <>
      {allowMultiple && <ModeSwitch schedule={schedule} />}
      {multiple && <ShiftDaysPicker days={schedule.days} onChange={schedule.setDays} />}
      <div className="form-two">
        {!multiple && (
          <label>
            Ngày làm việc
            <input
              name="date"
              required
              type="date"
              value={schedule.date}
              onChange={(event) => schedule.setTime('date', event.target.value)}
              disabled={disabled}
            />
          </label>
        )}
        {children}
      </div>
      <div className="form-two">
        <label>
          Bắt đầu
          <input
            name="start"
            required
            type="time"
            value={schedule.start}
            onChange={(event) => schedule.setTime('start', event.target.value)}
            disabled={disabled}
          />
        </label>
        <label>
          Kết thúc
          <input
            name="end"
            required
            type="time"
            value={schedule.end}
            onChange={(event) => schedule.setTime('end', event.target.value)}
            disabled={disabled}
          />
        </label>
      </div>
      <p className={'shift-end-text' + (schedule.sameTimes ? ' is-error' : '')} aria-live="polite">
        {schedule.sameTimes ? 'Giờ kết thúc phải khác giờ bắt đầu.' : schedule.endText}
      </p>
    </>
  );
}
