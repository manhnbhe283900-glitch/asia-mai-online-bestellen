# ASIA MAI · Online bestellen

**V4 hiện tại · [Tra cứu ngày đặt và xóa từng đơn](docs/order-history.md)**. Trên VPS đã dùng bản giao diện 30d9d02, chạy khối lệnh Termius kèm bản bàn giao dùng `order-history-update.sh`. Giữ nguyên PRODUCTION_ORDERS=enabled và lựa chọn tạm dừng tại quán.

**Chỉ khi nâng cấp từ V3 · SQLite 004** — [Nâng cấp v3 → v4, cấu hình email, kiểm thử và nghiệm thu tại quán](docs/preorders.md). Gói chạy ứng dụng được ghim ở `246c324`. Chỉ trên VPS còn chạy V3, dùng `preorder-update.sh` sau khi khóa nhận đơn. Kiểm tra `releaseLocked` riêng với `accepting` và `preordering`.

Hệ thống đặt món cho ASIA MAI, Glüsinger Str. 22b, 21217 Seevetal. Trang khách và Bon dùng tiếng Đức. Bảng quản trị hỗ trợ Deutsch và Tiếng Việt, ghi nhớ lựa chọn trên thiết bị. Giờ hoạt động tính theo Europe/Berlin. Giá và phụ phí món lưu bằng cent. Khách trả tiền tại quầy hoặc trả tiền mặt khi nhận hàng. Hệ thống không thu phí giao hàng hay phí dịch vụ.

**Tình trạng bàn giao** — Đã kiểm thử trên máy Cloud với cơ sở dữ liệu tách biệt. Cần duyệt dữ liệu, nội dung pháp lý và thử máy in Windows trước khi nhận đơn thật. [Danh sách kiểm tra tại quán](docs/launch.md) · [Kết quả kiểm thử](docs/tests.md)

## Bản trước · SQLite 003

[Hướng dẫn nâng cấp tại chỗ và quay lại](docs/final-update.md) · [Phiếu xác nhận Impressum và 18 mã](docs/owner-review.md) · [Kiểm thử và giới hạn](docs/tests.md)

Dùng bản Print Service 2.2.0 cùng backend mới. Không chạy cài mới trên VPS của quán. Cả hai bước nâng cấp giữ nguyên khóa nhận đơn. Khi bật email, đơn tự nhận có thư xác nhận, đơn phải duyệt có thư tiếp nhận và thư quyết định. Chỉ in Bon khi đã nhận.

## Máy in tại quầy

**[PrintService 2.3.0 cho Windows, hướng dẫn đo độ trễ COM5](docs/print-vi.md)** · Cập nhật độc lập cho máy đã dùng EXE 2.2.0 và VPS V4. Dừng, đóng, chạy bộ cài cùng tài khoản rồi bấm **Chạy**. Không cài lại VPS. [Deutsch](docs/print.md)

Chép riêng [ASIA-MAI-Print-Setup-x64.exe](windows/ASIA-MAI-Print-Setup-x64.exe) ra USB. Kiểm tra [SHA-256](windows/SHA256SUMS.txt) trước khi chạy. Bộ cài chưa ký số. Máy Windows 10/11 x64 cần Microsoft Edge và driver đồ họa của nhà sản xuất. Nâng cấp từ 2.1 trên cùng tài khoản bằng cách dừng và đóng chương trình, sao lưu dữ liệu rồi cài đè sau khi cập nhật VPS. Bấm **Chạy** để dùng cấu hình cũ. Chỉ khi cài lần đầu mới chọn máy in, điền địa chỉ HTTPS cùng khóa in của quán và bấm **Lưu và chạy**. Chọn **In thử** trong Admin và kiểm tra Bon trên giấy. [Hướng dẫn chi tiết](docs/print-vi.md)

## Triển khai trên VPS

Bản production mặc định khóa nhận đơn cho đến khi chủ quán duyệt mở bán. Trạng thái này độc lập với nút tạm dừng trong Dashboard. [Cài lần đầu trên Debian 13 và cấu hình Netcup](docs/netcup.md) · [Máy chủ, DNS và backup](docs/deploy.md)

## Bắt đầu ca và thử bản cập nhật

Mở **đường dẫn Dashboard riêng** trong cửa sổ riêng, đăng nhập, chọn ngôn ngữ ở góc trên bên phải và bật chuông nếu được yêu cầu. Kiểm tra loa và bốn ô trạng thái. Sau đó mở trang khách. Nếu đã mở sẵn, chờ khoảng 12 giây hoặc tải lại. Khi chưa có trạm nhận đơn, trang vẫn cho xem thực đơn và hiển thị số điện thoại quán.

