'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Alert } from 'antd';
import LocationPicker from '@/components/LocationPicker';
import { ApiError } from '@/lib/api';
import PostQuotaNote from './PostQuotaNote';
import ShiftPreview from './ShiftPreview';
import ShiftScheduleFields from './ShiftScheduleFields';
import VerificationNotice, { useAwaitingVerification } from './VerificationNotice';
import { missingPosts, usePostQuota } from './postQuota';
import type { EmployerShift, ShiftDetails, ShiftSlot } from './types';
import { useShiftSchedule } from './useShiftSchedule';

type Props = {
  /** Existing shift when editing; omit when creating. */
  initial?: EmployerShift;
  /** Time and location are frozen because somebody already holds the shift. */
  locked?: boolean;
  submitLabel: string;
  savingLabel: string;
  /** One slot per chosen day, in order. Throw an Error to show its message above the form. */
  onSubmit: (details: ShiftDetails, slots: ShiftSlot[]) => Promise<void>;
  onCancel: () => void;
};

function parseCoordinates(
  latText: string,
  lngText: string,
): { ok: boolean; lat: number | null; lng: number | null } {
  if (Boolean(latText) !== Boolean(lngText)) return { ok: false, lat: null, lng: null };
  if (!latText) return { ok: true, lat: null, lng: null };
  const lat = Number(latText);
  const lng = Number(lngText);
  const valid = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  return { ok: valid, lat, lng };
}

function text(form: FormData, name: string): string {
  return String(form.get(name) || '').trim();
}

/** Location as typed, or the stored one while it is frozen. Throws when the coordinates are wrong. */
function readPlace(form: FormData, frozen?: EmployerShift) {
  if (frozen) return { location: frozen.location, latitude: frozen.latitude, longitude: frozen.longitude };
  const coordinates = parseCoordinates(text(form, 'latitude'), text(form, 'longitude'));
  if (!coordinates.ok) throw new Error('Nhập đủ vĩ độ và kinh độ hợp lệ hoặc để trống cả hai.');
  return { location: text(form, 'location'), latitude: coordinates.lat, longitude: coordinates.lng };
}

/** Read and check everything but the schedule; throws an Error with the message to show. */
function readDetails(form: FormData, frozen?: EmployerShift): ShiftDetails {
  const place = readPlace(form, frozen);
  const rate = Number(form.get('hourly_rate'));
  const workers = Number(form.get('required_workers'));
  if (!Number.isFinite(rate) || rate <= 0 || !Number.isInteger(workers) || workers < 1)
    throw new Error('Nhập mức lương lớn hơn 0 và số lượng cần tuyển hợp lệ.');
  if (frozen?.hourly_rate != null && rate < frozen.hourly_rate)
    throw new Error('Không thể giảm mức lương khi đã có sinh viên nhận ca.');
  return {
    ...place,
    title: text(form, 'title'),
    description: text(form, 'description'),
    hourly_rate: rate,
    required_workers: workers,
    required_skills: text(form, 'required_skills')
      .split(',')
      .map((skill) => skill.trim())
      .filter(Boolean),
  };
}

