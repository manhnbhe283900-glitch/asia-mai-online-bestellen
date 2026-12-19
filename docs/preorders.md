# ASIA MAI · Đặt trước, thiết bị quầy và email dự phòng

**Ứng dụng ghim ở `246c32436e4c1354caad0c8647dbe109a1da6103` · SQLite 004 · Windows Print Service 2.2.0 x64.** Bản bàn giao gồm cả trình nâng cấp và hướng dẫn. Đây là kết quả kiểm thử tách biệt. Chưa cập nhật VPS hay cài lại máy quầy.

## 1. Trước khi cập nhật VPS

**Kiểm tra khóa trước tiên.** Mở [trạng thái nhận đơn](https://asiamai-meckelfeld.de/api/availability). Chỉ `releaseLocked: true` xác nhận khóa production. Khi `releaseLocked: false`, trạng thái `accepting: false` có thể tự đổi lúc thiết bị kết nối. Ở bản 004, `accepting` chỉ cho biết trạm sẵn sàng nhận ngay, `preordering` cho biết có cho phép đặt trước. Backend kiểm tra giờ, giỏ và địa chỉ riêng cho từng yêu cầu.

1. Dùng Termius đăng nhập root trên VPS của quán. Nếu đã kết thúc thử nội bộ, chạy nội dung **ASIA-MAI-Khoa-lai-Termius.txt**. Lệnh khởi động lại backend. Kiểm tra báo `orders LOCKED` cả nội bộ và HTTPS. Không gửi ảnh tệp môi trường, cookie hoặc địa chỉ Admin.
2. Đối chiếu đơn hiện có, xử lý hết đơn đang chờ hoặc đang làm theo thực tế. Kiểm tra lịch sử in, hàng đợi Windows và email. Không xóa hay đánh dấu hoàn thành giả để vượt kiểm tra. Dừng thao tác quản trị và in thử lúc cập nhật.
3. Chạy `readlink -e /srv/asia-mai/current`. Gói này chỉ nâng cấp từ thư mục kết thúc bằng `45d569d42ea91a3452ccc165dbc0689add8990e7`. Nếu khác, dừng để đối chiếu phiên bản. Không cài lại VPS. Trình cập nhật chỉ chấp nhận máy có đường dẫn quản trị riêng, cấu hình SMTP, đúng tên miền, đúng database và dịch vụ sao lưu đang chạy.
4. Sao chép toàn bộ **ASIA-MAI-V4-Update.txt** vào Termius một lần. Lệnh kiểm SHA-256 trình cập nhật rồi chạy qua systemd. Script kiểm gói GitHub, xây bản riêng, kiểm tra SQLite, tạo backup mã hóa, giải mã kiểm tra danh mục, dừng backend trong lúc chuyển phiên bản và khởi động lại. Giữ nguyên thư mục dữ liệu, ảnh, đường dẫn Admin, mật khẩu, khóa in, SMTP và khóa nhận đơn. Không cần đổi DNS, HTTPS, cổng hay mua dịch vụ.
5. Đợi `ASIA MAI PREORDER up OK | BACKUP OK | SMTP UNCHANGED | ORDERS LOCKED`. Kiểm tra [health](https://asiamai-meckelfeld.de/api/health), website khách, đường dẫn quản trị riêng, `/admin` trả 404. Trong API phải thấy `releaseLocked: true`, `accepting: false`, `preordering: false`. Đóng rồi mở lại cửa sổ Dashboard để nhận giao diện mới. Không dùng lệnh mở khóa cũ để kiểm tra khi chưa sẵn sàng nhận đặt trước công khai.
6. Khi cần quay về bản 003, khóa lại và kết thúc các tác vụ đang làm rồi chạy **ASIA-MAI-V4-Rollback.txt**. Nếu thấy `REVERTED` sau sự cố chuyển phiên bản, kiểm tra `current` và health trước, tránh quay lui lần nữa. Khi lệnh dừng, xem `journalctl -u asia-mai-preorder-update --no-pager -n 40` tại VPS. Giữ khóa. Không phục hồi database cũ đè lên database hoạt động.

## 2. Cấu hình đầu tiên tại quầy

- Mở Dashboard bằng đúng hồ sơ Edge hoặc Chrome của quán trong ứng dụng đã cài. Đăng nhập mới. Trong **Quản lý thiết bị / Geräteverwaltung**, nhập tên dễ nhận ra, chẳng hạn “Laptop quầy”, chọn **Dieses Gerät als Hauptgerät festlegen** và xác nhận. Mỗi lúc chỉ một hồ sơ có quyền báo quán đang trực. Chọn máy khác thay thế hoặc hủy đăng ký đều cần xác nhận. Không đặt iPhone làm thiết bị chính khi chỉ muốn xem đơn.
- Định danh bằng mã ngẫu nhiên và cookie HttpOnly, SameSite Strict, Secure trên HTTPS. Máy chủ chỉ lưu giá trị băm của bí mật. Đăng ký tồn tại tối đa 365 ngày, độc lập với phiên 16 giờ. Đóng mở lại máy không mất đăng ký nếu còn cookie. Sau khi xóa dữ liệu trình duyệt, đổi hồ sơ, hết hạn cookie hoặc khôi phục từ backup, đăng ký lại. Đăng xuất hay đóng Dashboard sẽ ngừng báo trực. Không dùng ẩn danh.
- Bật chuông, thử loa từ bếp. Xem riêng tên và thời điểm liên hệ cuối của **Dashboard**, **PrintService**, **Bondrucker**. Tên PrintService do quán đặt, tên máy in do Windows báo. Tín hiệu Dashboard mỗi 5 giây phải có phản hồi hai chiều, mất 15 giây sẽ offline. Dashboard bị trình duyệt đóng băng có thể mất tín hiệu. Đăng nhập từ xa không thay thế máy quầy. Đọc [hướng dẫn Windows và trực ca](shift.md).
- Trong **E-Mail → Thông báo đơn đặt trước**, kiểm tra địa chỉ do chủ quán kiểm soát. Lần đầu nâng cấp, mặc định lấy địa chỉ gửi SMTP của VPS. Nếu dùng hộp thư quán, đối chiếu `info@asiamai-meckelfeld.de`. Chọn hai tùy chọn thông báo và nhắc, mặc định 30 phút. Lưu rồi thử một thư khi được phép. Xem nhật ký, Inbox và Spam trên iPhone. Cấu hình SMTP có sẵn và máy chủ thư nhận thư đều chưa đủ để kết luận Inbox đã nhận. Không công khai địa chỉ Admin nằm trong email.
- Giữ Print Service 2.2.0 nếu đã cài. Không xóa nhật ký Windows. Bộ cài x64 chưa ký số, giao thức 3. Dùng một tiến trình, một bản in và đúng driver. Kiểm tra [cài đặt và khắc phục lỗi](print-vi.md). Không chia sẻ khóa in giữa môi trường thật và môi trường thử.

## 3. Quy tắc vận hành

| Trường hợp | Hành vi |
|---|---|
| Khóa production hoặc tạm dừng thủ công | Chặn cả hai hình thức. Kết nối lại không tự gỡ khóa. |
| Ab sofort | Cần quầy trực, chuông, dịch vụ và máy in sẵn sàng trên production. Giữ kiểm tra đơn tồn. Kiểm giờ gửi bằng đồng hồ máy chủ. Thời gian chuẩn bị có thể qua cuối ca. |
| Vorbestellung | Có thể gửi cả ngày khi được mở bán và backend hoạt động, kể cả lúc máy quầy tắt. Giờ nhận phải hợp lệ. Giờ tương đối tính từ lúc gửi và lưu mốc tuyệt đối. |
| Giờ Berlin | Lấy món dùng Öffnungszeiten, giao dùng Lieferzeiten. Suất trưa cần giao với Mittagstischzeiten. Đơn trưa tức thì tính cả phút cuối. Món thường và đơn hẹn dừng trước cuối khung. Giỏ hỗn hợp phải hợp lệ với mọi món. |
| Nghỉ và ngoại lệ | Ngày đặc biệt thay ba cột lịch tuần. Ô trống nghĩa là nghỉ dịch vụ đó. Không cấu hình trùng ngày nghỉ toàn phần. Lễ Niedersachsen khi được bật loại trừ suất trưa. Thay đổi áp dụng ngay ở backend và trang khách kiểm tra lại khoảng 12 giây một lần. |
| Tự nhận | Giữ ngưỡng đã lưu. Mặc định tự nhận cả đúng 30 € nếu bật. Trên ngưỡng hoặc tắt tự nhận thì xếp chờ. Mỗi đơn chỉ có một lệnh in gốc sau khi được nhận. |
| Đổi giờ lấy | Mở đơn lấy tại quán đang chờ và có email khách, chọn **Andere Abholzeit vorschlagen**. Khách dùng liên kết một lần để trả lời. Khách đồng ý chỉ đổi giờ. Nhân viên vẫn phải nhận đơn. Nếu từ chối, giờ cũ vẫn được yêu cầu. Có thể thu hồi đề xuất đang chờ. |
| Tiền và hủy | Ghi nhận thanh toán tại quầy hoặc khi giao, lỗi và trả lại tiền bằng thao tác của nhân viên. Chỉ ghi nhận sau khi đã thực hiện ngoài đời. Trả tiền đã thu và xác minh lệnh in trước khi hủy. Liên hệ khách khi hủy. |
| Email dự phòng | Khi thiết bị chính offline hoặc chưa đăng ký, xếp thư ngay. Khi online, đợi xác nhận đã nhận dữ liệu đơn tối đa 15 giây. Mất kết nối trước xác nhận thì vẫn gửi. Chỉ mất máy in sẽ không gây thư báo mới. Nút trong thư mở đúng đơn qua đăng nhập. |
| Nhắc duyệt | Backend xử lý độc lập khi đơn hẹn còn chờ. Đơn mới đã nằm trong thời gian nhắc có thể gộp vào thư báo mới. Lỗi tạm thời được thử lại. Nếu kết quả gửi không chắc chắn, kiểm tra hộp thư trước khi xử lý, không tự phát lại. |
| In | Tự lấy các lệnh đã duyệt còn hạn ngay khi máy sẵn sàng, kể cả đơn ngày mai. Bon ghi VORBESTELLUNG, ngày, giờ và ABHOLUNG hoặc LIEFERUNG. Đơn tức thì tồn hai phút, đơn hẹn quá hạn hay lệnh chưa rõ kết quả cần người kiểm tra. Windows đã nhận lệnh vẫn cần đối chiếu giấy. |

## 4. Dữ liệu và giới hạn

Migration `migrations/004.sql` bổ sung `main_device`, `print_contact`, `owner_mail`, `pickup_offers`, `station_release_settings` và chỉ mục. Thêm cấu hình ngày đặc biệt, tên trạm in, người nhận và thời gian nhắc trong bản ghi cài đặt hiện có. Dữ liệu lịch tuần không bị nạp lại từ seed. Quay lui lưu phần cấu hình mới riêng và giữ các bảng bổ sung. Nếu chỉnh cài đặt khi đã quay lui, lần nâng cấp tiếp theo sẽ dừng để đối chiếu. Khôi phục từ backup khác với khởi động lại thông thường, xem [quy trình phục hồi](backup.md).

Nhánh hiện hành trước đợt này không có PayPal Business, capture/refund qua cổng, trang theo dõi công khai, dữ liệu tuyến đường, ETA tự động hay giới hạn km. Giữ kiểm tra địa chỉ, PLZ, khu vực và giá trị tối thiểu. Phí giao hàng bằng 0. Mã tham chiếu nội bộ không cấp quyền xem đơn. ETA chưa tính được lưu rỗng. Kiểm thử tiền mặt không chứng minh đã thanh toán hoặc hoàn tiền qua PayPal. Nếu cần những tích hợp này, cần thống nhất lại chính sách thu tiền, nhà cung cấp, giới hạn giao và tài khoản thử riêng.

## 5. Kiểm thử tự động

- Build Vite thành công. 68/68 bài Node đạt, gồm ngưỡng, hai phiên thao tác cùng lúc, năm đơn qua đêm, xác nhận phản hồi, giờ mùa hè và mùa đông, giỏ hỗn hợp, nhắc, retry, ghi nhận tiền mặt, hủy, chống trùng, phiên 12 giờ mô phỏng, gián đoạn 5, 30 và 120 phút, khóa production, phục hồi và migration. Kiểm tra phụ thuộc production bằng npm audit báo 0 lỗ hổng đã biết lúc chạy.
- 13/13 bài Python Print Service đạt. Kiểm tra giao tiếp HTTPS thật trên loopback, SQLite, dựng Bon bằng Chromium, mất kết nối, mất xác nhận, in ba phiếu liên tiếp với đầu ra mô phỏng và khởi động lại.
- 8/8 bộ tích hợp qua. Gồm trang khách, Admin, nội dung và giá, đường dẫn riêng và PWA, ca làm việc, thiết bị chính, in, SMTP. Bộ SMTP dùng STARTTLS và AUTH tại máy kiểm thử, 13 thư với Message-ID riêng, gồm cả gửi đề xuất từ Dashboard, khách đổi giờ và nhân viên duyệt. Khởi động lại không phát thêm thư. Không gửi đến Netcup.
- Diễn tập trong Debian 13 cách ly mạng với gói GitHub đã ghim, cache npm, Caddy HTTPS nội bộ, SQLite và backup mã hóa. Mô phỏng systemd và nguồn tải. Kiểm tra lỗi sau migration, tự quay lại, nâng cấp, chạy lại, quay lui và nâng cấp lần nữa. Hai tệp cấu hình giữ nguyên checksum. Chưa xác minh bản đang cài bằng SSH.
- Tái chạy bằng Node 24, Python với Playwright, Pillow, Chromium và OpenSSL. Trong thư mục dự án, chạy các lệnh sau trên môi trường thử.

```sh
set -eu
npm ci
npm run build
npm test
npm audit --omit=dev --audit-level=high
export CHROMIUM_PATH="$(command -v chromium)"
(cd print-service && python3 -B -m unittest -v test_print)
for name in e2e admin_e2e final_e2e private_dashboard_e2e shift_e2e station_e2e print_e2e smtp_e2e
do
  python3 -B "test/$name.py"
done
```

## 6. Nghiệm thu tại quán

Thử trên hệ thống riêng với hộp thư kiểm thử, thiết bị và nhật ký thử riêng. Không mở bán công khai để diễn tập. Chỉ thử với VPS thật sau khi chủ quán duyệt phạm vi và đã cách ly khách ngoài.

1. Đặt một lịch hợp lệ. Đăng ký laptop, bật chuông, đăng nhập thêm trên iPhone qua mạng di động. Đóng Dashboard laptop nhưng giữ Windows bật. Sau 15 giây, iPhone phải báo máy chính offline. Dừng PrintService và tắt máy in.
2. Đặt năm đơn hợp lệ 18 €, 25 €, 65 €, 22 €, 85 € trong khung giờ của quán, cách giờ nhắc đủ xa. Đối chiếu năm mã, năm thư mới cho chủ quán, ba đơn đã nhận và hai đơn chờ. Thư cho khách là luồng riêng. Kiểm tra nội dung xem trước iPhone, liên kết yêu cầu đăng nhập và không cho duyệt công khai.
3. Bật máy in và PrintService trước. Phải ra ba Bon gốc. Mở Dashboard laptop, xác minh đủ năm đơn, badge 2 và chuông. Nhận từng đơn 65 € và 85 €. Badge lần lượt còn 1 rồi 0 và thêm đúng hai Bon. Khởi động lại cả hệ thống, không nhận lại thư mới hay Bon cũ. Lặp lại với thứ tự nối mạng ngược lại.
4. Thử mất Bluetooth, hết giấy, tắt nguồn, Windows sleep, khóa màn hình và khởi động lại. Kiểm tra độ rộng, cắt giấy, âm lượng bếp, ca 10–12 giờ thật và cảnh báo quá hạn. Đối chiếu lệnh Windows trước khi in lại. Thử thêm một đơn chưa duyệt để nhận nhắc và một đơn đã duyệt để xác minh không nhắc.
5. Kiểm tra lại khóa sau khi thử. Chỉ mở bán khi đã chốt [dữ liệu và thông tin bắt buộc](launch.md), người theo dõi email ngoài giờ, máy chính và thiết bị in.