- Đơn chờ xếp theo thứ tự đến. Chuông lặp trong suốt thời gian còn đơn chờ. Mặc định đơn tới 30 € được tự nhận. Mỗi đơn chỉ có một lệnh in gốc sau khi được nhận.
- Vào **Quản lý thiết bị** trên laptop quầy để đăng ký thiết bị chính. Dashboard gửi tín hiệu 5 giây một lần. Quá 15 giây mất phản hồi, hệ thống ngừng nhận đơn tức thì và dùng email cho đơn đặt trước. PrintService có ngưỡng riêng 30–900 giây, mặc định 120. [Sổ tay trực ca, Windows và xử lý đơn trễ](docs/shift.md)
- **Khi nâng cấp từ SQLite 003**, giữ Print Service 2.2.0, dữ liệu và nhật ký Windows. Trình cập nhật kiểm tra sao lưu, áp dụng migration 004 rồi xác minh cả hai chế độ đặt hàng vẫn khóa. Sau khi chủ quán cho phép mở bán, đặt trước tiếp tục hoạt động khi thiết bị tắt nếu lịch hợp lệ và không tạm dừng thủ công.

## 1. Chạy trên máy cá nhân

Dùng **Node.js 24 LTS** kèm npm. Nếu tải ZIP từ GitHub, giải nén trước. Mở Terminal hoặc PowerShell ngay trong thư mục có `package.json`. Không cần sao chép `.env.example` trước bước tạo mật khẩu.

```sh
npm ci
npm run build
npm run password -- --init
npm start
```

Lệnh khởi tạo tạo riêng tệp `.env` với giá trị băm scrypt cho Admin và một khóa ngẫu nhiên cho máy in. Mật khẩu Admin chỉ hiện một lần trên máy của bạn. Lưu vào trình quản lý mật khẩu. Lệnh từ chối ghi đè nếu đã có `.env`. Mọi lần sau chỉ cần `npm start`. Với máy dùng thử riêng, đặt `HOST=127.0.0.1` trong `.env` để giới hạn truy cập.

**Máy thử không có máy in** — Chỉ trên localhost với dữ liệu thử, khi dịch vụ dừng, để trống giá trị `PRINT_TOKEN=` trong tệp cấu hình riêng và chạy với `NODE_ENV=development`. Mở lại Admin và bật chuông. Chế độ này cho phép thử giao diện với Bon xem trước. Không đưa dữ liệu thử sang hệ thống thật. Khi có khóa máy in, máy chủ sẽ chờ Print Service và máy in xác nhận sẵn sàng. Với `NODE_ENV=production` luôn bắt buộc máy in kể cả khi thiếu khóa.

