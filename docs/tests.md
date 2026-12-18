# Báo cáo kiểm thử ASIA MAI

**Môi trường kiểm tra ngày 16.12.2026** — Linux, Node.js 24.22.3, SQLite, Python 3.12 và Chromium qua Playwright. Các bài kiểm tra dùng dữ liệu tự tạo, database tạm và hòm thư mẫu. Không có đơn của khách hoặc lệnh in ở quán. Ảnh hai Bon mẫu chỉ được dùng để tham khảo bố cục.

## Kết quả kiểm thử tự động

| Nhóm | Kết quả | Đã kiểm tra |
|---|---:|---|
| API và cơ sở dữ liệu | 27/27 | Phân quyền, cookie và CSRF, giới hạn yêu cầu, tính lại giá, biến thể, phụ phí món, không thu phí giao, địa chỉ, PLZ, mức tối thiểu, dữ liệu sai, phiên bản menu, đơn trùng, khóa giao dịch, tạm dừng, từ chối, chấp nhận, hết hạn, in và khởi động lại |
| Lịch nhận món | 9/9 | SOFORT, GEPLANT, mốc 18:07 cộng 120 phút thành 20:07, ngày mai, giờ nghỉ, Mittagstisch, Feiertage, DST, ngày đóng đặc biệt và thời hạn đặt trước |
| Email | 7/7 | Có hoặc thiếu SMTP, phân biệt đã nhận với đang chờ, không lộ mã hoặc thời gian, lỗi và thử lại, hàng đợi phục hồi sau gián đoạn |
| Bon | 3/3 | HEUTE và NICHT HEUTE!, SOFORT, thoát ký tự HTML, chân trang, địa chỉ theo loại đơn, khổ 58/80 mm |
| Sao lưu và khôi phục | 4/4 | SQLite WAL, ảnh, dữ liệu V1, từ chối bản hỏng hoặc đích đã tồn tại, vô hiệu phiên cũ và chặn phát lại lệnh |
| Print Service | 11/11 | Adapter Windows mô phỏng, yêu cầu HTTPS, máy in offline và kết nối lại, trùng mã, mất xác nhận, hủy, trạng thái không rõ, chia trang và raster thực bằng Chromium |
| Trình duyệt khách | Đạt | 53 món đang bán, trong đó 47 món không ảnh. Bốn PLZ, ba banner, bốn trang thông tin, lọc thực đơn, năm chiều rộng từ 320 đến 1440 px, đặt lấy và giao, thay hình thức nhận, giỏ hàng và gửi lại khi phản hồi mạng bị mất |
| Trình duyệt Admin | Đạt | Đăng nhập và đăng xuất, tạo món, hai giá, thêm và thay ảnh WebP, bỏ ảnh, chọn gợi ý, lưu banner, popup đơn chờ duyệt, nhận đơn, xem nền đen chữ trắng của Bon và hoàn thành đơn. Dữ liệu còn sau lần bật lại |
| Ca làm việc trên Chromium | Đạt | Hai ngôn ngữ, đổi trong popup, đăng nhập sai, lưu lựa chọn, giữ bản nháp, báo chuông bị chặn, theo dõi bắt đầu và dừng vòng lặp âm thanh thật của Web Audio, tắt polling dự phòng, ngắt mạng và kết nối lại, hết phiên, duyệt đơn trễ |
| Máy chủ HTTPS và Python | Đạt | Máy chủ TLS chạy trên loopback với chứng chỉ ngắn hạn được xác minh. Dùng API và client thực, máy in mô phỏng. Lệnh chờ qua một lần khởi động lại, chuyển tới adapter đúng một lần và không bị in lại ở lần chạy kế tiếp |

Tổng cộng 50 bài Node và 11 bài Python, cộng bốn chương trình kiểm thử tích hợp. Lần chạy `npm audit` không báo lỗ hổng đã biết trong cây thư viện đã khóa. Đây là kết quả tại thời điểm kiểm tra. Không thay thế đánh giá bảo mật vận hành.

## Kiểm tra trước khi triển khai VPS

