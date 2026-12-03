import type { BreachRecord } from '../types/breach';

/**
 * Trả về danh sách hướng dẫn khắc phục phù hợp theo từng nguồn và dịch vụ bị rò rỉ.
 */
export function getRemediationSteps(rec: BreachRecord): string[] {
  if (rec.apiSource.includes('Hudson Rock')) {
    return [
      'Quét virus toàn diện hoặc cài lại hệ điều hành trên thiết bị nghi nhiễm TRƯỚC khi đổi mật khẩu.',
      'Dùng thiết bị sạch khác để đổi toàn bộ mật khẩu lưu trên trình duyệt và thu hồi phiên đăng nhập.',
      'Bật xác thực 2 bước (2FA) bằng ứng dụng Authenticator.',
    ];
  }

  const target = `${rec.breachName} ${rec.domain}`.toLowerCase();
  if (target.includes('facebook') || target.includes('fb')) {
    return [
      'Vào Cài đặt Facebook → Trung tâm tài khoản → Mật khẩu và bảo mật để đổi mật khẩu ngay.',
      'Đăng xuất khỏi toàn bộ thiết bị lạ và bật xác thực 2 yếu tố (2FA).',
    ];
  }

  if (target.includes('google') || target.includes('gmail')) {
    return [
      'Truy cập myaccount.google.com/security để đổi mật khẩu và bật Xác minh 2 bước.',
      'Kiểm tra mục Thiết bị của bạn và đăng xuất các thiết bị không nhận ra.',
    ];
  }

  return [
    `Đổi mật khẩu ngay tại dịch vụ ${rec.breachName} nếu bạn vẫn còn sử dụng.`,
    'Nếu từng dùng chung mật khẩu này cho Gmail, Facebook hoặc Ngân hàng, hãy đổi ngay trên tất cả tài khoản đó.',
    'Bật xác thực 2 bước (2FA) và cảnh giác với email lừa đảo (phishing).',
  ];
}
