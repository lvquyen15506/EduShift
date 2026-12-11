'use client';

import Link from 'next/link';
import { Checkbox, Empty, Tag } from 'antd';
import { CheckCircleOutlined, UserOutlined } from '@ant-design/icons';
import { applicationStatus, canInviteAgain } from '@/lib/applications';
import { MAX_INVITATIONS } from '@/lib/bulk-hiring';
import BulkActions from './BulkActions';
import type { EmployerApplication } from './types';
import type { ApplicationActions } from './useApplicationActions';
import { useBulkSelection } from './useBulkSelection';

/** One row of GET /api/candidates. */
export type Candidate = {
  id: string;
  name: string;
  university?: string;
  major?: string;
  skills: string[];
  rating?: number | null;
  match_score: number;
  match_reasons: string[];
};

type CardProps = {
  candidate: Candidate;
  active: boolean;
  /** Status of the application or invitation the student already has for this shift. */
  status?: string;
  /** Absent when this student cannot be invited. */
  selection?: { checked: boolean; disabled: boolean; onToggle: () => void };
};

/** The name is the link to the profile; CSS stretches it over the card, below the checkbox. */
function CandidateCard({ candidate, active, status, selection }: CardProps) {
  const state = status ? applicationStatus(status) : null;
  const classes = ['candidate-list-item', active && 'active', selection?.checked && 'selected'];
  return (
    <div className={classes.filter(Boolean).join(' ')}>
      <div className="candidate-main">
        {selection && (
          <Checkbox
            className="bulk-check"
            aria-label={'Chọn ' + candidate.name + ' để mời'}
            checked={selection.checked}
            disabled={selection.disabled}
            onChange={selection.onToggle}
          />
        )}
        <span className="avatar large">
          <UserOutlined />
        </span>
        <div>
          <h2>
            <Link
              className="candidate-open"
              prefetch={false}
              href={'/profiles/student/' + encodeURIComponent(candidate.id)}
            >
              {candidate.name}
            </Link>
          </h2>
          <p>
            ★ {candidate.rating == null ? 'Chưa có đánh giá' : Number(candidate.rating).toFixed(1) + '/5'}
          </p>
          <p>
            {candidate.university || 'Chưa cập nhật trường'}
            {candidate.major ? ' · ' + candidate.major : ''}
          </p>
          {state && (
            <Tag className="candidate-state" color={state.color}>
              {state.label}
            </Tag>
          )}
        </div>
        <strong className="score">
          {candidate.match_score}%<small>Match Score</small>
        </strong>
      </div>
      <div className="match-reasons">
        {candidate.match_reasons.map((reason) => (
          <span key={reason}>
            <CheckCircleOutlined /> {reason}
          </span>
        ))}
      </div>
      {candidate.skills.length > 0 && (
        <div className="job-tags">
          {candidate.skills.map((skill) => (
            <Tag key={skill}>{skill}</Tag>
          ))}
        </div>
      )}
    </div>
  );
}

type Props = {
  /** The candidates on screen, after the filter. */
  candidates: Candidate[];
  activeId?: string;
  /** null while loading: nobody can be selected until we know who already applied. */
  applications: EmployerApplication[] | null;
  actions: ApplicationActions;
  /** Why nobody can be invited any more, or null while the shift is recruiting. */
  closed: string | null;
  emptyText: string;
};

export default function SuggestedCandidates(props: Props) {
  const { candidates, activeId, applications, actions, closed, emptyText } = props;
  const statuses = new Map(
    (applications ?? [])
      .filter((item) => !canInviteAgain(item))
      .map((item) => [item.student_id, item.status]),
  );
  const canInvite = applications !== null && !closed;
  const invitable = canInvite ? candidates.filter((item) => !statuses.has(item.id)) : [];
  const selection = useBulkSelection(
    invitable.map((item) => item.id),
    MAX_INVITATIONS,
  );
  const busy = Boolean(actions.busyId);

  return (
    <div className="candidate-column">
      {closed && candidates.length > 0 && (
        <p className="bulk-hint">{closed} nên không thể mời thêm ứng viên.</p>
      )}
      <BulkActions
        label="Mời các ứng viên đã chọn"
        selectAllLabel="Chọn tất cả ứng viên có thể mời"
        selection={selection}
        operations={[
          {
            verb: 'Mời',
            unit: 'người',
            consequence: () => (
              <p>
                Mỗi sinh viên nhận một thông báo và tự chọn nhận hoặc từ chối ca. Ai nhận trước được xếp chỗ
                trước, đến khi ca đủ người.
              </p>
            ),
            run: actions.inviteMany,
          },
        ]}
        busy={busy}
        nameOf={(id) => candidates.find((item) => item.id === id)?.name ?? 'Sinh viên'}
      />
      <div className="candidate-cards">
        {candidates.length ? (
          candidates.map((candidate) => (
            <CandidateCard
              key={candidate.id}
              candidate={candidate}
              active={candidate.id === activeId}
              status={statuses.get(candidate.id)}
              selection={
                canInvite && !statuses.has(candidate.id)
                  ? {
                      checked: selection.isSelected(candidate.id),
                      disabled: busy || !selection.canToggle(candidate.id),
                      onToggle: () => selection.toggle(candidate.id),
                    }
                  : undefined
              }
            />
          ))
        ) : (
          <Empty description={emptyText} />
        )}
      </div>
    </div>
  );
}
