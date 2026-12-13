import Image from 'next/image';
import Link from 'next/link';
import { connection } from 'next/server';
import LandingMotion from './landing-motion';
import LandingSlider from './landing-slider';
import PublicShifts from './public-shifts';
import LandingPricing from './landing-pricing';
import ChatWidget from '@/components/ChatWidget';
import { BrandLogo } from '@/components/Branding';
import LandingHeader from './landing-header';
import { SUPPORT_EMAIL } from '@/lib/site';

const steps = [
  {
    n: '01',
    title: 'Đồng bộ lịch học',
    body: 'Đồng bộ thời khóa biểu hoặc tự nhập. EduShift chỉ ra những khoảng rảnh bạn có thể đi làm.',
  },
  {
    n: '02',
    title: 'Chọn ca vừa lịch',
    body: 'Xem ca được gợi ý theo giờ rảnh và hồ sơ. Bạn quyết định ca nào đáng ứng tuyển.',
  },
  {
    n: '03',
    title: 'Nhận ca, lên lịch',
    body: 'Khi doanh nghiệp chấp nhận, ca làm tự vào lịch cá nhân, nằm ngay cạnh lịch học.',
  },
];

// Step 01 picture: a week of classes with the free slots marked.
const weekCells = [
  'study',
  'free',
  'study',
  'empty',
  'study',
  'free',
  'study',
  'free',
  'study',
  'free',
  'empty',
  'free',
  'empty',
  'free',
  'study',
];

// Employer picture: a made-up shortlist, only to show what the screen looks like.
const candidates = [
  { initials: 'MA', name: 'Minh Anh', note: 'Sinh viên năm 2 · rảnh tối T7', score: 96, color: '#e34b92' },
  {
    initials: 'QH',
    name: 'Quốc Huy',
    note: 'Sinh viên năm 3 · từng làm phục vụ',
    score: 88,
    color: '#7b5cff',
  },
  { initials: 'TL', name: 'Thảo Linh', note: 'Sinh viên năm 1 · rảnh từ 18:30', score: 74, color: '#f59e3b' },
];

// The band under the hero scrolls sideways; each group holds the words twice so
// one group is wider than any screen and the loop never shows a gap.
const bandWords = ['HỌC HẾT MÌNH', 'LÀM ĐÚNG LÚC', 'CHỦ ĐỘNG MỖI NGÀY', 'ĐÚNG NGƯỜI, ĐÚNG CA'];

