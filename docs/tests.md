# Báo cáo kiểm thử ASIA MAI

**Môi trường kiểm tra ngày 16.12.2026** — Linux, Node.js 24.22.3, SQLite, Python 3.12 và Chromium qua Playwright. Các bài kiểm tra dùng dữ liệu tự tạo, database tạm và hòm thư mẫu. Không có đơn của khách hoặc lệnh in ở quán. Ảnh hai Bon mẫu chỉ được dùng để tham khảo bố cục.

## Kết quả kiểm thử tự động

| Nhóm | Kết quả | Đã kiểm tra |
|---|---:|---|
| API và cơ sở dữ liệu | 14/14 | Phân quyền, cookie và CSRF, giới hạn yêu cầu, tính lại giá, biến thể, phụ phí món, không thu phí giao, địa chỉ, PLZ, mức tối thiểu, dữ liệu sai, phiên bản menu, đơn trùng, khóa giao dịch, tạm dừng, từ chối, chấp nhận, hết hạn, in và khởi động lại |
| Lịch nhận món | 9/9 | SOFORT, GEPLANT, mốc 18:07 cộng 120 phút thành 20:07, ngày mai, giờ nghỉ, Mittagstisch, Feiertage, DST, ngày đóng đặc biệt và thời hạn đặt trước |
| Email | 7/7 | Có hoặc thiếu SMTP, phân biệt đã nhận với đang chờ, không lộ mã hoặc thời gian, lỗi và thử lại, hàng đợi phục hồi sau gián đoạn |
| Bon | 3/3 | HEUTE và NICHT HEUTE!, SOFORT, thoát ký tự HTML, chân trang, địa chỉ theo loại đơn, khổ 58/80 mm |
| Sao lưu và khôi phục | 4/4 | SQLite WAL, ảnh, dữ liệu V1, từ chối bản hỏng hoặc đích đã tồn tại, vô hiệu phiên cũ và chặn phát lại lệnh |
| Print Service | 9/9 | Adapter Windows mô phỏng, yêu cầu HTTPS, máy in offline và kết nối lại, trùng mã, mất xác nhận, hủy, trạng thái không rõ, chia trang và raster thực bằng Chromium |
| Trình duyệt khách | Đạt | 53 món đang bán, trong đó 47 món không ảnh. Bốn PLZ, ba banner, bốn trang thông tin, lọc thực đơn, năm chiều rộng từ 320 đến 1440 px, đặt lấy và giao, thay hình thức nhận, giỏ hàng và gửi lại khi phản hồi mạng bị mất |
| Trình duyệt Admin | Đạt | Đăng nhập và đăng xuất, tạo món, hai giá, thêm và thay ảnh WebP, bỏ ảnh, chọn gợi ý, lưu banner, popup đơn chờ duyệt, nhận đơn, xem nền đen chữ trắng của Bon và hoàn thành đơn. Dữ liệu còn sau lần bật lại |
| Máy chủ HTTPS và Python | Đạt | Máy chủ TLS chạy trên loopback với chứng chỉ ngắn hạn được xác minh. Dùng API và client thực, máy in mô phỏng. Lệnh chờ qua một lần khởi động lại, chuyển tới adapter đúng một lần và không bị in lại ở lần chạy kế tiếp |

Tổng cộng 37 bài Node và 9 bài Python, cộng ba chương trình kiểm thử tích hợp. Lần chạy `npm audit` không báo lỗ hổng đã biết trong cây thư viện đã khóa. Đây là kết quả tại thời điểm kiểm tra. Không thay thế đánh giá bảo mật vận hành.

## Chạy lại

Dùng bản mã mới giải nén, Node 24, Python 3.12 trở lên và OpenSSL. Trên máy Linux chạy QA, cài Pillow và Playwright trong môi trường Python riêng. Cần Chromium có sẵn trong PATH hoặc trình duyệt do Playwright cài. Đặt `CHROMIUM_PATH` khi cần chỉ định tệp thực thi. Giữ cổng localhost 3146 và 3147 trống. Không chạy Python với cờ tối ưu hóa làm tắt assert.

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
python -B test/print_e2e.py
```

Nếu dùng Chromium đi kèm Playwright, có thể xuất đường dẫn trước khi chạy các bài kiểm thử.

```sh
export CHROMIUM_PATH="$(python -c 'from playwright.sync_api import sync_playwright; p=sync_playwright().start(); print(p.chromium.executable_path); p.stop()')"
```

Hai dòng `Interner Fehler Error ERR_SQLITE_ERROR` trong bài thử rollback xuất hiện do test chủ động tạo trigger SQLite từ chối ghi hàng đợi in. Kết quả cần thấy là đơn tự động không bị ghi dở, đơn chờ duyệt vẫn ở đúng trạng thái, và thử lại sau khi gỡ trigger chỉ tạo đúng một lệnh cho mỗi đơn.

## Giới hạn

Chưa xác nhận model máy in, driver, hàng đợi Windows, DPAPI, cơ chế tự khởi động sau đăng nhập, hành vi khi cắt giấy hoặc chất lượng in vật lý. Chưa thử hộp thư SMTP thật, DNS và chứng chỉ trên tên miền thật, hiệu năng máy quầy, Safari, tải cao hoặc các nội dung pháp lý tại Đức. Kiểm thử giao diện trên Chromium ở các chiều rộng mô phỏng. Cần hoàn thành [biên bản tại quán](launch.md) trước mở bán.
