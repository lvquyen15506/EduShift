'use client';
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Input, Modal, Rate } from 'antd';
import type { MessageInstance } from 'antd/es/message/interface';
import {
  LEAVE_REASON_MAX,
  LEAVE_REASON_MIN,
  REVIEW_COMMENT_MAX,
  applicationApi,
  canApplyAgain,
  checkInState,
  checkOutState,
  type ApplicationStatus,
  type ApplicationTarget,
} from '@/lib/applications';
import { formatTime } from '@/lib/vn-time';
import ShiftConflictAlert, { SHIFT_CONFLICT_ID } from './ShiftConflictAlert';

/** Current time that re-renders every `intervalMs`, so time-gated buttons unlock without a reload. */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** Statuses where an overlap with an accepted shift still decides what the student can do. */
const CONFLICT_STATUSES: ApplicationStatus[] = ['INVITED', 'PENDING', 'WITHDRAWN'];

type Props = {
  app: ApplicationTarget;
  /** Called after every action (also after a failure) so the parent reloads the state from the server. */
  onChanged: () => void | Promise<void>;
  /** Owned by the page: a card can leave its tab after an action, and the toast must survive that. */
  messageApi: MessageInstance;
};

/** All student actions for one application. Used by the list cards and the shift detail page. */
export default function ApplicationActions({ app, onChanged, messageApi }: Props) {
  const now = useNow();
  const [busy, setBusy] = useState<string | null>(null);
  const busyRef = useRef(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [leaveReason, setLeaveReason] = useState('');
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [acceptError, setAcceptError] = useState('');

  const run = async (key: string, call: () => Promise<unknown>, success: string): Promise<boolean> => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(key);
    setAcceptError('');
    let ok = false;
    try {
      await call();
      messageApi.success(success);
      ok = true;
    } catch (cause) {
      const text = cause instanceof Error ? cause.message : 'Không thể thực hiện thao tác';
      messageApi.error(text);
      // The toast disappears; why an invitation could not be accepted has to stay readable.
      if (key === 'accept') setAcceptError(text);
    }
    try {
      await onChanged();
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
    return ok;
  };
  const disabled = busy !== null;
  const started = new Date(app.start_time).getTime() <= now;
  const conflict = Boolean(app.shift_conflict) && !started && CONFLICT_STATUSES.includes(app.status);
  const hint = (text?: string) => (text ? <p className="action-hint">{text}</p> : null);

  const submitLeave = async () => {
    if (
      await run(
        'leave',
        () => applicationApi.requestLeave(app.id, leaveReason.trim()),
        'Đã gửi yêu cầu xin nghỉ',
      )
    ) {
      setLeaveOpen(false);
      setLeaveReason('');
    }
  };
  const submitReview = async () => {
    if (
      await run(
        'review',
        () => applicationApi.review(app.id, rating, comment.trim()),
        'Cảm ơn bạn đã đánh giá',
      )
    ) {
      setReviewOpen(false);
      setRating(0);
      setComment('');
    }
  };
  const submitWithdraw = async () => {
    await run('withdraw', () => applicationApi.withdraw(app.id), 'Đã rút đơn ứng tuyển');
    setWithdrawOpen(false);
  };

  const renderButtons = () => {
    switch (app.status) {
      case 'INVITED':
        return (
          <>
            <div className="action-row">
              <Button
                type="primary"
                loading={busy === 'accept'}
                disabled={disabled || started || app.shift_conflict}
                aria-describedby={conflict ? SHIFT_CONFLICT_ID : undefined}
                onClick={() => void run('accept', () => applicationApi.respond(app.id, true), 'Đã nhận ca')}
              >
                Nhận ca
              </Button>
              <Button
                loading={busy === 'decline'}
                disabled={disabled}
                onClick={() =>
                  void run('decline', () => applicationApi.respond(app.id, false), 'Đã từ chối lời mời')
                }
              >
                Từ chối
              </Button>
            </div>
            {started && hint('Ca đã bắt đầu, không thể nhận lời mời nữa')}
            {acceptError && !conflict && <Alert type="error" showIcon title={acceptError} />}
          </>
        );
      case 'PENDING':
        return (
          <div className="action-row">
            <Button danger disabled={disabled} onClick={() => setWithdrawOpen(true)}>
              Rút đơn
            </Button>
          </div>
        );
      case 'WITHDRAWN': {
        const state = canApplyAgain(app, now);
        return (
          <>
            <div className="action-row">
              <Button
                type="primary"
                loading={busy === 'apply'}
                disabled={disabled || !state.enabled || app.shift_conflict}
                aria-describedby={conflict ? SHIFT_CONFLICT_ID : undefined}
                onClick={() =>
                  void run('apply', () => applicationApi.apply(app.shift_id), 'Đã gửi lại đơn ứng tuyển')
                }
              >
                Ứng tuyển lại
              </Button>
            </div>
            {hint(state.hint)}
          </>
        );
      }
      case 'ACCEPTED':
        return renderAccepted();
      case 'LEAVE_REQUESTED':
        return hint('Đang chờ doanh nghiệp duyệt yêu cầu xin nghỉ của bạn');
      case 'COMPLETED':
        return app.reviewed ? (
          hint('Bạn đã đánh giá doanh nghiệp cho ca này')
        ) : (
          <div className="action-row">
            <Button type="primary" disabled={disabled} onClick={() => setReviewOpen(true)}>
              Đánh giá doanh nghiệp
            </Button>
          </div>
        );
      default:
        return null;
    }
  };

  const renderAccepted = () => {
    if (app.checked_out_at) {
      return hint(
        `Đã check-out lúc ${formatTime(app.checked_out_at)}. Đang chờ doanh nghiệp xác nhận hoàn thành`,
      );
    }
    if (app.checked_in_at) {
      const state = checkOutState(app, now);
      return (
        <>
          <p className="action-hint">Đã check-in lúc {formatTime(app.checked_in_at)}</p>
          <div className="action-row">
            <Button
              type="primary"
              loading={busy === 'check-out'}
              disabled={disabled || !state.enabled}
              onClick={() => void run('check-out', () => applicationApi.checkOut(app.id), 'Đã check-out')}
            >
              Check-out
            </Button>
          </div>
          {hint(state.hint)}
        </>
      );
    }
    const state = checkInState(app, now);
    return (
      <>
        <div className="action-row">
          <Button
            type="primary"
            loading={busy === 'check-in'}
            disabled={disabled || !state.enabled}
            onClick={() => void run('check-in', () => applicationApi.checkIn(app.id), 'Đã check-in')}
          >
            Check-in
          </Button>
          {!started && (
            <Button disabled={disabled} onClick={() => setLeaveOpen(true)}>
              Xin nghỉ
            </Button>
          )}
        </div>
        {hint(state.hint)}
      </>
    );
  };

  const reasonLength = leaveReason.trim().length;
  return (
    <div className="student-application-actions">
      {conflict && <ShiftConflictAlert />}
      {renderButtons()}
      <Modal
        title="Rút đơn ứng tuyển?"
        open={withdrawOpen}
        okText="Rút đơn"
        cancelText="Giữ đơn"
        okButtonProps={{ danger: true, loading: busy === 'withdraw' }}
        cancelButtonProps={{ disabled }}
        onOk={() => void submitWithdraw()}
        onCancel={() => !disabled && setWithdrawOpen(false)}
      >
        <p>Doanh nghiệp sẽ được báo là bạn không còn muốn làm ca này. Bạn vẫn có thể ứng tuyển lại sau đó.</p>
      </Modal>
      <Modal
        title="Xin nghỉ ca"
        open={leaveOpen}
        okText="Gửi yêu cầu"
        cancelText="Đóng"
        okButtonProps={{ disabled: reasonLength < LEAVE_REASON_MIN, loading: busy === 'leave' }}
        cancelButtonProps={{ disabled }}
        onOk={() => void submitLeave()}
        onCancel={() => !disabled && setLeaveOpen(false)}
      >
        <label htmlFor={`leave-reason-${app.id}`} className="field-label">
          Lý do xin nghỉ (tối thiểu {LEAVE_REASON_MIN} ký tự)
        </label>
        <Input.TextArea
          id={`leave-reason-${app.id}`}
          rows={4}
          maxLength={LEAVE_REASON_MAX}
          showCount
          value={leaveReason}
          onChange={(event) => setLeaveReason(event.target.value)}
        />
      </Modal>
      <Modal
        title="Đánh giá doanh nghiệp"
        open={reviewOpen}
        okText="Gửi đánh giá"
        cancelText="Đóng"
        okButtonProps={{ disabled: rating < 1, loading: busy === 'review' }}
        cancelButtonProps={{ disabled }}
        onOk={() => void submitReview()}
        onCancel={() => !disabled && setReviewOpen(false)}
      >
        <span className="field-label" id={`rating-label-${app.id}`}>
          Số sao
        </span>
        <div>
          <Rate aria-labelledby={`rating-label-${app.id}`} value={rating} onChange={setRating} />
        </div>
        <label htmlFor={`review-comment-${app.id}`} className="field-label">
          Nhận xét (không bắt buộc)
        </label>
        <Input.TextArea
          id={`review-comment-${app.id}`}
          rows={3}
          maxLength={REVIEW_COMMENT_MAX}
          showCount
          value={comment}
          onChange={(event) => setComment(event.target.value)}
        />
      </Modal>
    </div>
  );
}
