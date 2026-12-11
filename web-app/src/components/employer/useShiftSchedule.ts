'use client';

import { useState } from 'react';
import { buildSlot, buildSlots, describeEnd, isDay, scheduleError, slotsError, vnToday } from './shiftSlots';
import type { ShiftSlot } from './types';
import { toVnInputs } from './vnTime';

export type DayMode = 'single' | 'multiple';

type Times = { date: string; start: string; end: string };

const EMPTY: Times = { date: '', start: '', end: '' };
/** Any day works to describe the end time before the user has chosen one. */
const SAMPLE_DAY = '2026-01-01';

function toTimes(slot: ShiftSlot): Times {
  const start = toVnInputs(slot.start_time);
  return { date: start.date, start: start.time, end: toVnInputs(slot.end_time).time };
}

/** State of "when": the chosen day(s) and times, and the shifts they make. */
export function useShiftSchedule(initial?: ShiftSlot) {
  const original = initial ? toTimes(initial) : EMPTY;
  const [mode, setMode] = useState<DayMode>('single');
  const [times, setTimes] = useState<Times>(original);
  const [days, setDays] = useState<string[]>([]);
  const { date, start, end } = times;

  // An untouched shift keeps its exact instants, including seconds or a length the inputs cannot show.
  const untouched =
    initial && date === original.date && start === original.start && end === original.end
      ? { start_time: initial.start_time, end_time: initial.end_time }
      : null;
  const singleDay = date ? [date] : [];
  const chosenDays = mode === 'multiple' ? days : singleDay;
  const described = untouched ?? buildSlot(SAMPLE_DAY, start, end);

  function changeMode(next: DayMode) {
    if (next === 'multiple' && !days.length && isDay(date) && date >= vnToday()) setDays([date]);
    setMode(next);
  }

  return {
    mode,
    changeMode,
    ...times,
    setTime: (name: keyof Times, value: string) => setTimes((current) => ({ ...current, [name]: value })),
    days,
    setDays,
    slots: untouched ? [untouched] : buildSlots(chosenDays, start, end),
    sameTimes: !untouched && start !== '' && start === end,
    endText: described ? describeEnd(described) : '',
    /** Why the schedule cannot be sent, '' when it can. */
    error: untouched ? slotsError([untouched]) : scheduleError(chosenDays, start, end),
  };
}

export type ShiftSchedule = ReturnType<typeof useShiftSchedule>;
