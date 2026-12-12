import Link from 'next/link';
import type { ReactNode } from 'react';
import { BrandLogo } from '@/components/Branding';
import styles from './AuthShell.module.css';

export type AuthVariant = 'login' | 'student' | 'employer' | 'reset';

type Story = {
  kicker: string;
  title: ReactNode;
  points: string[];
  visual: ReactNode;
};

const weekCells = ['study', 'free', 'study', 'empty', 'free', 'study', 'free', 'study', 'free', 'study'];

// The dark panel beside each form says why the visitor is here, in the same
// visual language as the landing page (its .landing-ui-* pictures are global).
const stories: Record<AuthVariant, Story> = {
  login: {
    kicker: 'CHÀO MỪNG TRỞ LẠI',
    title: (
      <>
        Lịch học, ca làm.
        <br />
        <em>Một chỗ.</em>
      </>
    ),
    points: ['Xem ca đã nhận ngay cạnh lịch học', 'Theo dõi đơn ứng tuyển', 'Nhận thông báo khi được chọn'],
    visual: (
      <div className={`${styles.visualCard} landing-ui-calendar`}>
        <div className="landing-ui-cal-row">
          <span>08:00</span>
          <b className="study">Lịch học · Kinh tế vi mô</b>
        </div>
        <div className="landing-ui-cal-row">
          <span>13:00</span>
          <b className="work">Ca đã nhận ✓</b>
        </div>
        <div className="landing-ui-cal-row">
          <span>19:00</span>
          <b className="study">Học nhóm</b>
        </div>
      </div>
    ),
  },
  student: {
    kicker: 'DÀNH CHO SINH VIÊN',
    title: (
      <>
        Đi làm thêm
        <br />
        <em>vừa khít lịch học.</em>
      </>
    ),
    points: ['Gợi ý ca theo đúng giờ rảnh', 'Ứng tuyển trong vài chạm', 'Ca được nhận tự vào lịch'],
    visual: (
      <div className={styles.visualCard}>
        <div className="landing-ui-days">
          {['T2', 'T3', 'T4', 'T5', 'T6'].map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div className="landing-ui-week-grid">
          {weekCells.map((cell, index) => (
            <span key={index} className={cell}>
              {cell === 'free' ? 'Rảnh' : ''}
            </span>
          ))}
        </div>
      </div>
    ),
  },
  employer: {
    kicker: 'DÀNH CHO DOANH NGHIỆP',
    title: (
      <>
        Ca trống cần người.
        <br />
        <em>Người phù hợp có mặt.</em>
      </>
    ),
    points: [
      '5 lượt đăng ca miễn phí',
      'Ứng viên xếp theo độ phù hợp với giờ ca',
      'Duyệt và chốt người ngay trong ứng dụng',
    ],
    visual: (
      <div className={`${styles.visualCard} ${styles.candidate}`}>
        <span className={styles.avatar}>MA</span>
        <div>
          <strong>Minh Anh</strong>
          <small>Sinh viên năm 2 · rảnh tối T7</small>
          <div className="landing-ui-bar">
            <i style={{ width: '96%' }} />
          </div>
        </div>
        <b>96%</b>
      </div>
    ),
  },
  reset: {
    kicker: 'BẢO MẬT TÀI KHOẢN',
    title: (
      <>
        Quên mật khẩu?
        <br />
        <em>Lấy lại trong một phút.</em>
      </>
    ),
    points: ['Mã xác nhận gửi qua email', 'Mã có hiệu lực trong 10 phút', 'Đặt mật khẩu mới ngay sau đó'],
    visual: (
      <div className={`${styles.visualCard} ${styles.codeCard}`}>
        <small>Mã xác nhận</small>
        <div className={styles.codeDigits}>
          {['4', '8', '2', '•', '•', '•'].map((digit, index) => (
            <span key={index}>{digit}</span>
          ))}
        </div>
      </div>
    ),
  },
};

type Props = {
  variant: AuthVariant;
  children: ReactNode;
};

export default function AuthShell({ variant, children }: Props) {
  const story = stories[variant];
  return (
    <div className={styles.shell}>
      <aside className={styles.aside}>
        <Link href="/" className={styles.brand} aria-label="Về trang chủ EduShift">
          <BrandLogo />
        </Link>
        <div className={styles.story} key={variant}>
          <span className={styles.kicker}>{story.kicker}</span>
          <p className={styles.title}>{story.title}</p>
          <ul className={styles.points}>
            {story.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
          <div className={`${styles.visual} is-visible`} aria-hidden="true">
            {story.visual}
          </div>
        </div>
        <small className={styles.copy}>© 2026 EduShift · Kết nối việc làm theo lịch học.</small>
      </aside>
      <main className={styles.main}>
        <div className={styles.mainTop}>
          <Link href="/" className={styles.home}>
            <span aria-hidden="true">←</span> Trang chủ
          </Link>
        </div>
        <div className={styles.mainBody}>{children}</div>
      </main>
    </div>
  );
}