Bổ sung ngày 18.12.2026 trên Node 24.24.0 và Debian 13. Thử riêng khóa nhận đơn với hai trạm sẵn sàng, lưu cài đặt từ Admin, mở lại SQLite, thiếu cấu hình và sai giá trị. API trả 423, không phát sinh đơn hoặc Bon. Thử bỏ khóa trên dữ liệu giả vẫn yêu cầu đủ tín hiệu vận hành.

Đã thử bản cài trong container Debian 13 tách mạng, dùng sẵn các gói Debian, Node có kiểm SHA-256 và cache npm. Đã kiểm tra ShellCheck, cấu hình unit bằng systemd-analyze, tạo liên kết tự khởi động, thực thi backend bằng tài khoản dịch vụ và chạy Caddy với CA nội bộ. Đã kiểm tra chuyển hướng, kiểm tra trạng thái khóa qua HTTPS, cài đè bị từ chối, mã hóa và giải mã bản sao, khôi phục thử vào đường dẫn mới. Môi trường thử thay trình quản lý tiến trình PID 1 bằng trình mô phỏng. Chưa nghiệm thu reboot thực, HTTPS công khai, mạng ngoài, lịch sao lưu thực tế và SMTP của quán.

## Bộ cài USB cho Windows x64

Đã chạy chính [bộ cài](../windows/ASIA-MAI-Print-Setup-x64.exe) trong Wine 64 bit trên Linux, tách biệt với preview. [Mã kiểm tra SHA-256](../windows/SHA256SUMS.txt) · [Cách cài và đổi máy in](print-vi.md) · [Cách tạo bộ cài](../print-service/installer/README.md)

| Hạng mục | Kết quả mô phỏng |
|---|---|
| Cài đặt | Cài tự động và cài bằng nút bấm, mở cài đặt từ trang cuối và từ lối tắt Desktop. So khớp nội dung 703 tệp đã cài với bộ thành phần sạch, ngoài ra có chương trình gỡ. |
| Cửa sổ quản lý | Đổi tiếng Việt sang tiếng Đức, che ô nhập khóa, làm mới danh sách máy in, báo thiếu driver, từ chối URL sai. Dùng máy in và phản hồi máy chủ giả để thử ghép máy, kiểm tra truy vấn không lấy lệnh, lưu rồi giải mã cấu hình qua API DPAPI trong Wine. |
| Chạy nền | Tạo, đọc lại và xóa lối tắt tự chạy. Thử tiến trình nền khi không kết nối được máy chủ thử cục bộ, kiểm tra khóa tiến trình, dừng và nhả khóa. Bộ cài từ chối ghi đè khi còn mở cửa sổ. Gỡ cài đặt xóa chương trình và lối tắt, giữ tệp kiểm tra riêng, sau đó cài lại thành công. |
| Đồ họa | Trình điều khiển Playwright đi kèm khởi động được. GDI từ chối máy in không tồn tại. Kiểm tra điểm ảnh đen trắng trên bề mặt GDI 384 × 240 trong bộ nhớ. Không gửi lệnh tới máy in vật lý. |

Wine hỗ trợ kiểm tra sớm bộ cài. Để xác nhận tại quán cần Windows thật, Microsoft Edge, driver và máy in sẽ sử dụng. Chưa thử ký số, SmartScreen, quyền tại máy quầy, khởi động lại và tự chạy sau đăng nhập thực tế.

## Các tình huống trực ca