export default async function Home() {
  await connection();
  return (
    <main className="landing" id="top">
      <LandingMotion />
      <LandingHeader />

      <section className="landing-hero">
        <div className="landing-hero-glow" aria-hidden="true" />
        <div className="landing-hero-inner">
          <div className="landing-hero-copy">
            <span className="landing-kicker">
              <i /> LỊCH HỌC CỦA BẠN, NHỊP LÀM VIỆC CỦA BẠN
            </span>
            <h1>
              Đi làm thêm
              <br />
              <em>vừa khít</em> lịch học<span className="landing-period">.</span>
            </h1>
            <p>
              EduShift giúp bạn tìm ca phù hợp với thời khóa biểu, ứng tuyển dễ dàng và theo dõi lịch học,
              lịch làm trên cùng một nơi.
            </p>
            <div className="landing-actions">
              <Link href="/register" className="landing-button">
                Tìm ca dành cho bạn <span aria-hidden="true">↗︎</span>
              </Link>
              <a href="#cach-hoat-dong">
                Xem cách hoạt động <span aria-hidden="true">↓</span>
              </a>
            </div>
            <div className="landing-hero-note">
              <span aria-hidden="true">✳︎</span> Tự chọn ca bạn muốn nhận. Chủ động với mỗi ngày.
            </div>
          </div>
          <div className="landing-hero-visual">
            <div className="landing-photo-wrap">
              <Image
                src="/landing/students.jpg"
                alt="Nhóm sinh viên cùng học và trao đổi"
                fill
                priority
                sizes="(max-width: 900px) 100vw, 48vw"
              />
            </div>
            <div className="landing-photo-shape" aria-hidden="true">
              ✳︎
            </div>
            <div className="landing-schedule-card">
              <div className="landing-schedule-top">
                <span>✦ &nbsp; Lịch của tôi</span>
                <small>Tuần này ⌄</small>
              </div>
              <div className="landing-schedule-days">
                <span>THỨ 2</span>
                <span>THỨ 3</span>
                <span>THỨ 4</span>
              </div>
              <div className="landing-schedule-grid">
                <span className="study">
                  Lịch học<small>08:00 – 11:00</small>
                </span>
                <span className="empty" />
                <span className="study">
                  Lịch học<small>09:00 – 11:30</small>
                </span>
                <span className="empty" />
                <span className="work">
                  Ca đã nhận ✓<small>13:00 – 17:00</small>
                </span>
                <span className="free">
                  Giờ rảnh ✦<small>Có thể nhận ca</small>
                </span>
              </div>
            </div>
            <div className="landing-match-card">
              <span className="landing-match-icon">✦</span>
              <div>
                <small>CA PHÙ HỢP VỚI LỊCH RẢNH</small>
                <strong>Nhân viên phục vụ</strong>
                <span>Thứ ba · 13:00 – 17:00</span>
              </div>
              <b>↗︎</b>
            </div>
          </div>
        </div>
        <div className="landing-hero-band">
          <div className="landing-band-track">
            {[0, 1].map((copy) => (
              <div className="landing-band-group" key={copy} aria-hidden={copy === 1 ? true : undefined}>
                {[...bandWords, ...bandWords].map((word, index) => (
                  <span key={index}>
                    {word}
                    <b aria-hidden="true">✳︎</b>
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>

      <PublicShifts />

      <section className="landing-stories" id="loi-ich">
        <div className="landing-stories-inner">
          <div className="landing-stories-head landing-reveal">
            <span className="landing-label">MỘT NHỊP SỐNG DỄ SẮP XẾP HƠN</span>
            <h2>
              Việc làm hòa vào
              <br />
              <em>cuộc sống sinh viên.</em>
            </h2>
            <p>Trượt để xem EduShift giúp bạn đi từ thời khóa biểu đến lịch làm việc như thế nào.</p>
          </div>
          <LandingSlider />
        </div>
      </section>

      <section className="landing-process" id="cach-hoat-dong">
        <div className="landing-process-inner">
          <div className="landing-process-head landing-reveal">
            <span className="landing-label">CÁCH EDUSHIFT HOẠT ĐỘNG</span>
            <h2>
              Ba bước tới ca làm
              <br />
              <em>vừa khít lịch học.</em>
            </h2>
          </div>
          <div className="landing-steps-line landing-reveal" aria-hidden="true" />
          <div className="landing-steps">
            <article className="landing-step landing-reveal">
              <div className="landing-step-ui landing-ui-week" aria-hidden="true">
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
              <span className="landing-step-number">01</span>
              <h3>{steps[0].title}</h3>
              <p>{steps[0].body}</p>
            </article>
            <article className="landing-step landing-reveal">
              <div className="landing-step-ui landing-ui-match" aria-hidden="true">
                <div className="landing-ui-match-top">
                  <span className="landing-ui-match-icon">☕</span>
                  <div>
                    <strong>Pha chế</strong>
                    <small>Thứ tư · 13:30 – 17:30</small>
                  </div>
                </div>
                <div className="landing-ui-score">
                  <span>Phù hợp</span>
                  <b>92%</b>
                </div>
                <div className="landing-ui-bar">
                  <i style={{ width: '92%' }} />
                </div>
                <div className="landing-ui-chips">
                  <span>✓ Rảnh đúng giờ</span>
                  <span>✓ Đúng kỹ năng</span>
                </div>
              </div>
              <span className="landing-step-number">02</span>
              <h3>{steps[1].title}</h3>
              <p>{steps[1].body}</p>
            </article>
            <article className="landing-step landing-reveal">
              <div className="landing-step-ui landing-ui-calendar" aria-hidden="true">
                <div className="landing-ui-cal-row">
                  <span>08:00</span>
                  <b className="study">Lịch học · Kinh tế vi mô</b>
                </div>
                <div className="landing-ui-cal-row">
                  <span>13:30</span>
                  <b className="work">Ca pha chế ✓</b>
                </div>
                <div className="landing-ui-cal-row">
                  <span>19:00</span>
                  <b className="study">Học nhóm</b>
                </div>
                <div className="landing-ui-toast">✓ Đã thêm vào lịch</div>
              </div>
              <span className="landing-step-number">03</span>
              <h3>{steps[2].title}</h3>
              <p>{steps[2].body}</p>
            </article>
          </div>
        </div>
      </section>

      <section className="landing-employer" id="doanh-nghiep">
        <div className="landing-employer-board landing-reveal" aria-hidden="true">
          <div className="landing-board-head">
            <div>
              <small>ỨNG VIÊN CHO CA</small>
              <strong>Phục vụ · Thứ bảy 18:00 – 22:00</strong>
            </div>
            <span>3 / 12</span>
          </div>
          {candidates.map((candidate, index) => (
            <div
              className={index === 0 ? 'landing-board-row is-picked' : 'landing-board-row'}
              key={candidate.name}
            >
              <span className="landing-board-avatar" style={{ background: candidate.color }}>
                {candidate.initials}
              </span>
              <div className="landing-board-info">
                <strong>{candidate.name}</strong>
                <small>{candidate.note}</small>
                <div className="landing-ui-bar">
                  <i style={{ width: `${candidate.score}%` }} />
                </div>
              </div>
              <b className="landing-board-score">{candidate.score}%</b>
              <span className="landing-board-pick">{index === 0 ? 'Đã chọn ✓' : 'Chọn'}</span>
            </div>
          ))}
        </div>
        <div className="landing-employer-copy landing-reveal">
          <span className="landing-label">DÀNH CHO DOANH NGHIỆP</span>
          <h2>
            Ca trống cần người.
            <br />
            <em>Người phù hợp có mặt.</em>
          </h2>
          <p>
            Đăng ca, xem ứng viên cùng mức độ phù hợp về thời gian và kỹ năng, rồi chọn người cho đội của bạn.
          </p>
          <ul className="landing-employer-points">
            <li>Ứng viên xếp theo độ phù hợp với giờ ca</li>
            <li>Duyệt, nhắn và chốt người ngay trong ứng dụng</li>
            <li>5 lượt đăng ca miễn phí để bắt đầu</li>
          </ul>
          <Link href="/register?role=employer" className="landing-button">
            Bắt đầu tuyển dụng <span aria-hidden="true">↗︎</span>
          </Link>
        </div>
      </section>

      <LandingPricing />

      <section className="landing-final">
        <div className="landing-final-float landing-final-float-a" aria-hidden="true">
          <span className="landing-ui-match-icon">✓</span>
          <div>
            <strong>Ca đã nhận</strong>
            <small>Thứ ba · 13:00 – 17:00</small>
          </div>
        </div>
        <div className="landing-final-float landing-final-float-b" aria-hidden="true">
          <b>92%</b>
          <small>phù hợp với lịch rảnh</small>
        </div>
        <div className="landing-final-float landing-final-float-c" aria-hidden="true">
          ✦ 3 ca hợp lịch tuần này
        </div>
        <div className="landing-final-inner landing-reveal">
          <span className="landing-label">BẮT ĐẦU TỪ HÔM NAY</span>
          <h2>
            Lịch của bạn.
            <br />
            <em>Ca của bạn.</em>
          </h2>
          <p>Tạo tài khoản EduShift và tìm ca làm phù hợp với nhịp học của bạn.</p>
          <Link href="/register" className="landing-button landing-button-light">
            Khám phá ca làm <span aria-hidden="true">↗︎</span>
          </Link>
        </div>
      </section>

      <footer className="landing-footer">
        <div>
          <Link href="/" className="landing-brand">
            <BrandLogo />
          </Link>
          <small>© 2026 EduShift · Kết nối việc làm theo lịch học.</small>
        </div>
        <nav aria-label="Liên kết cuối trang">
          <div>
            <strong>Sinh viên</strong>
            <Link href="/register">Tạo tài khoản</Link>
            <Link href="/login">Đăng nhập</Link>
          </div>
          <div>
            <strong>Doanh nghiệp</strong>
            <Link href="/pricing">Bảng giá</Link>
            <Link href="/register?role=employer">Đăng ca</Link>
          </div>
          <div>
            <strong>Hỗ trợ & pháp lý</strong>
            <Link href="/support">Hỗ trợ, liên hệ</Link>
            <Link href="/terms">Điều khoản</Link>
            <Link href="/privacy">Quyền riêng tư</Link>
            <a href={'mailto:' + SUPPORT_EMAIL}>{SUPPORT_EMAIL}</a>
          </div>
        </nav>
        <span className="landing-footer-mark" aria-hidden="true">
          EduShift
        </span>
        <a href="#top" className="landing-footer-top">
          Lên đầu trang ↑
        </a>
      </footer>
      <ChatWidget />
    </main>
  );
}
