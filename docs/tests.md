# ASIA MAI · Báo cáo kiểm thử ngày 19.12.2026

> Báo cáo cũ của bản 003. Xem [bản 004, hướng dẫn nâng cấp và kết quả kiểm thử mới](preorders.md). Các trạng thái production bên dưới chỉ phản ánh lần bàn giao cũ.

**Ứng dụng 45d569d · Print Service 2.2.0 x64 · Chưa triển khai lên máy quán.** Tải gói ứng dụng ghim trên GitHub, cài thư viện theo tệp khóa và dựng lại trên Linux với Node 24, SQLite, Python và Chromium. Dùng database riêng, dữ liệu tổng hợp và máy chủ thư thử trên chính máy kiểm thử. Không lấy bản sao dữ liệu thật, không gửi đơn hoặc email ra ngoài, không tác động máy in quán.

## Đã kiểm thử tự động

| Nhóm | Kết quả | Phạm vi |
|---|---:|---|
| API, đơn, bảo mật | 32/32 | Cookie, CSRF, giới hạn yêu cầu, tính lại giá, chọn món, PLZ, địa chỉ, đặt trước, nhiều yêu cầu cùng lúc, xóa thủ công, ngưỡng, hai phiên quản trị, báo trễ, khóa production, phục hồi đơn và lệnh in |
| Lịch nhận món | 9/9 | SOFORT, ngày mai, giờ Berlin, hai ca, suất trưa, ngày nghỉ, đổi giờ mùa hè |
| Email | 9/9 | Mẫu tiếng Đức, nội dung, trả lời, bốn tổ hợp giao/lấy và ngay/hẹn, địa chỉ, từ chối, retry, timeout sau DATA, chống gửi lại |
| Bon | 3/3 | HEUTE, NICHT HEUTE!, SOFORT, địa chỉ, ký tự đặc biệt, nhiều dòng và chân trang |
| Sao lưu và khôi phục | 4/4 | SQLite WAL, ảnh, bản cũ, dữ liệu hỏng, bảo vệ khi phục hồi |
| Chuyển phiên bản | 1/1 | Từ v2 tùy chỉnh sang v3, bật lại, đổi dữ liệu, quay về v2 rồi lên lại v3, giữ menu, giá, ngưỡng, ghi chú cũ, ảnh, vùng giao hàng và hàng đợi |
| Print Service | 13/13 | GDI mô phỏng, raster Chromium, lề tuyệt đối, máy in báo lỗi và phục hồi, mất kết nối, mất xác nhận, không phát lại lệnh chưa rõ |

Tổng **58/58 Node và 13/13 Python**. Lần chạy `npm audit --omit=dev --audit-level=high` báo 0 lỗ hổng đã biết trong thư viện chạy production tại thời điểm kiểm tra.

### Bảy chương trình tích hợp đều đạt

| Tệp trong test/ | Kết quả quan sát |
|---|---|
| e2e.py | Menu mẫu 53 món đang bán, 47 món không ảnh. Năm kích thước 320–1440 px, lấy và giao, thay hình thức, PLZ, ghi chú, phụ phí, mất phản hồi, lưu lại sau khởi động |
| admin_e2e.py | Thư viện ảnh, sửa giá, banner, nhận và hoàn thành đơn, xem Bon, hủy và xác nhận xóa thủ công, đăng xuất, lưu qua lần khởi động lại |
| final_e2e.py | Hai ngôn ngữ, bảng mã và bảo vệ mã đang dùng, Impressum, ngưỡng, xem trước 23 + 53 + 4, giá hai màu và biến thể. Trang khách chỉ hiện tên chất theo mã |
| shift_e2e.py | Hai phiên độc lập ở kích thước laptop và điện thoại, SSE, huy hiệu và chuông lặp qua đổi trang, đóng popup, mất mạng, từ chối và nhận từng đơn, phiên hết hạn |
| private_dashboard_e2e.py | Địa chỉ riêng, /admin trả 404, không tiết lộ đường dẫn ra trang khách, PWA, icon, giao diện xóa lịch sử trên điện thoại mô phỏng |
| smtp_e2e.py | Node gửi qua STARTTLS và AUTH tới máy nhận cục bộ. Ba đơn cho năm email riêng biệt có văn bản, HTML và logo, hai Bon gốc. Chạy lại backend không gửi trùng |
| print_e2e.py | TLS loopback có xác minh chứng chỉ, đơn giao hẹn trong ngày, khởi động lại client, Chromium dựng Bon, thay máy in bằng bộ ghi nhận. Chạy bổ sung ba Bon lấy ngay liên tiếp, mỗi mã đến bộ ghi nhận đúng một lần |

### Nghiệp vụ đơn và thư

Với ngưỡng thử 30,00 €, đơn 29,99 € và 30,00 € được nhận ngay, mỗi đơn có một lệnh in và thư xác nhận khi bật email. Đơn 30,01 € và 50 € chờ duyệt, có thư tiếp nhận, chưa có Bon. Khi hai phiên cùng nhận, chỉ một quyết định được ghi. Nhận tạo Bon và thư xác nhận. Từ chối chỉ có thư từ chối. Đổi ngưỡng không xét lại đơn cũ. Đơn ngày mai vẫn in khi nhận và hiện NICHT HEUTE!

SMTP chậm không giữ giao dịch của đơn. Mất kết nối sau DATA hoặc khởi động lại giữa lần gửi khiến kết quả chưa rõ được giữ để đối chiếu. Không tự gửi lại trường hợp đó. Kiểm tra nhà cung cấp trước khi liên hệ khách. Máy in lỗi sau khi nhận đơn không ngăn xử lý thư. Không thể suy ra giấy đã ra từ trạng thái Windows hoặc thư vào Inbox từ phản hồi SMTP.

