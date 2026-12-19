# Triển khai ASIA MAI trên máy chủ EU

**VPS đã có bản 003** · Dùng [quy trình nâng cấp tại chỗ lên 004](preorders.md). Khóa máy in và tình trạng thiết bị là điều kiện cho Ab sofort. Đặt trước ngoài giờ vẫn cần backend, SQLite, lịch nhận hợp lệ, tắt khóa production và tắt tạm dừng. Không mở bán trước nghiệm thu.

Máy Debian 13 mới có thể dùng [bộ cài VPS và hướng dẫn Netcup](netcup.md). Với máy đã có dữ liệu, sao lưu và nâng cấp theo quy trình riêng. Bản này khóa nhận đơn ở production cho đến khi cấu hình máy chủ cho phép. Đăng nhập và bật chuông vẫn giữ nguyên khóa.

## Hạ tầng

Chọn dịch vụ hỗ trợ Node.js 24, HTTPS, một tiến trình chạy liên tục và ổ đĩa ghi bền vững. Đặt ứng dụng lẫn dữ liệu tại EU nếu phù hợp với phương án bảo vệ dữ liệu đã duyệt. Mô hình hiện tại là **một máy chủ, một tiến trình Node, một SQLite trên ổ cục bộ**. SQLite dùng WAL và khóa giao dịch khi xác nhận đơn. Không đặt database trên NFS, trong thư mục Git, trong image chỉ đọc hoặc ổ tạm bị xóa khi redeploy. GitHub Pages chỉ phục vụ tệp tĩnh nên không chạy được API này.

## Vận hành liên tục 24/7

- Dùng VPS luôn bật hoặc gói PaaS có ít nhất một instance chạy thường trực cả khi không có người truy cập. Tắt auto-sleep, scale-to-zero và các lịch tắt máy. Duy trì đúng một tiến trình ứng dụng trên volume bền vững. Không dùng link Cloud preview làm hosting chính thức. Máy chủ luôn chạy và trạng thái có thể đặt hàng là hai điều kiện độc lập.
- Đặt `NODE_ENV=production` trong tệp cấu hình triển khai. Mẫu systemd tự chạy sau boot và khởi động lại nếu tiến trình thoát bất ngờ. Kiểm tra `systemctl is-enabled asia-mai` và `systemctl is-active asia-mai` sau khi khởi động lại VPS. Proxy cần cho phép luồng `/api/admin/events` kiểu event-stream, không cache, không nén hay gom đệm luồng. Cấu hình hết hạn đọc trên 30 giây. Cho phép POST JSON và cookie Secure cùng origin.
- Dùng giám sát độc lập cho HTTPS `/api/health`, dung lượng ổ, chứng chỉ TLS, thời gian máy chủ và sao lưu. Kiểm tra thêm `/api/availability` trong giờ nhận đơn dự kiến. Kết quả `accepting` chỉ cho biết tình trạng vận hành. Giờ hoạt động và từng điều kiện đơn hàng vẫn được kiểm riêng. Tránh ghi tên, địa chỉ khách hay khóa máy in vào dịch vụ giám sát.
- Heartbeat Admin xác thực phiên, âm thanh và phản hồi hai chiều. Print Service báo thiết bị được chọn, trạng thái và khổ giấy. Máy chủ kiểm tra khi tải trang và bên trong giao dịch SQLite lúc khách gửi đơn. HTTP 423 kèm số quán khi tạm ngừng. Gửi lại đúng yêu cầu đã lưu sẽ nhận lại kết quả cũ. Sau mỗi lần khởi động máy chủ, cần tín hiệu mới từ cả hai đầu.
- Nếu cả VPS ngừng hoạt động, cấu hình trang báo sự cố độc lập tại nhà cung cấp với số của quán. Bản thân ứng dụng không phục vụ được trang mới khi máy chủ đã tắt. Chỉ bật nhận đơn sau kiểm thử tại quầy. [Quy trình vận hành và xử lý sự cố](shift.md)

## Đưa bản phát hành lên máy chủ

