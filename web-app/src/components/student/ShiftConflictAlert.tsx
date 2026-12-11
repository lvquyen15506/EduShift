import Link from 'next/link';
import { Alert } from 'antd';

export const SHIFT_CONFLICT_ID = 'shift-conflict';

/** Explains why a shift that overlaps one the student already holds cannot be taken. */
export default function ShiftConflictAlert() {
  return (
    <Alert
      id={SHIFT_CONFLICT_ID}
      className="shift-conflict-alert"
      type="warning"
      showIcon
      title="Ca này trùng giờ với ca bạn đã nhận"
      description={
        <>
          Doanh nghiệp không thể nhận bạn khi bạn còn giữ ca kia. Nếu muốn làm ca này, hãy xin nghỉ ca kia
          trong <Link href="/student/applications">Ca của tôi</Link> và chờ doanh nghiệp duyệt.
        </>
      }
    />
  );
}
