'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Alert, Button, Empty, Modal, Popconfirm, Spin, Tag, message } from 'antd';
import {
  CalendarOutlined,
  DeleteOutlined,
  LeftOutlined,
  PlusOutlined,
  RightOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import AppShell from '@/components/AppShell';
import { fromVnInputs } from '@/components/employer/vnTime';
import { api } from '@/lib/api';
import { lastAnswer } from '@/lib/answer-cache';
import { addDays, formatShiftRange, slotOnDay, vnDayKey, weekMonday } from '@/lib/vn-time';

type ScheduleType = 'STUDY' | 'BUSY' | 'FREE' | 'WORK';
type ScheduleItem = {
  id: string;
  title: string;
  type: ScheduleType;
  source: 'SCHOOL' | 'MANUAL' | 'SHIFT';
  start_time: string;
  end_time: string;
};

const labels: Record<ScheduleType, string> = { STUDY: 'Lịch học', BUSY: 'Bận', FREE: 'Rảnh', WORK: 'Ca làm' };
const tones: Record<ScheduleType, string> = { STUDY: 'study', BUSY: 'busy', FREE: 'free', WORK: 'work' };
const weekday = ['Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy', 'Chủ nhật'];
/** A typed Vietnam date and time, or null when either is not real. */
function vnDateTime(day: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const parsed = fromVnInputs(day, time);
  return !Number.isNaN(parsed.getTime()) && vnDayKey(parsed) === day ? parsed : null;
}
const dayMonth = (day: string) => day.split('-').reverse().slice(0, 2).join('/');
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Không thể hoàn tất thao tác.';

export default function StudentSchedule() {
  const [items, setItems] = useState<ScheduleItem[] | null>(() =>
    lastAnswer<ScheduleItem[]>('/api/schedules'),
  );
  const [error, setError] = useState('');
  const [week, setWeek] = useState(() => weekMonday(vnDayKey(new Date())));
  const [today] = useState(() => vnDayKey(new Date()));
  const [manualOpen, setManualOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [schoolUser, setSchoolUser] = useState('');
  const [schoolPass, setSchoolPass] = useState('');
  const [schoolConsent, setSchoolConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [messageApi, contextHolder] = message.useMessage();

  const load = useCallback(
    () =>
      api<ScheduleItem[]>('/api/schedules')
        .then((data) => {
          setItems(data);
          setError('');
        })
        .catch((cause) => {
          setError(errorText(cause));
        }),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const days = Array.from({ length: 7 }, (_, index) => addDays(week, index));
  const weekEnd = days[6];
  const weekLabel = `${dayMonth(week)} – ${dayMonth(weekEnd)}/${weekEnd.slice(0, 4)}`;

  async function addManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const day = String(form.get('day') || '');
    const start = vnDateTime(day, String(form.get('start') || ''));
    const end = vnDateTime(day, String(form.get('end') || ''));
    const type = String(form.get('type') || 'STUDY') as ScheduleType;
    const title = String(form.get('title') || '').trim();
    if (!start || !end || end <= start) {
      messageApi.error('Kiểm tra lại ngày và giờ bắt đầu, kết thúc.');
      return;
    }
    if (type !== 'FREE' && !title) {
      messageApi.error('Nhập tên mục lịch.');
      return;
    }
    setBusy(true);
    try {
      await api('/api/schedules', {
        method: 'POST',
        body: JSON.stringify({
          title: title || 'Rảnh',
          type,
          start_time: start.toISOString(),
          end_time: end.toISOString(),
        }),
      });
      setManualOpen(false);
      setWeek(weekMonday(day));
      await load();
      messageApi.success('Đã thêm vào lịch');
    } catch (cause) {
      messageApi.error(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function remove(item: ScheduleItem) {
    if (busy) return;
    setBusy(true);
    try {
      await api('/api/schedules/' + encodeURIComponent(item.id), { method: 'DELETE' });
      await load();
      messageApi.success('Đã xóa mục lịch');
    } catch (cause) {
      messageApi.error(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  function closeSync() {
    setSyncOpen(false);
    setSchoolUser('');
    setSchoolPass('');
    setSchoolConsent(false);
  }
  async function syncSchool(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !schoolUser.trim() || !schoolPass || !schoolConsent) return;
    setBusy(true);
    try {
      const result = await api<{ synced: number }>('/api/schedules/sync-school', {
        method: 'POST',
        body: JSON.stringify({ username: schoolUser.trim(), password: schoolPass }),
      });
      closeSync();
      await load();
      messageApi.success('Đã đồng bộ ' + result.synced + ' buổi học');
    } catch (cause) {
      messageApi.error(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      {contextHolder}
      <div className="role-page student-page schedule-page">
        <div className="role-heading">
          <div>
            <span className="eyebrow">SINH VIÊN / THỜI GIAN CỦA BẠN</span>
            <h1>Lịch học & lịch rảnh</h1>
            <p>EduShift dùng lịch này để tìm ca làm không trùng giờ học.</p>
          </div>
          <div className="schedule-actions">
            <Button icon={<SyncOutlined />} onClick={() => setSyncOpen(true)}>
              Đồng bộ lịch trường
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setManualOpen(true)}>
              Thêm lịch
            </Button>
          </div>
        </div>
        {error && (
          <Alert
            type="error"
            title="Không tải được lịch"
            description={error}
            action={<Button onClick={() => void load()}>Thử lại</Button>}
          />
        )}
        {items?.length === 0 && (
          <section className="schedule-start panel" aria-labelledby="schedule-start-title">
            <div>
              <h2 id="schedule-start-title">Khai báo lịch học để thấy ca vừa khít</h2>
              <p>
                Khi biết giờ học và giờ bận, EduShift chỉ gợi ý ca không trùng lịch và xếp bạn lên trước khi
                doanh nghiệp tìm người. Mất khoảng 1 phút.
              </p>
            </div>
            <div className="schedule-start-actions">
              <Button type="primary" size="large" icon={<SyncOutlined />} onClick={() => setSyncOpen(true)}>
                Đồng bộ từ lịch trường
              </Button>
              <Button size="large" icon={<PlusOutlined />} onClick={() => setManualOpen(true)}>
                Nhập tay
              </Button>
            </div>
          </section>
        )}
        <section className="schedule-calendar panel" aria-label="Lịch theo tuần">
          <div className="schedule-toolbar">
            <div>
              <CalendarOutlined />
              <strong>Tuần {weekLabel}</strong>
            </div>
            <div>
              <Button size="small" onClick={() => setWeek(weekMonday(vnDayKey(new Date())))}>
                Hôm nay
              </Button>
              <Button
                size="small"
                aria-label="Tuần trước"
                icon={<LeftOutlined />}
                onClick={() => setWeek((current) => addDays(current, -7))}
              />
              <Button
                size="small"
                aria-label="Tuần sau"
                icon={<RightOutlined />}
                onClick={() => setWeek((current) => addDays(current, 7))}
              />
            </div>
          </div>
          {!items ? (
            error ? (
              <div className="schedule-empty">
                <Empty description="Không tải được lịch" />
              </div>
            ) : (
              <div className="schedule-loading">
                <Spin />
              </div>
            )
          ) : (
            <div className="schedule-week-scroll">
              <div className="schedule-week">
                {days.map((day, index) => {
                  const events = items.flatMap((item) => {
                    const slot = slotOnDay(item, day);
                    return slot ? [{ item, slot }] : [];
                  });
                  return (
                    <div className={'schedule-day' + (day === today ? ' is-today' : '')} key={day}>
                      <div className="schedule-day-head">
                        <span>{weekday[index]}</span>
                        <b>{Number(day.slice(8))}</b>
                      </div>
                      <div className="schedule-day-events">
                        {events.length ? (
                          events.map(({ item, slot }) => (
                            <div className={'schedule-event ' + tones[item.type]} key={item.id}>
                              <small>{slot.label}</small>
                              <b>{item.title || labels[item.type]}</b>
                              {slot.continued && (
                                <small className="schedule-event-continued">tiếp từ hôm trước</small>
                              )}
                            </div>
                          ))
                        ) : (
                          <span className="schedule-day-empty">Chưa có lịch</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
        <div className="schedule-legend">
          <span>
            <i className="study" />
            Lịch học
          </span>
          <span>
            <i className="busy" />
            Bận
          </span>
          <span>
            <i className="free" />
            Rảnh
          </span>
          <span>
            <i className="work" />
            Ca đã nhận
          </span>
        </div>
        <section className="schedule-list-section">
          <div className="role-section-head">
            <div>
              <span className="eyebrow">TẤT CẢ MỤC LỊCH</span>
              <h2>Thời gian đã khai báo</h2>
              <p>{items?.length || 0} mục lịch, gồm lịch trường, lịch nhập tay và ca đã nhận.</p>
            </div>
          </div>
          {items &&
            (items.length ? (
              <div className="schedule-list">
                {items.map((item) => (
                  <div className="schedule-list-item panel" key={item.id}>
                    <span className={'schedule-list-mark ' + tones[item.type]}>
                      <CalendarOutlined />
                    </span>
                    <div>
                      <b>{item.title || labels[item.type]}</b>
                      <small>{formatShiftRange(item.start_time, item.end_time)}</small>
                      <small>
                        {item.source === 'SCHOOL'
                          ? 'Từ cổng trường'
                          : item.source === 'SHIFT'
                            ? 'Ca đã nhận'
                            : 'Tự thêm'}
                      </small>
                    </div>
                    <Tag
                      color={
                        item.type === 'FREE'
                          ? 'green'
                          : item.type === 'BUSY'
                            ? 'orange'
                            : item.type === 'WORK'
                              ? 'purple'
                              : 'magenta'
                      }
                    >
                      {labels[item.type]}
                    </Tag>
                    {item.source !== 'SHIFT' && (
                      <Popconfirm
                        title="Xóa mục lịch này?"
                        onConfirm={() => void remove(item)}
                        okText="Xóa"
                        cancelText="Hủy"
                      >
                        <Button
                          type="text"
                          danger
                          icon={<DeleteOutlined />}
                          aria-label={'Xóa ' + (item.title || labels[item.type])}
                          disabled={busy}
                        />
                      </Popconfirm>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="schedule-empty panel">
                <Empty description="Chưa có lịch. Hãy thêm lịch học để được xếp hạng đúng khi doanh nghiệp tìm người." />
              </div>
            ))}
        </section>
        <Modal
          title="Thêm lịch thủ công"
          open={manualOpen}
          onCancel={() => setManualOpen(false)}
          footer={null}
          destroyOnHidden
        >
          <form className="schedule-form" onSubmit={addManual}>
            <label>
              Tên mục lịch
              <input name="title" maxLength={200} placeholder="Ví dụ: Toán cao cấp" />
            </label>
            <label>
              Loại lịch
              <select name="type" defaultValue="STUDY">
                <option value="STUDY">Lịch học</option>
                <option value="BUSY">Bận</option>
                <option value="FREE">Rảnh</option>
              </select>
            </label>
            <label>
              Ngày
              <input name="day" type="date" defaultValue={today} required />
            </label>
            <div className="schedule-form-times">
              <label>
                Bắt đầu
                <input name="start" type="time" defaultValue="08:00" required />
              </label>
              <label>
                Kết thúc
                <input name="end" type="time" defaultValue="10:00" required />
              </label>
            </div>
            <div className="schedule-form-footer">
              <Button onClick={() => setManualOpen(false)}>Hủy</Button>
              <Button type="primary" htmlType="submit" loading={busy}>
                Lưu vào lịch
              </Button>
            </div>
          </form>
        </Modal>
        <Modal title="Đồng bộ lịch trường" open={syncOpen} onCancel={closeSync} footer={null} destroyOnHidden>
          <form className="schedule-form" onSubmit={syncSchool}>
            <Alert
              type="warning"
              showIcon
              title="Mật khẩu được gửi cho bên thứ ba"
              description="Để lấy lịch, EduShift chuyển tài khoản và mật khẩu cổng trường của bạn tới dịch vụ lichhocsv.com, không do EduShift quản lý. EduShift không lưu mật khẩu này. Nếu không muốn chia sẻ, hãy đóng cửa sổ và tự thêm lịch."
            />
            <p>Lịch bạn tự thêm vẫn được giữ lại sau khi đồng bộ.</p>
            <label>
              Tài khoản cổng trường
              <input
                value={schoolUser}
                onChange={(event) => setSchoolUser(event.target.value)}
                autoComplete="username"
                required
                placeholder="Mã sinh viên"
              />
            </label>
            <label>
              Mật khẩu cổng trường
              <input
                value={schoolPass}
                onChange={(event) => setSchoolPass(event.target.value)}
                type="password"
                autoComplete="current-password"
                required
                placeholder="Mật khẩu"
              />
            </label>
            <label className="schedule-consent">
              <input
                type="checkbox"
                checked={schoolConsent}
                onChange={(event) => setSchoolConsent(event.target.checked)}
                required
              />
              <span>Tôi đồng ý gửi tài khoản và mật khẩu cổng trường tới lichhocsv.com để lấy lịch học.</span>
            </label>
            <div className="schedule-form-footer">
              <Button onClick={closeSync}>Hủy</Button>
              <Button type="primary" htmlType="submit" loading={busy} disabled={!schoolConsent}>
                Đồng bộ ngay
              </Button>
            </div>
          </form>
        </Modal>
      </div>
    </AppShell>
  );
}
