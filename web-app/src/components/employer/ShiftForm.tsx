'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { Alert } from 'antd';
import LocationPicker from '@/components/LocationPicker';
import type { EmployerShift, ShiftValues } from './types';
import { fromVnInputs, toVnInputs } from './vnTime';

type Props = {
  /** Existing shift when editing; omit when creating. */
  initial?: EmployerShift;
  /** Time and location are frozen because somebody already holds the shift. */
  locked?: boolean;
  submitLabel: string;
  savingLabel: string;
  /** Throw an Error to show its message above the form. */
  onSubmit: (values: ShiftValues) => Promise<void>;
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

export default function ShiftForm({
  initial,
  locked = false,
  submitLabel,
  savingLabel,
  onSubmit,
  onCancel,
}: Props) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const start = initial ? toVnInputs(initial.start_time) : null;
  const end = initial ? toVnInputs(initial.end_time) : null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = new FormData(event.currentTarget);
    const rate = Number(form.get('hourly_rate'));
    const workers = Number(form.get('required_workers'));
    let startTime = initial?.start_time ?? '';
    let endTime = initial?.end_time ?? '';
    let location = initial?.location ?? '';
    let latitude = initial?.latitude ?? null;
    let longitude = initial?.longitude ?? null;

    if (!locked || !initial) {
      const date = String(form.get('date') || '');
      const startAt = fromVnInputs(date, String(form.get('start') || ''));
      const endAt = fromVnInputs(date, String(form.get('end') || ''));
      if (
        !date ||
        Number.isNaN(startAt.getTime()) ||
        Number.isNaN(endAt.getTime()) ||
        startAt <= new Date() ||
        endAt <= startAt
      ) {
        setError('Chọn thời gian trong tương lai và giờ kết thúc sau giờ bắt đầu.');
        return;
      }
      startTime = startAt.toISOString();
      endTime = endAt.toISOString();
      location = String(form.get('location')).trim();
      const coordinates = parseCoordinates(
        String(form.get('latitude') || '').trim(),
        String(form.get('longitude') || '').trim(),
      );
      if (!coordinates.ok) {
        setError('Nhập đủ vĩ độ và kinh độ hợp lệ hoặc để trống cả hai.');
        return;
      }
      latitude = coordinates.lat;
      longitude = coordinates.lng;
    }
    if (!Number.isFinite(rate) || rate <= 0 || !Number.isInteger(workers) || workers < 1) {
      setError('Nhập mức lương lớn hơn 0 và số lượng cần tuyển hợp lệ.');
      return;
    }
    if (locked && initial?.hourly_rate != null && rate < initial.hourly_rate) {
      setError('Không thể giảm mức lương khi đã có sinh viên nhận ca.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await onSubmit({
        title: String(form.get('title')).trim(),
        description: String(form.get('description')).trim(),
        location,
        latitude,
        longitude,
        start_time: startTime,
        end_time: endTime,
        hourly_rate: rate,
        required_workers: workers,
        required_skills: String(form.get('required_skills') || '')
          .split(',')
          .map((skill) => skill.trim())
          .filter(Boolean),
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể lưu ca làm việc.');
      setSaving(false);
    }
  }

  return (
    <form className="panel form-panel" onSubmit={submit}>
      {error && (
        <Alert
          type="error"
          title={error}
          description={
            /lượt đăng ca/i.test(error) ? <Link href="/pricing">Xem gói đăng ca →</Link> : undefined
          }
          style={{ marginBottom: 20 }}
        />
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
        <div className="form-two">
          <label>
            Ngày làm việc
            <input name="date" required type="date" defaultValue={start?.date} disabled={locked} />
          </label>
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
        </div>
        <div className="form-two">
          <label>
            Bắt đầu
            <input name="start" required type="time" defaultValue={start?.time} disabled={locked} />
          </label>
          <label>
            Kết thúc
            <input name="end" required type="time" defaultValue={end?.time} disabled={locked} />
          </label>
        </div>
      </div>
      <div className="form-actions">
        <button type="button" className="secondary" onClick={onCancel}>
          Hủy
        </button>
        <button className="primary" type="submit" disabled={saving}>
          {saving ? savingLabel : submitLabel}
        </button>
      </div>
    </form>
  );
}
