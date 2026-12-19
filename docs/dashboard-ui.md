# ASIA MAI V4 · Nhãn giờ nhận và lịch sử in

Đợt cập nhật này dành cho VPS đã có V4 `246c324` và đang bật `PRODUCTION_ORDERS=enabled`. Trình cập nhật chỉ thay giao diện đã biên dịch. Không dùng lệnh nâng cấp từ V3 hoặc lệnh mở khóa.

## Tại quầy

- Mở lại Dashboard hoặc tải lại sau khi lưu các chỉnh sửa đang nhập. Trên máy quầy, kiểm tra chuông sau khi tải trang và giữ Dashboard mở trong ca.
- Trong cột **Giờ nhận / Termin** và chi tiết đơn, biểu tượng túi hoặc xe vẫn cho biết đến lấy hay giao hàng. Nhãn lịch màu xanh là **Đặt trước / Vorbestellung**. Nhãn tia sét màu cam là **Làm ngay / Ab sofort**. Ngày và giờ hiển thị theo Europe/Berlin. Đơn làm ngay dùng mốc nhận yêu cầu đã lưu, không cộng thêm ETA.
- Trạng thái đơn và giờ hiện tại không đổi nhãn. Giao diện đọc `timing.type` của đơn do V4 trả về, gồm `now`, `fixed` và `relative`. Nếu khách đã đồng ý đổi giờ lấy món, V4 lưu giờ hẹn mới dưới dạng `fixed`. Dashboard hiển thị lịch đã đồng ý. V4 không cung cấp riêng kiểu giờ trước khi đổi.
- Trong **Máy in Bon / Bon-Drucker**, nhấn biểu tượng thùng rác bên cạnh **Lịch sử in / Druckverlauf**, kiểm tra số mục rồi xác nhận hoặc hủy. Lệnh đã gửi in và lệnh đã kết thúc với lỗi được ẩn trên hồ sơ trình duyệt này. Lệnh đang chờ, đang xử lý, chưa rõ kết quả và lệnh vừa kết thúc sau khi mở hộp xác nhận vẫn hiện. Luôn kiểm tra cảnh báo ở từng đơn.
- Các tab cùng hồ sơ trình duyệt cập nhật qua bộ nhớ cục bộ. Thiết bị khác vẫn xem được lịch sử của mình. Trình duyệt chỉ lưu mã và mốc tạo lệnh, không lưu dữ liệu khách cho tính năng này. Nếu xóa dữ liệu trang, lịch sử có thể hiện lại và mất đăng ký thiết bị chính. Ẩn hay hiện lại không phát lệnh in. Nút xóa lịch sử đơn hàng hiện có là thao tác khác, có thể xóa dữ liệu thật.

## Triển khai và quay lui

1. Trong Termius, đăng nhập root đúng VPS. Chạy khối cập nhật đi kèm bản bàn giao. Trình cập nhật kiểm tra đường dẫn và dấu xác minh của bản V4, tệp giao diện gốc, trạng thái enabled, backend, HTTPS, đường dẫn riêng và checksum gói. Nếu báo STOP, giữ nguyên cấu hình và kiểm tra lý do trong nhật ký.
2. Trình cập nhật yêu cầu dịch vụ backup hiện có tạo bản sao SQLite và media mã hóa, giải mã kiểm tra danh mục trước khi thay giao diện. Không có bản sao mới thì dừng. Bản HTML cũ và gói giao diện được giữ ngoài thư mục công khai ở `/srv/asia-mai/.dashboard-30d9d026f34bf553f8f604748250fd3d6a601d02`.
3. Máy chủ thêm tệp có tên kèm mã băm, kiểm tra lại nội dung và thay `dist/index.html` bằng thao tác đổi tên nguyên tử. Tệp cũ được giữ để các trang đang mở vẫn tải được. Backend, dữ liệu, cấu hình, dịch vụ Windows và liên kết `current` không bị thay. Kiểm tra lại PID, tệp môi trường, HTTP nội bộ và HTTPS. Nếu kiểm tra sau khi chuyển thất bại, script đặt lại HTML trước đó.
4. Thành công có dòng `ASIA MAI UI UPDATE OK` hoặc `ALREADY AT TARGET`. Kiểm tra `releaseLocked=false`. Nếu `accepting` hoặc `preordering` là false, kiểm tra trạng thái tạm dừng, máy quầy, chuông và máy in. Trình cập nhật giữ mọi điều kiện nhận đơn hiện hành, không bật hoặc tắt thay chủ quán.
5. Nếu muốn quay lại giao diện cũ, dùng khối rollback của bản này, tương ứng với `dashboard-update.sh --rollback`. Quay lui chỉ thay giao diện, không phục hồi database cũ. Nhật ký nằm trong `journalctl -u asia-mai-ui-30d9d02 --no-pager -n 35`. Khi báo lỗi không đăng ảnh tệp môi trường hoặc đường dẫn quản trị.

## Tái kiểm tra trong môi trường phát triển

Mã nguồn UI ở `30d9d026f34bf553f8f604748250fd3d6a601d02`. Gói tĩnh ở `ec78966076ae28185a6e152b3f749de2cdcc5f28`. Có thể tái tạo trên Linux bằng Node 24, Git có đủ hai commit ứng dụng, GNU tar và npm ci. Script đóng gói chỉ đọc các nguồn được Git theo dõi. Mục tiêu của phép thử là kiểm tra thao tác ẩn, trạng thái in, mốc Berlin và chống phát lại trên SQLite riêng.

```bash
npm ci
npm run build
npm test
CHROMIUM_PATH=/usr/bin/chromium python3 -B test/dashboard_ui_e2e.py
# Khi đã cài WebKit cho Playwright
CHROMIUM_PATH=/usr/bin/chromium WEBKIT_IPHONE=1 python3 -B test/dashboard_ui_e2e.py
bash deploy/debian13/pack-dashboard.sh
```
