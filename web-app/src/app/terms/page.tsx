import type { Metadata } from 'next';
import Link from 'next/link';
import LegalPage, { SupportMail } from '@/components/LegalPage';

export const metadata: Metadata = {
  title: 'Điều khoản sử dụng',
  description: 'Điều khoản sử dụng nền tảng EduShift dành cho sinh viên và doanh nghiệp.',
};

export default function Terms() {
  return (
    <LegalPage title="Điều khoản sử dụng">
      <p>
        Khi tạo tài khoản hoặc sử dụng EduShift (website edushift.site, API api.edushift.site và ứng dụng di
        động), bạn đồng ý với các điều khoản dưới đây. Việc xử lý dữ liệu cá nhân được mô tả tại{' '}
        <Link href="/privacy">Chính sách quyền riêng tư</Link>, là một phần không tách rời của điều khoản này.
      </p>

      <h2>1. Dịch vụ EduShift</h2>
      <p>
        EduShift là nền tảng kết nối sinh viên với doanh nghiệp đăng các ca làm việc bán thời gian. EduShift
        chỉ là bên cung cấp công cụ kết nối, gợi ý ca phù hợp với lịch học, chấm công và đánh giá. EduShift
        không phải là bên sử dụng lao động và không phải là một bên của hợp đồng lao động hay thỏa thuận làm
        việc giữa sinh viên và doanh nghiệp.
      </p>

      <h2>2. Tài khoản</h2>
      <ul>
        <li>Bạn cần từ đủ 16 tuổi, cung cấp thông tin chính xác và cập nhật khi có thay đổi.</li>
        <li>
          Email phải do bạn sở hữu; chúng tôi xác minh bằng mã OTP. Mỗi người chỉ nên dùng một tài khoản.
        </li>
        <li>
          Bạn tự bảo mật mật khẩu và chịu trách nhiệm về hoạt động trong tài khoản của mình. Hãy báo ngay cho
          chúng tôi nếu nghi ngờ bị chiếm quyền.
        </li>
        <li>
          Tài khoản doanh nghiệp cần được quản trị viên xác minh trước khi đăng ca; thông tin xác minh phải
          đúng sự thật.
        </li>
      </ul>

      <h2>3. Trách nhiệm của sinh viên</h2>
      <ul>
        <li>Tự quyết định ứng tuyển hoặc nhận lời mời; chỉ nhận ca khi có thể đến làm đúng giờ.</li>
        <li>Khai báo lịch học, kỹ năng, vị trí trung thực; lịch này được dùng để gợi ý ca phù hợp.</li>
        <li>
          Thông báo sớm khi cần huỷ hoặc xin nghỉ ca đã nhận để doanh nghiệp kịp sắp xếp; việc huỷ sát giờ
          nhiều lần có thể ảnh hưởng đến đánh giá của bạn.
        </li>
      </ul>

      <h2>4. Trách nhiệm của doanh nghiệp</h2>
      <ul>
        <li>Cung cấp đúng mã số thuế của mình để quản trị viên xác minh trước khi được đăng ca.</li>
        <li>
          Thông tin ca (thời gian, địa điểm, số người, mức lương, yêu cầu) phải chính xác; công việc phải hợp
          pháp, an toàn và không mang tính lừa đảo, thu phí ứng viên hay đa cấp.
        </li>
        <li>
          Tự chịu trách nhiệm về hợp đồng, thanh toán tiền công, bảo hiểm, an toàn lao động và các nghĩa vụ
          pháp luật khác đối với sinh viên.
        </li>
        <li>
          Chỉ dùng thông tin ứng viên cho mục đích tuyển dụng ca làm trên EduShift, không chia sẻ hoặc bán cho
          bên thứ ba.
        </li>
      </ul>

      <h2>5. Hành vi bị cấm</h2>
      <ul>
        <li>Mạo danh, cung cấp thông tin sai lệch, đánh giá giả hoặc thao túng điểm đánh giá.</li>
        <li>Đăng nội dung vi phạm pháp luật, xúc phạm, quấy rối hoặc xâm phạm quyền của người khác.</li>
        <li>
          Truy cập trái phép, dò quét lỗ hổng, thu thập dữ liệu hàng loạt, can thiệp vào hoạt động của hệ
          thống.
        </li>
        <li>Dùng EduShift để tuyển dụng ngoài nền tảng nhằm né các quy định tại đây.</li>
      </ul>

      <h2>6. Gói đăng ca và thanh toán</h2>
      <p>
        Gói Free có 5 lượt đăng ca tổng cộng. Gói trả phí áp dụng giá, hạn mức và thời hạn hiển thị khi đặt
        mua và chỉ có hiệu lực sau khi thanh toán được xác nhận. Ca đã đăng vẫn được quản lý khi gói hết lượt
        hoặc hết hạn.
      </p>
      <p>
        <strong>Lưu ý về thanh toán thử nghiệm:</strong> hiện tại tính năng thanh toán chạy trên cổng thanh
        toán thử nghiệm (sandbox). Không có khoản tiền thật nào bị trừ và các giao dịch hiển thị chỉ mang tính
        mô phỏng. Khi mở thanh toán thật, chúng tôi sẽ thông báo trước và cập nhật điều khoản thương mại (giá,
        hoàn tiền, hoá đơn) tại trang này.
      </p>

      <h2>7. Đánh giá và nội dung do người dùng tạo</h2>
      <p>
        Bạn giữ quyền đối với nội dung của mình (hồ sơ, nhận xét, đánh giá) và cấp cho EduShift quyền hiển thị
        nội dung đó trong phạm vi vận hành dịch vụ. Chúng tôi có thể gỡ nội dung vi phạm điều khoản.
      </p>

      <h2>8. Tạm ngưng và chấm dứt</h2>
      <p>
        Chúng tôi có thể tạm khoá hoặc chấm dứt tài khoản vi phạm điều khoản, có dấu hiệu gian lận hoặc gây
        rủi ro cho người dùng khác. Bạn có thể tự xoá tài khoản bất cứ lúc nào tại{' '}
        <strong>Hồ sơ cá nhân</strong> → Xoá tài khoản; cách xử lý dữ liệu khi xoá được nêu trong Chính sách
        quyền riêng tư.
      </p>

      <h2>9. Giới hạn trách nhiệm</h2>
      <p>
        EduShift nỗ lực duy trì dịch vụ ổn định nhưng không bảo đảm dịch vụ không gián đoạn hay không có lỗi.
        Trong phạm vi pháp luật cho phép, chúng tôi không chịu trách nhiệm về thiệt hại phát sinh từ thoả
        thuận, hành vi hoặc việc thanh toán tiền công giữa sinh viên và doanh nghiệp, cũng như từ sự kiện bất
        khả kháng. Điều này không loại trừ trách nhiệm mà pháp luật không cho phép loại trừ.
      </p>

      <h2>10. Thay đổi điều khoản</h2>
      <p>
        Chúng tôi có thể cập nhật điều khoản khi dịch vụ hoặc quy định pháp luật thay đổi. Thay đổi quan trọng
        sẽ được thông báo trên website hoặc qua email trước khi áp dụng. Việc tiếp tục sử dụng sau ngày có
        hiệu lực nghĩa là bạn chấp nhận nội dung mới.
      </p>

      <h2>11. Luật áp dụng và liên hệ</h2>
      <p>
        Điều khoản này được điều chỉnh bởi pháp luật Việt Nam. Tranh chấp trước hết được giải quyết bằng
        thương lượng; nếu không đạt được, tranh chấp thuộc thẩm quyền của toà án có thẩm quyền tại Việt Nam.
        Mọi câu hỏi, khiếu nại xin gửi tới <SupportMail /> hoặc <Link href="/support">trang hỗ trợ</Link>.
      </p>
    </LegalPage>
  );
}