1. Khởi tạo một môi trường thử nghiệm. Tải ZIP đúng commit đã kiểm thử, giải nén vào thư mục bản phát hành mới. Trỏ `/srv/asia-mai/current` đến thư mục chứa `package.json`. Giữ bản trước để quay về khi cần.
2. Cài Node 24. Chạy `npm ci --include=dev`, `npm run build`, `npm test`. Có thể chạy `npm prune --omit=dev` sau khi build. Việc build không cần mật khẩu hay khóa SMTP. Không dùng `vite preview` làm máy chủ nhận đơn.
3. Dùng tài khoản hệ thống riêng `asia-mai` không có quyền đăng nhập. Tài khoản chỉ đọc mã nguồn, được ghi trong thư mục `/var/lib/asia-mai` riêng. Trên nền tảng quản lý sẵn, thay đường dẫn này bằng điểm gắn ổ bền vững.
4. Tạo khóa mới cho từng môi trường bằng `npm run password -- --init` trong một bản giải nén riêng được bảo vệ. Cất mật khẩu Admin vào kho mật khẩu của quán, chuyển hai dòng cấu hình sang secret manager của hosting hoặc `/etc/asia-mai.env` do root quản lý với quyền 0600. Cấu hình vận hành như bên dưới. Giữ tệp chứa bí mật ngoài Git, ZIP, thư mục web và bản sao lưu mã. Tránh lưu giá trị thật trong lệnh shell, log hoặc ticket hỗ trợ.
5. Trên Linux có systemd, dùng [mẫu service](../deploy/asia-mai.service), điều chỉnh vị trí Node theo `command -v node`. Chép service vào `/etc/systemd/system/`. Chạy `systemctl daemon-reload` và `systemctl enable --now asia-mai` với quyền quản trị máy chủ. Hạ tầng có sẵn trình quản lý tiến trình có thể dùng trực tiếp `npm start` từ thư mục dự án. Cấu hình health check `/api/health`.
6. Nếu đã có tên miền, tạo bản ghi A đến IPv4 của máy chủ. Chỉ tạo AAAA khi IPv6 hoạt động. Với hosting quản lý, dùng CNAME theo hướng dẫn của nhà cung cấp. Trên VPS, cài Caddy, thay hostname trong [mẫu Caddyfile](../deploy/Caddyfile.example), chạy `caddy validate --config /etc/caddy/Caddyfile` trước khi nạp lại. Chỉ mở cổng web 80 và 443 ra Internet, giữ cổng 3000 nội bộ. Caddy cấp và gia hạn TLS nếu DNS, cổng và quyền cấp chứng chỉ hợp lệ.
7. Chờ DNS và HTTPS hoạt động. Xác minh `https://<ten-mien>/api/health`, đăng nhập qua [đường dẫn riêng](dashboard.md), kiểm tra cookie Secure, tải ảnh, đơn thử, in và email trên môi trường thử. Không ghi đầy đủ nội dung yêu cầu, cookie, Authorization hay chuỗi tìm kiếm đơn của nhân viên vào log reverse proxy. Sau khi xác minh, dùng database sạch cho quán, không chép lịch sử đơn từ môi trường thử.
8. Khi nâng cấp, tạm ngừng nhận đơn và xử lý xong lệnh in. Tạo bản sao lưu có kiểm chứng, dừng ứng dụng, đổi phiên bản mã và khởi động lại. Kiểm tra thay đổi lược đồ trước khi quay về mã cũ. Với schema không tương thích, dùng [quy trình khôi phục](backup.md) sang đích mới. Đối chiếu đơn được tạo từ sau bản sao lưu trước khi mở lại.

## Nối máy quầy sau khi có HTTPS

Trên hosting, giữ khóa in riêng cho từng môi trường. Trên máy Windows của quán, dùng [bộ cài x64 từ USB](print-vi.md), nhập đúng địa chỉ `PUBLIC_ORIGIN` và khóa `PRINT_TOKEN`. Bản cài không có sẵn thông tin kết nối. Không đưa khóa vào URL và không gửi cùng bộ cài. Đặt tên máy in, khổ giấy và số bản trong Admin. Giữ tạm dừng thủ công trong khi kiểm tra kết nối, bật chuông và in thử. Đối chiếu luồng đặt món bằng dữ liệu thử trước khi công bố tên miền. Khi chuyển sang production cần ghép đúng máy chủ, thử lại và xác nhận quán đã sẵn sàng trước khi mở bán. [Các bước nghiệm thu tại quán](launch.md)

## Biến môi trường

Mẫu gốc trong [`.env.example`](../.env.example). Bảng này áp dụng cho VPS với một Caddy ở phía trước.

| Tên | Giá trị hoặc cách đặt |
|---|---|
| NODE_ENV | `production` yêu cầu PUBLIC_ORIGIN có HTTPS |
| PRODUCTION_ORDERS | Để ở `locked` trong suốt giai đoạn cài đặt. Bỏ biến hoặc đặt sai giá trị cũng giữ khóa. Xem [quy trình duyệt mở bán](netcup.md) |
| PUBLIC_ORIGIN | `https://bestellen.example.invalid` thay bằng domain thật, không có đường dẫn hay dấu / cuối |
| HOST, PORT | `127.0.0.1` và `3000` sau Caddy. Trên PaaS có thể cần `0.0.0.0` và cổng do nền tảng cung cấp |
| TRUST_PROXY | `1` chỉ khi đúng một reverse proxy tin cậy ghi lại X-Forwarded-For và chặn truy cập trực tiếp. Mặc định `0` |
| DB_PATH | `/var/lib/asia-mai/orders.sqlite` |
| MEDIA_DIR | `/var/lib/asia-mai/media`, mặc định thư mục media cạnh DB_PATH |
| ADMIN_HASH | Kết quả scrypt từ công cụ tạo mật khẩu. Cookie Admin HttpOnly, SameSite Strict, hết hạn cố định sau 16 giờ |
| PRINT_TOKEN | Khóa ngẫu nhiên độc lập tối thiểu 32 ký tự. Thiếu khóa hợp lệ sẽ khóa API máy in và tạm dừng nhận đơn tức thì trên production |
| ADMIN_PATH | Dấu / và 48 ký tự hex thường ngẫu nhiên, tạo riêng trên máy chủ. /admin trả 404. |
| RETENTION_DAYS | Chỉ dọn lệnh in thử không gắn đơn. Xóa đơn thủ công. |
| SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM | Cần cả năm trường cho xác nhận qua email, xem [SMTP](smtp.md) |
| BACKUP_SHA256 | Chỉ dùng khi khôi phục, so khớp manifest với mã SHA-256 lưu độc lập |

Thiết lập lịch `npm run backup -- <thu-muc-moi>` mỗi ngày và trước nâng cấp với đúng DB_PATH, MEDIA_DIR. Lưu một bản đã mã hóa ở nơi khác và thử khôi phục định kỳ. Hạn chế quyền truy cập theo ca, khóa màn hình khi rời quầy, thay khóa nếu có nghi ngờ lộ. Ngày hết hạn đơn sẽ xóa cả dữ liệu liên quan trên máy chủ. Bản sao lưu, log hạ tầng, chứng từ kế toán, thư đã nhận, bản in và V1 cần chính sách lưu riêng. Hệ thống này phục vụ đặt món, không thay thế phần mềm kế toán hay hóa đơn tài chính.
