# ASIA MAI · Giờ chốt giao ngay, Bon Epson và email

## Cập nhật trên VPS

Áp dụng cho bản lịch sử đơn hàng V4 có mã nguồn 3b9fc14. Bản mới dùng mã nguồn b8fa644, gói triển khai de8ddbe. Trang khách công khai trước đợt cập nhật dùng tệp index-CTeyBxY9.js. Bộ cập nhật kiểm tra mã nguồn, tài sản web và cấu hình ngay trên VPS trước khi chuyển phiên bản.

1. Chọn lúc vắng khách, lưu các chỉnh sửa Admin đang làm, để Dashboard chính và PrintService chạy. Đợi quán xử lý xong lệnh in hiện tại. Tránh đổi cấu hình trong lúc cập nhật. Không cần khóa hay mở lại production.
2. Trong Termius, đăng nhập root vào đúng VPS Debian 13. Chạy một lần toàn bộ tệp **ASIA-MAI-Handover-Update.txt**. Không chạy lại bộ cài VPS hoặc bộ cài Windows. Khi mất kết nối Termius, kiểm tra nhật ký bằng `journalctl -u asia-mai-handover-b8fa644 -n 40 --no-pager` trước khi làm tiếp.
3. Chờ **ASIA MAI HANDOVER UPDATE OK** cùng **BACKUP OK**, **HEALTH OK**, **SMTP UNCHANGED** và **PRODUCTION_ORDERS=enabled**. Nếu thấy **ALREADY AT TARGET**, mã đã đúng phiên bản. Dòng **SETTINGS OK** hiển thị giờ chốt thứ Hai đến Chủ nhật, dấu gạch ngang nghĩa là ô trống. Dòng **PAPER** hiển thị khổ giấy và lề thực tế đang cấu hình.
4. Tải lại Dashboard để nhận cột mới. Kiểm tra trạng thái tiếp nhận theo quyết định hiện tại của quán, chuông, thiết bị chính, dịch vụ in, máy in và các đơn tồn. Dịch vụ backend khởi động lại một lần nên có thể ngắt kết nối ngắn. Đơn đã lưu và hàng đợi dùng lại cùng cơ sở dữ liệu. Trạng thái nhận ngay chờ các thiết bị gửi heartbeat thật. Nếu thấy **CHECK DASHBOARD** hoặc **accepting=false**, kiểm tra tạm dừng thủ công, thiết bị, âm thanh và lệnh cần xem xét. Cờ production được bật không có nghĩa quán đang mở.
5. Nếu thấy **STOP**, đọc nguyên nhân. Khi có in hoặc gửi thư đang chạy thì chờ hoàn tất. Nếu sai phiên bản, checksum hoặc thiếu backup, dừng và kiểm tra nguyên nhân. Nếu kiểm tra sau chuyển thất bại, tìm **RESTORED PREVIOUS RELEASE | LOCAL HEALTH OK**. Nếu báo **URGENT**, kiểm tra ngay `systemctl status asia-mai.service` và `readlink -e /srv/asia-mai/current`.

Nếu cần quay lại sau khi đã cập nhật thành công, dùng **ASIA-MAI-Handover-Rollback.txt**. Chờ **ASIA MAI HANDOVER ROLLBACK OK**. Bản cũ không áp dụng giờ chốt. Khi chưa có chỉnh sửa mới, công cụ gỡ các giá trị khởi tạo và trả lại lề trước cập nhật. Nếu Admin đã lưu chỉnh sửa, công cụ giữ cấu hình mới để tránh ghi đè. Kiểm tra lại lề và ghi lại các giờ chốt trước khi lưu bằng giao diện cũ vì giao diện cũ không biết trường mới. Không phục hồi database cũ đè lên database đang hoạt động.

## Ba thay đổi ở quán