- [Trang đặt món](http://localhost:3000/) hiển thị giá lấy tại quán và giao hàng. Khách có thể xem menu trước khi chọn hình thức nhận món.
- [Admin](docs/dashboard.md) có đường dẫn riêng. Với máy phát triển, lấy giá trị `ADMIN_PATH` trong `.env` và ghép vào địa chỉ local, cuối cùng thêm dấu `/`. Có thể cài thành cửa sổ độc lập qua menu cài ứng dụng của Chrome hoặc Edge trên localhost hoặc HTTPS.
- [Kiểm tra dịch vụ](http://localhost:3000/api/health) trả về `{"ok":true}` khi truy vấn SQLite thành công.

Khi quên hoặc muốn đổi mật khẩu, chạy `npm run password`, nhập 12–256 ký tự, thay riêng dòng `ADMIN_HASH` trong cấu hình bảo mật rồi khởi động lại. Thay đổi này vô hiệu hóa phiên cũ. Không đặt khóa máy in trùng mật khẩu Admin.

Sau khi sửa frontend chạy lại `npm run build`. Sau **Speichern**, backend áp dụng ngay. Trang khách đồng bộ khoảng 12 giây một lần hoặc khi lấy lại tiêu điểm. Khi cấu hình thay đổi trong lúc khách đang đặt, máy chủ sẽ yêu cầu kiểm tra lại đơn nếu phiên bản dữ liệu không còn khớp.

## 2. Bản đồ dự án

| Đường dẫn | Chức năng |
|---|---|
| `src/Shop.jsx`, `src/Checkout.jsx` | Trang chủ ba banner, danh mục và tìm kiếm, chọn thời gian, cấu hình món, giỏ hàng và thanh toán |
| `src/Admin.jsx`, `src/admin/`, `backend/dashboard.js` | Quản lý đơn, thực đơn, thư viện ảnh, khu vực giao hàng, lịch, email và in |
| `src/times.js`, `src/receipt.js` | Quy tắc giờ Berlin và mẫu Bon nhiệt dùng chung |
| `server.js`, `backend/` | Express, phân quyền, kiểm tra dữ liệu, tính tiền, hàng đợi email và in |
| `migrations/`, `seed/` | Lược đồ SQLite, menu, khu vực, nội dung trang, 20 ảnh WebP và 20 ảnh thu nhỏ |
| `windows/ASIA-MAI-Print-Setup-x64.exe` | [Cài máy quầy từ USB](docs/print-vi.md) trên Windows 10/11 x64. Cần Edge, driver, tên miền HTTPS và khóa riêng. [Đóng gói lại](print-service/installer/README.md) |
| `print-service/` | Chương trình riêng trên Windows, sử dụng máy in đã cài driver |
| `scripts/`, `deploy/`, `test/` | Công cụ cấu hình, sao lưu, mẫu triển khai và kiểm thử |

Bản phát hành gồm mã nguồn và tệp khóa phiên bản thư viện. Máy cài đặt tự tạo `node_modules/`, `dist/`, cơ sở dữ liệu và thông tin xác thực. Không có mật khẩu dùng chung hoặc dữ liệu khách trong bản phát hành.

## 3. Dữ liệu ban đầu

Máy chủ áp dụng các migration đánh số trong một giao dịch. Lần đầu chạy, dữ liệu gốc được nạp vào SQLite. Những lần khởi động tiếp theo giữ chỉnh sửa của quán, không ghi đè menu bằng tệp JSON. Đơn đã lưu giữ nguyên giá, lựa chọn, ghi chú, hình thức nhận, thời điểm gửi và thời điểm nhận. Nếu nâng cấp V1, sao lưu trước. Bảng `orders` cũ được bảo toàn riêng, không hiển thị lại trong hàng đợi `sales` và không tự in lại. Thời hạn dọn tự động chỉ áp dụng cho lệnh in thử. Đơn hoàn thành hoặc từ chối chỉ bị xóa khi quản trị viên chủ động xác nhận. Xem xét riêng thời hạn lưu bảng cũ.

- Menu có 19 nhóm, 64 mục. Có 53 mục đang bật, gồm M1–M6. 11 mục chưa đủ căn cứ xác nhận hai cột giá đang tắt. [Bảng đối chiếu giá và thành phần](docs/menu-check.md)
- Sáu món minh họa dùng ảnh thật. 14 ảnh còn lại có trong **Mediathek → Ohne Zuordnung**. Các món không ảnh vẫn tìm và đặt được. Ảnh tải mới được chuyển sang WebP và chờ gán thủ công. Lệnh tùy chọn `npm run photos -- "/duong-dan/thu-muc-anh"` nhập hàng loạt JPG, PNG, WebP vào thư viện của database đang cấu hình, không gán theo tên tệp.
- Bốn PLZ có 20 khu vực tham khảo. Chín khu vực có mức tối thiểu khớp menu đang bật. [Danh sách và phần cần xác minh](docs/zones.md)

## 4. Vận hành

- [Đầu ca, chuông báo, kết nối và Windows không ngủ](docs/shift.md)
- [Sổ tay Admin bằng tiếng Việt](docs/admin.md)
- [Triển khai HTTPS, tên miền, biến môi trường và dữ liệu lâu dài](docs/deploy.md)
- [Cấu hình SMTP và xử lý lỗi gửi thư](docs/smtp.md)
- [Cài máy in Bon trên Windows và xử lý sự cố bằng tiếng Việt](docs/print-vi.md) · [Deutsch](docs/print.md)
- [Sao lưu, kiểm tra và khôi phục](docs/backup.md)

Khi tạm ngừng nhận đơn, vào **Bestelleinstellungen → Online-Bestellungen pausieren → Speichern**. Đơn cũ vẫn cần xử lý. Trang không có PayPal, theo dõi đơn cho khách, tài khoản khách hay công cụ quảng cáo.

## 5. Kiểm tra trước mỗi lần nâng cấp

```sh
npm run build
npm test
npm audit
```

Dùng các bài kiểm thử trình duyệt và máy in trong [hướng dẫn QA](docs/tests.md) trước khi nâng cấp tại quán. Không nối bộ thử vào máy in hay SMTP đang nhận đơn thật.