| Tình huống | Cách kiểm tra và kết quả |
|---|---|
| A 40 €, B 50 €, C 35 €, D 30 € | Giá thử được chỉnh trong database tạm. FIFO 40 → 50 → 35. D tự nhận và tạo Bon khi ba đơn kia vẫn chờ. Nhận A, từ chối B, nhận C. Ba lệnh gốc cho D, A và C. Số đơn chờ lần lượt 3, 2, 1, 0. Không có Bon cho B. |
| Khách gửi đồng thời | Gửi cùng lúc 12 yêu cầu riêng, mỗi yêu cầu lặp lại một lần. Lưu đúng 12 đơn. Sau khi xử lý song song có 9 lệnh in, 14 yêu cầu lấy việc cạnh tranh nhận đúng 9 mã khác nhau. |
| Ca 12 giờ | Đồng hồ backend mô phỏng 720 phút với heartbeat hai chiều mỗi phút, không có thao tác người dùng. Phiên còn hiệu lực và không tự gia hạn. Tới 16 giờ nhận 401 và khóa đơn mới khi không còn trạm. |
| Trình duyệt chạy nền | Chromium mở tab khách thứ hai và tắt polling bằng bộ đếm giờ trong tab Admin, vẫn nhận đơn qua SSE. Đo sự kiện start/stop và thuộc tính loop của Web Audio. Chuông còn khi đóng popup, đổi ngôn ngữ, đổi trang, mất mạng và xử lý từng phần. Chuông dừng ở 0. Đây là mô phỏng, chưa chứng minh hành vi nút thu nhỏ hoặc loa trên Windows. |
| Mất mạng | Xác minh mốc 119/120 giây, chỉnh thành 60 giây và chặn đơn ở phía server. Nhảy đồng hồ 5, 30, 120 phút. Không mất đơn, lệnh cũ bị giữ, mỗi lần chỉ duyệt một Bon. Không tự gỡ tạm dừng thủ công. Yêu cầu một chiều thiếu xác nhận không kéo dài trạng thái sẵn sàng. |
| Khởi động lại và in | Mở lại SQLite, khởi động lại worker, mất phản hồi trước và sau khi gửi in, treo khi dựng Bon, hết hạn khi qua giờ hẹn, máy in báo lỗi và khóa in sai. Không tự gửi lại lệnh có kết quả chưa rõ. Kiểm tra tín hiệu dự phòng và vòng lặp chuông Windows bằng hàm phát âm mô phỏng. |
| Màn hình tắt | Chỉ mô phỏng phía máy chủ khi không có thao tác, khi không có tín hiệu và khi trình duyệt không phản hồi. Chưa tắt một màn hình Windows vật lý. |

Có thử nâng cấp một bản sao SQLite từ schema 1 sang schema 2. Kiểm tra toàn vẹn đạt, lịch sử giữ nguyên và hai lệnh cũ chưa được xác nhận không được chuyển cho trình in. Phần cứng, âm lượng và vận hành 24/7 cần [nghiệm thu riêng](launch.md).

## Chạy lại

Dùng bản mã mới giải nén, Node 24, Python 3.12 trở lên và OpenSSL. Trên máy Linux chạy QA, cài Pillow và Playwright trong môi trường Python riêng. Cần Chromium có sẵn trong PATH hoặc trình duyệt do Playwright cài. Đặt `CHROMIUM_PATH` khi cần chỉ định tệp thực thi. Giữ cổng localhost 3146, 3147 và 3148 trống. Không chạy Python với cờ tối ưu hóa làm tắt assert.

```sh
npm ci
npm run build
npm test
npm audit
python -m venv .venv
. .venv/bin/activate
python -m pip install -r print-service/requirements.txt
python -m playwright install chromium
python -B -m unittest discover -s print-service -p 'test_*.py' -v
python -B test/e2e.py
python -B test/admin_e2e.py
python -B test/shift_e2e.py
python -B test/print_e2e.py
```

Nếu dùng Chromium đi kèm Playwright, có thể xuất đường dẫn trước khi chạy các bài kiểm thử.

```sh
export CHROMIUM_PATH="$(python -c 'from playwright.sync_api import sync_playwright; p=sync_playwright().start(); print(p.chromium.executable_path); p.stop()')"
```

Hai dòng `Interner Fehler Error ERR_SQLITE_ERROR` trong bài thử rollback xuất hiện do test chủ động tạo trigger SQLite từ chối ghi hàng đợi in. Kết quả cần thấy là đơn tự động không bị ghi dở, đơn chờ duyệt vẫn ở đúng trạng thái, và thử lại sau khi gỡ trigger chỉ tạo đúng một lệnh cho mỗi đơn.

## Giới hạn

Chưa xác nhận model máy in, driver, hàng đợi Windows, DPAPI trên Windows thật, cơ chế tự khởi động sau đăng nhập, hành vi khi cắt giấy hoặc chất lượng in vật lý. Chưa thử hộp thư SMTP thật, DNS và chứng chỉ trên tên miền thật, hiệu năng máy quầy, Safari, tải cao hoặc các nội dung pháp lý tại Đức. Kiểm thử giao diện trên Chromium ở các chiều rộng mô phỏng. Cần hoàn thành [biên bản tại quán](launch.md) trước mở bán.