export default function ShiftForm({
  initial,
  locked = false,
  submitLabel,
  savingLabel,
  onSubmit,
  onCancel,
}: Props) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const errorBox = useRef<HTMLDivElement>(null);
  const schedule = useShiftSchedule(initial);
  const { quota, reload: reloadQuota } = usePostQuota(!initial);
  const awaitingVerification = useAwaitingVerification(!initial);
  const multiple = schedule.mode === 'multiple';
  const postCount = multiple ? schedule.days.length : 1;
  // A batch is refused as a whole, so stop it here. A single shift is left to the server.
  const blocked = awaitingVerification || (multiple && missingPosts(quota, postCount) > 0);

  const outOfPosts = error instanceof ApiError && error.status === 402;

  // The submit button is far below the message on a phone.
  useEffect(() => {
    if (error) errorBox.current?.scrollIntoView({ block: 'center' });
  }, [error]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || blocked) return;
    const form = new FormData(event.currentTarget);
    setError(null);
    try {
      if (!locked && schedule.error) throw new Error(schedule.error);
      const details = readDetails(form, locked ? initial : undefined);
      setSaving(true);
      await onSubmit(details, schedule.slots);
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error('Không thể lưu ca làm việc.'));
      setSaving(false);
      reloadQuota();
    }
  }

  return (
    <form className="panel form-panel" onSubmit={submit}>
      {awaitingVerification && <VerificationNotice />}
      {error && (
        <div ref={errorBox}>
          <Alert
            type="error"
            title={error.message}
            description={outOfPosts ? <Link href="/pricing">Xem gói đăng ca →</Link> : undefined}
            style={{ marginBottom: 20 }}
          />
        </div>
      )}
      {locked && (
        <Alert
          type="info"
          showIcon
          title="Thời gian và địa điểm đang bị khoá"
          description="Đã có sinh viên nhận ca nên không thể đổi giờ hoặc địa điểm, và không thể giảm mức lương. Muốn đổi, hãy huỷ ca của sinh viên trước."
          style={{ marginBottom: 20 }}
        />
      )}
      <div className="form-section">
        <h2>Thông tin ca làm</h2>
        <p>Thông tin này sẽ được hiển thị cho sinh viên phù hợp.</p>
        <label>
          Tên vị trí
          <input
            name="title"
            required
            maxLength={200}
            placeholder="Ví dụ: Nhân viên phục vụ"
            defaultValue={initial?.title}
          />
        </label>
        <label>
          Mô tả công việc
          <textarea
            name="description"
            required
            placeholder="Mô tả ngắn gọn công việc và yêu cầu..."
            defaultValue={initial?.description ?? ''}
          />
        </label>
        <div className="form-two">
          {locked && initial ? (
            <label>
              Tên quán / địa chỉ
              <input name="location" value={initial.location} readOnly disabled />
            </label>
          ) : (
            <LocationPicker
              initialLocation={initial?.location}
              initialLatitude={initial?.latitude}
              initialLongitude={initial?.longitude}
            />
          )}
          <label>
            Số lượng cần tuyển
            <input
              name="required_workers"
              required
              type="number"
              min="1"
              step="1"
              defaultValue={initial?.required_workers ?? 1}
            />
          </label>
        </div>
        <label>
          Kỹ năng cần có (ngăn cách bằng dấu phẩy)
          <input
            name="required_skills"
            placeholder="Ví dụ: giao tiếp, phục vụ"
            defaultValue={initial?.required_skills.join(', ')}
          />
        </label>
      </div>
      <div className="form-section">
        <h2>Thời gian &amp; thu nhập</h2>
        <p>Giờ theo múi giờ Việt Nam (UTC+7).</p>
        <ShiftScheduleFields schedule={schedule} allowMultiple={!initial} disabled={locked}>
          <label>
            Mức lương / giờ (VNĐ)
            <input
              name="hourly_rate"
              required
              type="number"
              min={locked && initial?.hourly_rate ? initial.hourly_rate : 1000}
              step="1000"
              placeholder="50000"
              defaultValue={initial?.hourly_rate ?? undefined}
            />
          </label>
        </ShiftScheduleFields>
        {multiple && <ShiftPreview slots={schedule.slots} error={schedule.error} />}
        {!initial && <PostQuotaNote id="post-quota" quota={quota} count={postCount} />}
      </div>
      <div className="form-actions">
        <button type="button" className="secondary" onClick={onCancel}>
          Hủy
        </button>
        <button
          className="primary"
          type="submit"
          disabled={saving || blocked}
          aria-describedby={initial ? undefined : 'post-quota'}
        >
          {saving ? savingLabel : postCount > 1 ? `Đăng ${postCount} ca` : submitLabel}
        </button>
      </div>
    </form>
  );
}