## In Bon và nâng cấp trên môi trường mô phỏng

- Ở 203 dpi, khổ giả lập 640 điểm, vùng in 576 điểm, mép driver 32 điểm, điểm bắt đầu nội dung là 184 tính từ mép giấy. Tọa độ gửi GDI là 152. Bề rộng 423 điểm tương đương 52,93 mm. Kiểm tra cả nền đen và nội dung dài. Không cộng lặp lề driver. Không đổi APD 6 sang 58 mm.
- Bản cũ gộp lỗi truy cập driver, cờ trạng thái Windows và kiểm tra vùng in vào cùng một cảnh báo. Khi Dashboard để 80 mm, chiều rộng khả dụng dưới 67 mm có thể làm kiểm tra cũ báo lỗi. Chưa có số liệu driver ở lần lỗi thật. Bản mới tách lỗi, kiểm tra lại trước khi chuyển cho Windows và giữ lệnh chưa rõ để nhân viên đối chiếu.
- Bốn Bon dài thử với Chromium trên Linux có thời gian khởi động lần đầu 957 ms, ba lần sau dùng lại tiến trình. Dựng hình từng Bon 951–1.266 ms. Ở bài thử riêng gửi liên tiếp ba Bon, HTTP cục bộ mất 6, 5 và 8 ms. Thời gian từ lúc tạo tới khi nhận việc lần lượt 1.023, 2.830 và 4.866 ms. Dựng hình mất 874, 1.081 và 610 ms. Các lệnh sau chờ lệnh trước. Đây là số liệu một lượt chạy, chưa tính VPS, Windows, ổ HDD hay Bluetooth thực tế.
- Chu kỳ chờ khi rảnh khoảng 1 giây. Xem [hướng dẫn đo từng bước](print-vi.md) để lấy thời gian ghi lệnh trên VPS, polling, nhận lệnh, khởi động Edge, dựng, gửi vào Windows và thời gian thực tới khi giấy chạy. **Mục tiêu 2–5 giây chưa được xác minh trên máy quán.**
- Chạy bộ cài 2.1 rồi nâng cấp tại chỗ bằng [EXE 2.2.0](../windows/ASIA-MAI-Print-Setup-x64.exe) trong Wine x64. So khớp từng byte tệp cấu hình DPAPI với khóa thử và nhật ký SQLite có lệnh đã in, chờ và đang xử lý. Kiểm tra đọc lại máy in, URL, khóa, tự chạy và trạng thái lệnh. Thử GDI trong bộ nhớ. Bộ cài chưa ký Authenticode. Wine không xác nhận SmartScreen hoặc DPAPI trên Windows thật.
- Diễn tập trong Debian 13 cách ly, HTTPS bằng Caddy và CA nội bộ, SQLite, bản sao mã hóa age và tiến trình Node thật. Trình quản lý systemd được mô phỏng. Tạo lỗi ngay sau migration để kiểm tra tự quay lại, nâng cấp thành công, chạy lại không làm trùng, rollback thủ công rồi nâng lại. Mã băm hai tệp cấu hình thử giữ nguyên và khóa nhận đơn luôn bật. Không chạy lệnh cập nhật hay backup trên VPS thật.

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

Dùng bản mã mới giải nén, Node 24, Python 3.12 trở lên và OpenSSL. Trên máy Linux chạy QA, cài Pillow và Playwright trong môi trường Python riêng. Cần Chromium có sẵn trong PATH hoặc trình duyệt do Playwright cài. Đặt `CHROMIUM_PATH` khi cần chỉ định tệp thực thi. Giữ cổng localhost 3146, 3147, 3148, 3151, 3152 và 3153 trống. Không chạy Python với cờ tối ưu hóa làm tắt assert.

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
python -B test/private_dashboard_e2e.py
python -B test/final_e2e.py
python -B test/smtp_e2e.py
```

Nếu dùng Chromium đi kèm Playwright, có thể xuất đường dẫn trước khi chạy các bài kiểm thử.

```sh
export CHROMIUM_PATH="$(python -c 'from playwright.sync_api import sync_playwright; p=sync_playwright().start(); print(p.chromium.executable_path); p.stop()')"
```

Hai dòng `Interner Fehler Error ERR_SQLITE_ERROR` trong bài thử rollback xuất hiện do test chủ động tạo trigger SQLite từ chối ghi hàng đợi in. Kết quả cần thấy là đơn tự động không bị ghi dở, đơn chờ duyệt vẫn ở đúng trạng thái, và thử lại sau khi gỡ trigger chỉ tạo đúng một lệnh cho mỗi đơn.

## Cần nghiệm thu thật

Quán đã báo in được Bon ở bản trước và nhận được email SMTP thử trong Inbox của Netcup. Chưa thử quy trình đơn mới với hộp thư bên ngoài. Chưa thử 2.2.0 trên laptop quầy, Epson TM-m30III, Bluetooth, APD 6, hết giấy, cắt giấy, âm lượng, màn hình tắt, tự chạy sau đăng nhập, điện thoại thật hoặc reboot VPS thực. Đối chiếu [checklist bàn giao](final-update.md), [phiếu chủ quán và bếp](owner-review.md) và [biên bản tại quán](launch.md). Giữ khóa nhận đơn trong khi chờ nghiệm thu.
