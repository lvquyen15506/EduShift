'use client';

import { useState } from 'react';
import { Button, Empty, Select, Skeleton, Tag } from 'antd';
import { applicationStatus } from '@/lib/applications';
import ReasonModal from './ReasonModal';
import type { EmployerApplication } from './types';
import type { ApplicationActions } from './useApplicationActions';

type Props = {
  /** null while loading. */
  applications: EmployerApplication[] | null;
  actions: ApplicationActions;
};

type ReasonTarget = { application: EmployerApplication; kind: 'refuse-leave' | 'cancel' };

const REQUESTER: Record<string, string> = { STUDENT: 'sinh viên', EMPLOYER: 'doanh nghiệp' };

/** Reason lines shown under a leave request or a cancellation. */
function ApplicationNote({ item }: { item: EmployerApplication }) {
  if (item.status === 'LEAVE_REQUESTED') {
    return (
      <small className="application-note">
        Lý do xin nghỉ: {item.cancellation_reason || 'Sinh viên không nêu lý do'}
      </small>
    );
  }
  if (item.status === 'CANCELLED') {
    const who = item.cancellation_requested_by ? REQUESTER[item.cancellation_requested_by] : null;
    return (
      <small className="application-note">
        {who ? `Huỷ bởi ${who}` : 'Đã huỷ'}
        {item.cancellation_reason ? ': ' + item.cancellation_reason : ''}
      </small>
    );
  }
  return null;
}

function canCancel(item: EmployerApplication): boolean {
  return (item.status === 'ACCEPTED' || item.status === 'LEAVE_REQUESTED') && !item.checked_in_at;
}

function RowActions({
  item,
  actions,
  onReason,
}: {
  item: EmployerApplication;
  actions: ApplicationActions;
  onReason: (target: ReasonTarget) => void;
}) {
  const disabled = Boolean(actions.busyId);
  const loading = actions.busyId === item.id;
  return (
    <div className="application-actions">
      {item.status === 'PENDING' && (
        <>
          <Button
            type="primary"
            loading={loading}
            disabled={disabled}
            onClick={() => void actions.accept(item.id)}
          >
            Chấp nhận
          </Button>
          <Button loading={loading} disabled={disabled} onClick={() => void actions.reject(item.id)}>
            Từ chối
          </Button>
        </>
      )}
      {item.status === 'LEAVE_REQUESTED' && (
        <>
          <Button
            type="primary"
            loading={loading}
            disabled={disabled}
            onClick={() => void actions.approveLeave(item.id)}
          >
            Duyệt nghỉ
          </Button>
          <Button disabled={disabled} onClick={() => onReason({ application: item, kind: 'refuse-leave' })}>
            Từ chối
          </Button>
        </>
      )}
      {canCancel(item) && (
        <Button danger disabled={disabled} onClick={() => onReason({ application: item, kind: 'cancel' })}>
          Huỷ ca của sinh viên
        </Button>
      )}
    </div>
  );
}

export default function ApplicationsPanel({ applications, actions }: Props) {
  const [target, setTarget] = useState<ReasonTarget | null>(null);
  const items = applications?.filter((item) => item.status !== 'WITHDRAWN');
  const name = target?.application.name ?? '';

  return (
    <section className="panel applications-panel">
      <div className="panel-heading">
        <div>
          <h2>Đơn và lời mời</h2>
          <p>Chấp nhận để ca làm tự xuất hiện trong lịch của sinh viên.</p>
        </div>
      </div>
      <div className="application-rows">
        {!items ? (
          <Skeleton active paragraph={{ rows: 2 }} />
        ) : items.length ? (
          items.map((item) => {
            const status = applicationStatus(item.status);
            return (
              <div className="application-row" key={item.id}>
                <div>
                  <b>
                    <a
                      className="profile-inline-link"
                      href={'/profiles/student/' + encodeURIComponent(item.student_id)}
                    >
                      {item.name}
                    </a>
                  </b>
                  <small>
                    {item.university || 'Sinh viên EduShift'} · Match {item.match_score}%
                  </small>
                  <ApplicationNote item={item} />
                </div>
                <Tag color={status.color}>{status.label}</Tag>
                <RowActions item={item} actions={actions} onReason={setTarget} />
              </div>
            );
          })
        ) : (
          <Empty description="Chưa có đơn hoặc lời mời cho ca này" />
        )}
      </div>
      <ReasonModal
        open={target?.kind === 'cancel'}
        title="Huỷ ca của sinh viên"
        description={`Sinh viên ${name} sẽ bị gỡ khỏi ca và được báo kèm lý do bên dưới.`}
        okText="Huỷ ca"
        minLength={5}
        danger
        onCancel={() => setTarget(null)}
        onSubmit={async (reason) => {
          if (!target) return;
          await actions.cancel(target.application.id, reason);
          setTarget(null);
        }}
      />
      <ReasonModal
        open={target?.kind === 'refuse-leave'}
        title="Từ chối yêu cầu nghỉ"
        description={`${name} vẫn giữ ca này. Bạn có thể gửi kèm lý do.`}
        okText="Từ chối nghỉ"
        minLength={0}
        onCancel={() => setTarget(null)}
        onSubmit={async (reason) => {
          if (!target) return;
          await actions.refuseLeave(target.application.id, reason);
          setTarget(null);
        }}
      />
    </section>
  );
}

type AttendanceProps = Props;

/** Check-in/out status, completion and rating for accepted and finished applications. */
export function AttendancePanel({ applications, actions }: AttendanceProps) {
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const items = applications?.filter((item) => item.status === 'ACCEPTED' || item.status === 'COMPLETED');
  if (!items?.length) return null;
  const disabled = Boolean(actions.busyId);
  return (
    <section className="panel applications-panel">
      <div className="panel-heading">
        <div>
          <h2>Chấm công và đánh giá</h2>
          <p>Chỉ xác nhận hoàn thành sau khi sinh viên check-out.</p>
        </div>
      </div>
      <div className="application-rows">
        {items.map((item) => (
          <div className="application-row" key={item.id}>
            <div>
              <b>{item.name}</b>
              <small>
                {item.completed_at
                  ? 'Đã xác nhận hoàn thành'
                  : item.checked_out_at
                    ? 'Đã check-out · chờ xác nhận'
                    : item.checked_in_at
                      ? 'Đã check-in'
                      : 'Chưa check-in'}
              </small>
            </div>
            {item.status === 'ACCEPTED' && item.checked_out_at && (
              <Button
                type="primary"
                loading={actions.busyId === item.id}
                disabled={disabled}
                onClick={() => void actions.complete(item.id)}
              >
                Xác nhận hoàn thành
              </Button>
            )}
            {item.status === 'COMPLETED' &&
              (item.reviewed ? (
                <Tag color="green">Đã đánh giá</Tag>
              ) : (
                <>
                  <Select
                    aria-label={'Số sao cho ' + item.name}
                    value={ratings[item.id] || 5}
                    onChange={(value) => setRatings((current) => ({ ...current, [item.id]: value }))}
                    options={[1, 2, 3, 4, 5].map((value) => ({ value, label: value + ' sao' }))}
                    style={{ width: 95 }}
                  />
                  <Button
                    loading={actions.busyId === item.id}
                    disabled={disabled}
                    onClick={() => void actions.review(item.id, ratings[item.id] || 5)}
                  >
                    Đánh giá
                  </Button>
                </>
              ))}
          </div>
        ))}
      </div>
    </section>
  );
}
