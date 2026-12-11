import { formatDayLong, formatSlotTimes } from './shiftSlots';
import type { ShiftSlot } from './types';
import { toVnInputs } from './vnTime';

/** The shifts that will be created, in order, and what is wrong with them if anything. */
export default function ShiftPreview({ slots, error }: { slots: ShiftSlot[]; error: string }) {
  return (
    <section className="shift-preview" aria-labelledby="shift-preview-title">
      <h3 id="shift-preview-title">Các ca sẽ đăng</h3>
      {slots.length ? (
        <ol>
          {slots.map((slot) => (
            <li key={slot.start_time}>
              <b>{formatDayLong(toVnInputs(slot.start_time).date)}</b>
              <span>{formatSlotTimes(slot)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p>Chọn ngày và giờ để xem trước danh sách ca.</p>
      )}
      <p className="shift-preview-error" aria-live="polite">
        {slots.length ? error : ''}
      </p>
    </section>
  );
}