- **Giờ mở cửa → Giờ cuối nhận đơn giao hàng**. Mỗi ca giao có một giờ chốt theo giờ Berlin. Nhập theo thứ tự ca, ngăn bằng dấu phẩy. Lịch chuẩn nghỉ thứ Hai, thứ Ba đến Chủ nhật dùng `14:00,20:30`. Nhận đến hết phút đã nhập. Để trống để dùng khung phục vụ hiện có. Nếu lịch cũ của một ngày không khớp các giờ mặc định, hệ thống để trống ngày đó. Kiểm tra dòng **SETTINGS OK**. Ngày đặc biệt dùng giờ chốt riêng và không tự lấy giờ chốt tuần.
- **Giao ngay** gồm cả đơn có suất trưa. Sau phút chốt, chỉ lựa chọn giao ngay trong ca đó bị loại. Đặt trước vẫn dùng lịch, bước giờ, thời gian chuẩn bị, ngày nghỉ và điều kiện hoạt động cũ. Giờ chốt không rút ngắn giờ giao, không thay đổi đơn đã gửi hợp lệ. Không ảnh hưởng đến lấy tại quán.
- **Máy in Bon**. Không thay PrintService, driver, tên máy, Bluetooth hoặc COM5. Với giấy 80 mm, cặp lề cũ 23/4 hoặc 20/4 mm được đổi một lần thành 4/4 mm. Các cặp tùy chỉnh khác giữ nguyên. Mục tiêu là 72 mm nếu driver cho phép. Bon thêm 5 mm ở đầu và 5 mm ở cuối, ngoài 3 mm cuối có sẵn. Kiểm tra bằng **In thử** đúng một lần khi máy sẵn sàng. Đo trên giấy và kiểm tra mép chữ, giá, dấu €, khoảng trống, dao cắt và độ trễ. Nếu driver tự rút ngắn giấy trắng, đối chiếu kết quả trước khi thay đổi bất cứ thiết lập nào.
- **Email khách**. Chỉ bổ sung vào thư đã xác nhận giao hàng. Giao ngay có ước lượng **30–45 Minuten** tính từ khi xác nhận. Đặt trước chỉ nhắc giao đúng lịch hẹn. Số điện thoại gọi được lấy từ mục **Trang web → Nhà hàng**. Thư tiếp nhận chờ duyệt, từ chối, lấy tại quán, thông báo cho quán và nhắc đơn giữ nguyên. Mẫu cũ không có mã đơn hay liên kết theo dõi công khai. Bản này tiếp tục giữ nguyên cách hiển thị đó.

## Sao lưu và phạm vi mã

- Trước khi chuyển, dịch vụ backup lưu SQLite và ảnh tải lên trong `/var/lib/asia-mai-backups`. Bản ứng dụng cũ, ảnh gốc, cấu hình môi trường, SMTP, Caddy và các tệp dịch vụ được lưu mã hóa riêng ở `/srv/asia-mai/release-backups`. Công cụ xác minh đọc được cả hai bản. Bảo vệ khóa giải mã riêng và quản lý thời hạn bản sao theo quy định của nhà hàng. Không gửi thông tin đăng nhập, khóa hoặc backup qua chat.
- Giờ chốt và kiểm tra khi đặt dùng `src/times.js`, `src/Checkout.jsx`, `src/admin/Settings.jsx`, `src/admin.css`, `src/admin/vi.json`, `backend/validate.js`, `backend/db.js`, `seed/delivery-cutoffs.json`. Chỉ bổ sung vào cấu hình JSON đã có, không đổi schema SQLite 004. Không sửa hàm tạo khung giờ đặt trước.
- In và email dùng `src/receipt.js`, thiết lập lề trong Admin, khởi tạo lề trong database và `backend/email.js`. Không sửa giao thức in, quy trình xác nhận, hàng đợi, xác thực, lịch sử, menu, giá, dữ liệu giao hàng, SMTP hay logic gửi thư.
- Bộ triển khai ở `deploy/debian13/pack-post-handover.sh`, `post-handover-settings.js`, `post-handover-b8fa644.tar.gz`, `post-handover-update.sh`. Website dùng gói đã build sẵn. Máy quầy không cần tải EXE mới.

## Phạm vi kiểm thử

- Đạt 78/78 kiểm thử Node. Kiểm tra 12 mốc giờ theo yêu cầu trong mùa hè và mùa đông, cả giây cuối phút chốt. Có kiểm thử ngày đặc biệt, ngày nghỉ, kiểm tra giỏ gửi muộn, nhận đơn thủ công sau giờ chốt, tự nhận, lặp lại yêu cầu, so sánh khung giờ đặt trước, Dashboard chính offline và khôi phục cấu hình khi rollback.
- Chromium với màn hình 320–1366 px, Đức và Việt, lưu lịch, tải lại, nhập sai, giỏ giao hàng sau giờ chốt. Đã kiểm tra thêm đơn hàng, Admin, ca làm việc, thiết bị, SMTP nội bộ với TLS, thông báo chủ quán và khởi động lại.
- HTTPS cục bộ với PrintService 2.2.0 và 2.3.0, dùng máy in mô phỏng. Dựng 5 ảnh Bon ở 203 dpi bằng mã 2.2.0 cho bốn kiểu nhận món và in lại. Đo thêm khoảng 5 mm mỗi đầu sau khi chuyển ảnh đen trắng. Chưa xác nhận bằng giấy thật.
- Diễn tập với ứng dụng V4 và SQLite tạm trên Debian 13, Caddy và TLS cục bộ, mã hóa age, thay thế systemd và tải gói bằng mô phỏng. Đã từ chối gói sai checksum, lệnh đang in, thiếu backup. Đã thử lỗi kiểm tra web sau chuyển, quay lại tự động, chạy lặp, quay lại thủ công, cập nhật lại và bảo toàn đơn, lịch sử in, trạng thái tạm dừng.
- Chưa chạy trên VPS, chưa gửi thư đến khách thật, chưa in qua thiết bị thật. Giờ chốt đã lưu của quán, trạng thái kết nối lại, email thực tế, độ trễ và giấy sau dao cắt cần xác nhận sau khi chạy lệnh.
