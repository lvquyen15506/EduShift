import { CalendarOutlined, DollarOutlined, EnvironmentOutlined, TeamOutlined } from '@ant-design/icons';
import { Tag } from 'antd';

/** What the employer has typed so far, read straight from the form. */
export type ShiftDraft = {
  title: string;
  location: string;
  hourlyRate: string;
  workers: string;
  skills: string;
  when: string;
};

export const EMPTY_DRAFT: ShiftDraft = {
  title: '',
  location: '',
  hourlyRate: '',
  workers: '',
  skills: '',
  when: '',
};

/** The shift as students will see it in their list, updated while the employer types. */
export default function ShiftDraftPreview({ draft }: { draft: ShiftDraft }) {
  const rate = Number(draft.hourlyRate);
  const skills = draft.skills
    .split(',')
    .map((skill) => skill.trim())
    .filter(Boolean);
  return (
    <aside className="panel form-aside shift-draft-preview" aria-label="Xem trước tin tuyển">
      <h2>Sinh viên sẽ thấy</h2>
      <p>Tin tuyển hiện như thế này trong danh sách ca của sinh viên.</p>
      <div className="shift-draft-card">
        <Tag color="green">Đang tuyển</Tag>
        <h3>{draft.title || 'Tên vị trí'}</h3>
        <span>
          <CalendarOutlined /> {draft.when || 'Chọn ngày và giờ làm'}
        </span>
        <span>
          <DollarOutlined /> {rate > 0 ? rate.toLocaleString('vi-VN') + ' ₫/giờ' : 'Mức lương mỗi giờ'}
        </span>
        <span>
          <TeamOutlined /> Cần {Number(draft.workers) > 0 ? draft.workers : '…'} người
        </span>
        <span>
          <EnvironmentOutlined /> {draft.location || 'Địa chỉ làm việc'}
        </span>
        {skills.length > 0 && (
          <div className="job-tags">
            {skills.map((skill) => (
              <Tag key={skill}>{skill}</Tag>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
