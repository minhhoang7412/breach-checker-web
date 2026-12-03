# Breach Checker Web

Ứng dụng web kiểm tra rò rỉ Email và an toàn Mật khẩu, xây dựng với **Vue 3 + TypeScript + Element Plus + Vite** và **Cloudflare Pages Functions**.

## Kiến trúc tổng quan

- **Frontend (`src/`)**:
  - `src/App.vue`: Layout chính sử dụng Element Plus (`ElConfigProvider`, `ElContainer`, `ElCard`).
  - `src/components/EmailCheckModal.vue`: Hộp thoại tra cứu email và hiển thị chi tiết vụ rò rỉ + hướng dẫn khắc phục.
  - `src/components/PasswordCheckModal.vue`: Hộp thoại kiểm tra mật khẩu cục bộ qua HIBP k-Anonymity (`src/services/hibpClient.ts`), tự xóa state nhạy cảm khi đóng.
  - `src/services/emailClient.ts`, `src/utils/`: Tách lớp gọi API, validate email, chuẩn hóa lỗi và gợi ý xử lý.
- **Backend Edge (`functions/`)**:
  - `functions/api/check-email.ts`: Endpoint `GET /api/check-email?email=...` kiểm tra song song 4 nguồn (`XposedOrNot`, `LeakCheck`, `Hudson Rock`, `Orelys`).
  - `functions/services/cache.ts`: Cache 24h trên Cloudflare KV (`BREACH_CACHE`) theo khóa băm SHA-256 và không lưu email thô vào KV.
  - `functions/services/breachAggregator.ts`: Khử trùng lặp bằng `Map` và sắp xếp ngày rò rỉ giảm dần (đẩy `'Không rõ'` xuống cuối).
- **Security Headers (`public/_headers`)**: Thiết lập CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`.

## Cấu hình Cloudflare KV

Binding `BREACH_CACHE` được khai báo trong `wrangler.toml`. Khi chạy local với Cloudflare Pages Functions:

```bash
npm run build
npx wrangler pages dev ./dist
```

## Lệnh phát triển & kiểm thử

```bash
npm run dev        # Chạy Vite dev server
npm run typecheck  # Kiểm tra kiểu TypeScript (app, node, functions)
npm run test       # Chạy unit test bằng Vitest
npm run build      # Kiểm tra kiểu và build production ra ./dist
```
