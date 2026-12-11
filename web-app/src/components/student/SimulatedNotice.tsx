import { Alert } from 'antd';

/** Tells a student that a demo employer and its shifts are not real. */
export default function SimulatedNotice() {
  return (
    <Alert
      type="warning"
      showIcon
      title="Doanh nghiệp mô phỏng"
      description="Doanh nghiệp này do EduShift tạo để demo. Ca làm không có thật và không trả lương."
      style={{ marginBottom: 20 }}
    />
  );
}
