import type { Metadata } from 'next';
import Link from 'next/link';
import LegalPage, { SupportMail } from '@/components/LegalPage';
import { LEGAL_EFFECTIVE_DATE } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Chính sách quyền riêng tư',
  description:
    'Cách EduShift thu thập, sử dụng, bảo vệ dữ liệu cá nhân và quyền của bạn theo Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15.',
};

export default function Privacy() {
  return (
    <LegalPage title="Chính sách quyền riêng tư">
      <p>
        Chính sách này giải thích EduShift xử lý dữ liệu cá nhân của bạn như thế nào, phù hợp với Luật Bảo vệ
        dữ liệu cá nhân số 91/2025/QH15 và Nghị định 356/2025/NĐ-CP cùng các quy định pháp luật liên quan của
        Việt Nam. Bằng việc tạo tài khoản và đánh dấu đồng ý khi đăng ký, bạn xác nhận đã đọc và đồng ý với
        chính sách này và <Link href="/terms">Điều khoản sử dụng</Link>.
      </p>

      <h2>1. Bên kiểm soát và xử lý dữ liệu</h2>
      <p>
        Đơn vị vận hành EduShift (website edushift.site, API api.edushift.site, ứng dụng di động) là bên kiểm
        soát và đồng thời là bên xử lý dữ liệu cá nhân của người dùng. Liên hệ về dữ liệu cá nhân:{' '}
        <SupportMail />.
      </p>

      <h2>2. Dữ liệu chúng tôi thu thập</h2>
      <table>
        <thead>
          <tr>
            <th>Nhóm dữ liệu</th>
            <th>Chi tiết</th>
            <th>Nguồn</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Tài khoản</td>
            <td>Email, tên đăng nhập (MSSV), vai trò, mật khẩu (chỉ lưu dạng băm một chiều), ngày tạo</td>
            <td>Bạn cung cấp</td>
          </tr>
          <tr>
            <td>Hồ sơ sinh viên</td>
            <td>
              Họ tên, số điện thoại, trường, ngành, kỹ năng, điểm đánh giá trung bình, vị trí (toạ độ) nếu bạn
              chọn
            </td>
            <td>Bạn cung cấp</td>
          </tr>
          <tr>
            <td>Hồ sơ doanh nghiệp</td>
            <td>Tên doanh nghiệp, mã số thuế, địa chỉ, số điện thoại, trạng thái xác minh, điểm đánh giá</td>
            <td>Bạn cung cấp / quản trị viên</td>
          </tr>
          <tr>
            <td>Ảnh đại diện</td>
            <td>Ảnh được chuẩn hoá về 256×256, loại bỏ siêu dữ liệu EXIF/GPS, lưu thành tệp</td>
            <td>Bạn tải lên</td>
          </tr>
          <tr>
            <td>Lịch học và ca làm</td>
            <td>
              Lịch học/rảnh bạn nhập, nhập từ tệp hoặc đồng bộ từ cổng trường; ca đã nhận (tự thêm vào lịch)
            </td>
            <td>Bạn cung cấp</td>
          </tr>
          <tr>
            <td>Ca làm và ứng tuyển</td>
            <td>
              Ca doanh nghiệp đăng (thời gian, địa điểm, mức lương); đơn ứng tuyển, lời mời, điểm phù hợp,
              chấm công vào/ra, lý do huỷ
            </td>
            <td>Bạn / hệ thống</td>
          </tr>
          <tr>
            <td>Đánh giá</td>
            <td>Điểm sao và nhận xét giữa sinh viên và doanh nghiệp sau ca</td>
            <td>Bạn cung cấp</td>
          </tr>
          <tr>
            <td>Theo dõi</td>
            <td>Danh sách doanh nghiệp bạn theo dõi</td>
            <td>Bạn cung cấp</td>
          </tr>
          <tr>
            <td>Thông báo</td>
            <td>
              Nội dung thông báo trong ứng dụng/email/đẩy và trạng thái đã đọc; mã thiết bị nhận thông báo đẩy
              (push token) và nền tảng
            </td>
            <td>Hệ thống / thiết bị của bạn</td>
          </tr>
          <tr>
            <td>Trợ lý chat</td>
            <td>
              Tin nhắn bạn gửi tới trợ lý và phản hồi; nội dung được gửi tới dịch vụ AI (Google Gemini) để tạo
              câu trả lời
            </td>
            <td>Bạn cung cấp</td>
          </tr>
          <tr>
            <td>Thanh toán (doanh nghiệp)</td>
            <td>
              Gói đăng ca, số tiền, trạng thái và thời điểm giao dịch. Chúng tôi không lưu số thẻ hay thông
              tin tài khoản ngân hàng
            </td>
            <td>Bạn / hệ thống</td>
          </tr>
          <tr>
            <td>Kỹ thuật và bảo mật</td>
            <td>
              Địa chỉ IP và nhật ký đăng nhập/đăng ký/OTP (tối đa 24 giờ), phiên đăng nhập (thời hạn, trình
              duyệt hoặc thiết bị), mã OTP dạng băm
            </td>
            <td>Hệ thống</td>
          </tr>
        </tbody>
      </table>
      <p>
        Chúng tôi không thu thập dữ liệu về sức khoẻ, tôn giáo, sinh trắc học và không thu thập dữ liệu của
        trẻ em dưới 16 tuổi. Vị trí chỉ được lưu khi bạn chủ động cung cấp và bạn có thể xoá bất cứ lúc nào.
      </p>
      <p>
        <strong>Đồng bộ lịch từ cổng trường (không bắt buộc):</strong> khi bạn đồng ý dùng tính năng này, tài
        khoản và mật khẩu cổng trường của bạn được chuyển tới dịch vụ bên thứ ba lichhocsv.com để lấy lịch
        học. EduShift không lưu mật khẩu đó, nhưng không kiểm soát cách lichhocsv.com xử lý nó. Bạn luôn có
        thể tự nhập lịch thay cho cách này.
      </p>

      <h2>3. Mục đích sử dụng</h2>
      <ul>
        <li>Tạo và xác minh tài khoản, đăng nhập, đặt lại mật khẩu (OTP qua email).</li>
        <li>Vận hành dịch vụ: gợi ý ca phù hợp với lịch, ứng tuyển, chấm công, đánh giá, thông báo.</li>
        <li>Cung cấp trợ lý chat và xử lý gói đăng ca, thanh toán của doanh nghiệp.</li>
        <li>Bảo mật, chống gian lận, giới hạn đăng nhập sai, điều tra sự cố.</li>
        <li>Hỗ trợ người dùng và thực hiện nghĩa vụ pháp lý.</li>
      </ul>
      <p>Chúng tôi không bán dữ liệu cá nhân và không dùng dữ liệu để quảng cáo của bên thứ ba.</p>

      <h2>4. Cơ sở pháp lý và sự đồng ý</h2>
      <p>
        Chúng tôi xử lý dữ liệu dựa trên (a) sự đồng ý của bạn khi đăng ký và khi bạn chủ động cung cấp thông
        tin; (b) cần thiết để thực hiện dịch vụ bạn yêu cầu; (c) nghĩa vụ theo pháp luật. Bạn có thể rút lại
        sự đồng ý bất cứ lúc nào bằng cách xoá tài khoản (mục 8); việc rút lại không ảnh hưởng đến tính hợp
        pháp của việc xử lý trước đó. Nếu rút lại, chúng tôi sẽ không thể tiếp tục cung cấp dịch vụ cho tài
        khoản đó.
      </p>

      <h2>5. Chia sẻ dữ liệu</h2>
      <ul>
        <li>
          <strong>Doanh nghiệp:</strong> khi bạn ứng tuyển hoặc nhận lời mời, doanh nghiệp đăng ca được xem họ
          tên, ảnh đại diện, trường, điểm phù hợp, điểm đánh giá và trạng thái ca của bạn. Doanh nghiệp không
          xem lịch học chi tiết, email hay số điện thoại của bạn trừ khi bạn tự cung cấp, nhưng được biết bạn
          đã khai báo lịch quanh ngày làm hay chưa. Trang ca công khai không hiển thị thông tin cá nhân của
          ứng viên.
        </li>
        <li>
          <strong>Sinh viên:</strong> tên, địa chỉ, số điện thoại doanh nghiệp đã xác minh và điểm đánh giá
          được hiển thị cho sinh viên. Mã số thuế chỉ quản trị viên xem, để xác minh doanh nghiệp.
        </li>
        <li>
          <strong>Nhà cung cấp hạ tầng:</strong> máy chủ lưu trữ, dịch vụ gửi email OTP/thông báo, dịch vụ
          thông báo đẩy (Expo/Apple/Google), dịch vụ AI Gemini cho trợ lý chat, bản đồ OpenStreetMap (tìm kiếm
          địa chỉ). Họ chỉ xử lý theo chỉ dẫn của chúng tôi hoặc theo chính sách riêng của họ, và một số bên
          có thể đặt máy chủ ngoài Việt Nam.
        </li>
        <li>
          <strong>Cơ quan nhà nước:</strong> khi có yêu cầu hợp lệ theo quy định pháp luật.
        </li>
      </ul>

      <h2>6. Thời gian lưu trữ</h2>
      <table>
        <thead>
          <tr>
            <th>Dữ liệu</th>
            <th>Thời gian lưu</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Tài khoản, hồ sơ, lịch, thông báo, chat, ảnh đại diện</td>
            <td>Đến khi bạn xoá tài khoản (xoá hoặc ẩn danh ngay khi xoá)</td>
          </tr>
          <tr>
            <td>Mã OTP</td>
            <td>10 phút hoặc đến khi dùng</td>
          </tr>
          <tr>
            <td>Nhật ký đăng nhập, IP</td>
            <td>Tối đa 24 giờ</td>
          </tr>
          <tr>
            <td>Phiên đăng nhập (refresh token)</td>
            <td>Theo thời hạn phiên; thu hồi ngay khi đăng xuất hoặc xoá tài khoản</td>
          </tr>
          <tr>
            <td>Ca làm, đơn ứng tuyển, đánh giá đã phát sinh</td>
            <td>
              Giữ ở dạng ẩn danh (hiển thị &quot;Tài khoản đã xoá&quot;) vì đây cũng là hồ sơ của bên còn lại
            </td>
          </tr>
          <tr>
            <td>Gói và giao dịch của doanh nghiệp, nhật ký quản trị</td>
            <td>Giữ ở dạng ẩn danh phục vụ đối soát, kế toán và bảo mật theo quy định pháp luật</td>
          </tr>
        </tbody>
      </table>

      <h2>7. Cookie</h2>
      <p>
        EduShift chỉ dùng một cookie thiết yếu là <code>edushift_refresh</code> (HttpOnly) để duy trì phiên
        đăng nhập và cấp lại phiên khi tải lại trang. Cookie này bắt buộc để đăng nhập hoạt động và bị xoá khi
        bạn đăng xuất. Chúng tôi <strong>không</strong> dùng cookie quảng cáo, phân tích hay theo dõi và không
        cài công cụ theo dõi của bên thứ ba, nên không cần biểu ngữ chọn cookie. Trình duyệt có thể lưu một số
        thông tin giao diện/phiên (localStorage) trên thiết bị của bạn để ứng dụng hoạt động.
      </p>

      <h2>8. Quyền của bạn và cách thực hiện</h2>
      <p>Theo Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 và Nghị định 356/2025/NĐ-CP, bạn có quyền:</p>
      <ul>
        <li>
          <strong>Được biết và truy cập:</strong> xem dữ liệu của mình trong ứng dụng; tải toàn bộ dữ liệu tại{' '}
          <strong>Hồ sơ cá nhân → Tải dữ liệu của tôi</strong> (tệp JSON, tối đa 3 lần mỗi giờ).
        </li>
        <li>
          <strong>Chỉnh sửa:</strong> cập nhật thông tin tại Hồ sơ cá nhân.
        </li>
        <li>
          <strong>Xoá dữ liệu và rút lại sự đồng ý:</strong> tại{' '}
          <strong>Hồ sơ cá nhân → Xoá tài khoản</strong> (cần nhập mật khẩu). Chúng tôi xoá email, tên đăng
          nhập, ảnh, lịch, thông báo, chat, mã thiết bị và thu hồi mọi phiên; tên hiển thị được thay bằng
          &quot;Tài khoản đã xoá&quot; trong các bản ghi giữ lại như mục 6. Hành động này không thể hoàn tác
          và bạn không thể đăng nhập lại; bạn có thể đăng ký tài khoản mới.
        </li>
        <li>
          <strong>Hạn chế, phản đối xử lý, khiếu nại:</strong> gửi yêu cầu tới <SupportMail />. Chúng tôi phản
          hồi trong 2 ngày làm việc và hoàn tất trong 10 ngày với yêu cầu xem, chỉnh sửa; 15 ngày với yêu cầu
          rút đồng ý, hạn chế, phản đối; 20 ngày với yêu cầu xoá. Thời hạn có thể được gia hạn theo quy định,
          khi đó chúng tôi sẽ báo cho bạn.
        </li>
      </ul>
      <p>
        Nếu không giải quyết được, bạn có thể khiếu nại tới cơ quan nhà nước có thẩm quyền về bảo vệ dữ liệu
        cá nhân.
      </p>

      <h2>9. Bảo mật</h2>
      <p>
        Chúng tôi áp dụng mã hoá kết nối HTTPS, băm mật khẩu một chiều, phiên đăng nhập ngắn hạn kèm refresh
        token xoay vòng và thu hồi được, giới hạn số lần đăng nhập sai, phân quyền theo vai trò, mã OTP dạng
        băm, kiểm tra và chuẩn hoá ảnh tải lên. Không hệ thống nào an toàn tuyệt đối; nếu xảy ra vi phạm dữ
        liệu cá nhân, chúng tôi sẽ thông báo cho cơ quan có thẩm quyền và người dùng bị ảnh hưởng theo quy
        định. Hãy dùng mật khẩu mạnh và không chia sẻ mã OTP.
      </p>

      <h2>10. Thanh toán thử nghiệm</h2>
      <p>
        Hiện tại thanh toán chạy trên cổng thanh toán thử nghiệm; không có tiền thật bị trừ và chúng tôi không
        thu thập số thẻ hay thông tin ngân hàng. Khi chuyển sang thanh toán thật, chính sách này sẽ được cập
        nhật nêu rõ đơn vị cung cấp cổng thanh toán và dữ liệu giao dịch được xử lý.
      </p>

      <h2>11. Thay đổi chính sách</h2>
      <p>
        Chúng tôi có thể cập nhật chính sách này và sẽ thông báo thay đổi quan trọng trên website hoặc qua
        email. Ngày có hiệu lực ghi ở đầu trang; phiên bản hiện hành có hiệu lực từ ngày{' '}
        {LEGAL_EFFECTIVE_DATE}.
      </p>

      <h2>12. Liên hệ</h2>
      <p>
        Mọi câu hỏi về dữ liệu cá nhân: <SupportMail /> hoặc <Link href="/support">trang hỗ trợ</Link>.
      </p>
    </LegalPage>
  );
}
