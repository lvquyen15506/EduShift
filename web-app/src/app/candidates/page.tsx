'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Button, Empty, message, Select, Skeleton, Tag } from 'antd';
import { CheckCircleOutlined } from '@ant-design/icons';
import AppShell from '@/components/AppShell';
import ApplicationsPanel, { AttendancePanel } from '@/components/employer/ApplicationsPanel';
import SuggestedCandidates, { type Candidate } from '@/components/employer/SuggestedCandidates';
import type { EmployerApplication } from '@/components/employer/types';
import { useApplicationActions } from '@/components/employer/useApplicationActions';
import { formatVnDate, parseApiDate } from '@/components/employer/vnTime';
import { useNow } from '@/components/student/ApplicationActions';
import { api } from '@/lib/api';
import { lastAnswer } from '@/lib/answer-cache';
import { closedReason, type HiringShift } from '@/lib/bulk-hiring';

const candidatesUrl = (shiftId: string) => '/api/candidates?shift_id=' + encodeURIComponent(shiftId);
/** The shift a link asked for, else the first one still hiring, else the first. */
function pickShift(items: HiringShift[]) {
  const requested = new URLSearchParams(window.location.search).get('shift_id');
  return (
    items.find((item) => item.id === requested)?.id ||
    items.find((item) => item.status === 'OPEN')?.id ||
    items[0]?.id ||
    ''
  );
}
const applicationsUrl = (shiftId: string) => '/api/shifts/' + encodeURIComponent(shiftId) + '/applications';
export default function Candidates() {
  const router = useRouter();
  const [shifts, setShifts] = useState<HiringShift[] | null>(() => lastAnswer<HiringShift[]>('/api/shifts'));
  // Coming back to this tab: start from the last answers so the list shows at once.
  const [selected, setSelected] = useState(() => {
    const cached = lastAnswer<HiringShift[]>('/api/shifts');
    return cached ? pickShift(cached) : '';
  });
  const [rows, setRows] = useState<Candidate[] | null>(() =>
    selected ? lastAnswer<Candidate[]>(candidatesUrl(selected)) : null,
  );
  const [candidateId, setCandidateId] = useState(() => rows?.[0]?.id || '');
  const [applications, setApplications] = useState<EmployerApplication[] | null>(() =>
    selected ? lastAnswer<EmployerApplication[]>(applicationsUrl(selected)) : null,
  );
  const [filter, setFilter] = useState<'all' | 'high'>('all');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [messageApi, contextHolder] = message.useMessage();
  const now = useNow();
  const currentShift = useRef('');
  const lastLoad = useRef(0);
  /** Only the newest request for the shift on screen may fill the list. */
  const loadApplications = useCallback(async (shiftId: string) => {
    if (currentShift.current !== shiftId) return;
    const ticket = ++lastLoad.current;
    try {
      const items = await api<EmployerApplication[]>(applicationsUrl(shiftId));
      if (ticket === lastLoad.current) setApplications(items);
    } catch (cause) {
      if (ticket === lastLoad.current) throw cause;
    }
  }, []);
  /** After an action. The shift list is reloaded too, as the shift may have become full. */
  const reload = async () => {
    const shiftList = api<HiringShift[]>('/api/shifts').then(setShifts, () => undefined);
    await Promise.all([loadApplications(selected), shiftList]);
  };
  const actions = useApplicationActions(selected, reload, messageApi);
  useEffect(() => {
    api<HiringShift[]>('/api/shifts')
      .then((items) => {
        setShifts(items);
        setSelected(pickShift(items));
      })
      .catch((cause) => setError(cause.message));
  }, [attempt]);
  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    currentShift.current = selected;
    api<Candidate[]>(candidatesUrl(selected))
      .then((items) => {
        if (!cancelled) {
          setRows(items);
          setCandidateId(items[0]?.id || '');
          setError('');
        }
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(cause.message);
          setRows([]);
        }
      });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only sets state once the response arrives
    loadApplications(selected).catch((cause) => {
      if (!cancelled) {
        setError(cause.message);
        setApplications([]);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [selected, attempt, loadApplications]);
  const retry = () => {
    setError('');
    setShifts(null);
    setRows(null);
    setApplications(null);
    setAttempt((value) => value + 1);
  };
  const visible = useMemo(
    () => (rows || []).filter((row) => filter === 'all' || row.match_score >= 90),
    [rows, filter],
  );
  const shift = shifts?.find((item) => item.id === selected);
  const closed = shift ? closedReason(shift.status, parseApiDate(shift.start_time).getTime(), now) : null;
  const active = visible.find((row) => row.id === candidateId) || visible[0];
  const chooseShift = (id: string) => {
    setSelected(id);
    setRows(null);
    setApplications(null);
    setFilter('all');
    router.replace('/candidates?shift_id=' + encodeURIComponent(id));
  };
  return (
    <AppShell>
      {contextHolder}
      <div className="role-page employer-page">
        <div className="role-heading">
          <div>
            <span className="eyebrow">GỢI Ý CỦA EDUSHIFT</span>
            <h1>Ứng viên phù hợp</h1>
            <p>EduShift tìm sinh viên có lịch rảnh và kỹ năng phù hợp với ca của bạn.</p>
          </div>
        </div>
        {error && (
          <Alert
            type="error"
            title={error}
            style={{ marginBottom: 20 }}
            action={
              <Button size="small" onClick={retry}>
                Thử lại
              </Button>
            }
          />
        )}
        {!shifts ? (
          error ? null : (
            <Skeleton active />
          )
        ) : !shifts.length ? (
          <Empty description="Đăng ca làm việc để xem ứng viên phù hợp" />
        ) : (
          <>
            <div className="panel candidate-context">
              <div>
                <label>
                  ĐANG CHỌN CA TUYỂN DỤNG
                  <Select
                    aria-label="Chọn ca làm việc"
                    value={selected || undefined}
                    onChange={chooseShift}
                    options={shifts.map((shift) => ({
                      value: shift.id,
                      label: shift.title + ' · ' + formatVnDate(shift.start_time),
                    }))}
                  />
                </label>
              </div>
              <div className="candidate-context-stats">
                <div>
                  <strong>{rows?.length ?? '…'}</strong>
                  <small>Ứng viên rảnh</small>
                </div>
                <div>
                  <strong>{rows?.filter((row) => row.match_score >= 90).length ?? '…'}</strong>
                  <small>Phù hợp từ 90%</small>
                </div>
              </div>
            </div>
            {shift && (
              <ApplicationsPanel
                key={selected}
                applications={applications}
                actions={actions}
                shift={shift}
                closed={closed}
              />
            )}
            <AttendancePanel applications={applications} actions={actions} />
            {!rows ? (
              <Skeleton active />
            ) : (
              <>
                <div className="candidate-filter">
                  <button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>
                    Tất cả ứng viên <b>{rows.length}</b>
                  </button>
                  <button className={filter === 'high' ? 'active' : ''} onClick={() => setFilter('high')}>
                    Phù hợp từ 90% <b>{rows.filter((row) => row.match_score >= 90).length}</b>
                  </button>
                </div>
                <div className="candidate-layout">
                  <SuggestedCandidates
                    key={selected}
                    candidates={visible}
                    activeId={active?.id}
                    applications={applications}
                    actions={actions}
                    closed={closed}
                    emptyText={
                      filter === 'high'
                        ? 'Không có ứng viên đạt 90% trở lên'
                        : 'Chưa có ứng viên phù hợp với ca này'
                    }
                  />
                  {active && (
                    <aside className="panel candidate-detail">
                      <h2>Hồ sơ ứng viên</h2>
                      <a
                        className="profile-inline-link"
                        href={'/profiles/student/' + encodeURIComponent(active.id)}
                      >
                        Xem hồ sơ đầy đủ và lịch sử đánh giá
                      </a>
                      <p>{active.name}</p>
                      <p>
                        ★{' '}
                        {active.rating == null ? 'Chưa có đánh giá' : Number(active.rating).toFixed(1) + '/5'}
                      </p>
                      <div className="detail-score">{active.match_score}% phù hợp</div>
                      <p>
                        {active.university || 'Chưa cập nhật trường'}
                        {active.major ? ' · ' + active.major : ''}
                      </p>
                      <h3>Lý do phù hợp</h3>
                      <div className="match-reasons">
                        {active.match_reasons.map((reason) => (
                          <span key={reason}>
                            <CheckCircleOutlined /> {reason}
                          </span>
                        ))}
                      </div>
                      <h3>Kỹ năng</h3>
                      <div className="job-tags">
                        {active.skills.length ? (
                          active.skills.map((skill) => <Tag key={skill}>{skill}</Tag>)
                        ) : (
                          <p>Chưa cập nhật kỹ năng</p>
                        )}
                      </div>
                      {!closed &&
                        applications &&
                        !applications.some((item) => item.student_id === active.id) && (
                          <Button
                            type="primary"
                            loading={actions.busyId === active.id}
                            disabled={Boolean(actions.busyId)}
                            onClick={() => void actions.invite(active.id)}
                          >
                            Mời nhận ca
                          </Button>
                        )}
                    </aside>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
