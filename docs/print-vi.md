# ASIA MAI · Cài máy in Bon trên Windows

**Đặt trước · SQLite 004** — Print Service 2.3.0 tương thích với VPS hiện tại. Khi máy sẵn sàng, các đơn đặt trước còn hạn đã được nhận sẽ in ngay từ hàng đợi, kể cả khi Dashboard đóng. Kiểm tra dòng **VORBESTELLUNG**, ngày, giờ và hình thức nhận. Tách Bon theo ca. Khi quá hạn hoặc chưa rõ đã ra giấy, kiểm tra từng lệnh theo mục 4. [Kịch bản thử tại quán](preorders.md)

Dành cho người cài máy tại quán và nhân viên trực quầy. [Bản tiếng Đức](print.md) · [Đầu ca và xử lý đơn trễ](shift.md) · [Nghiệm thu trên thiết bị thật](launch.md)

## Cập nhật PrintService 2.3.0 · Epson TM-m30III qua Bluetooth COM5

Bản này chỉ thay phần mềm máy quầy, tương thích giao thức 3 của VPS V4 hiện có. Không đổi cấu hình nhận đơn, khổ giấy, lề, số bản, driver Epson, COM5 hay khóa in. Không cần cập nhật VPS. Cài vào lúc ít khách vì trong lúc dừng dịch vụ, trạng thái máy in có thể tạm thời mất kết nối.

1. Kiểm tra Dashboard và hàng đợi Windows. Đợi lệnh in hiện tại hoàn tất, đối chiếu giấy nếu có kết quả chưa rõ. Trong **ASIA MAI Print**, bấm **Dừng**, đợi báo đã dừng, rồi **Đóng**. Không gỡ bản cũ hoặc xóa hàng đợi.
2. Đăng nhập đúng tài khoản Windows đang in. Khi cài đè bản EXE có cấu hình cũ, bộ cài kiểm tra dịch vụ đã dừng rồi tự sao lưu cấu hình được bảo vệ bằng DPAPI, tệp hàng đợi và mã Python vào thư mục riêng trong `%LOCALAPPDATA%\AsiaMaiPrint-Backups`. Nếu kiểm tra sao lưu thất bại, cài đặt dừng trước khi thay mã. Với bản chạy từ source, tự sao chép thư mục `%LOCALAPPDATA%\AsiaMaiPrint` khi đã dừng. Bảo vệ và quản lý thời hạn bản sao như dữ liệu nhà hàng. Không gửi các tệp này qua chat.
3. Chạy bộ cài 2.3.0 ngay trên bản cũ. Mở **ASIA MAI Print**, bấm **Chạy** để dùng lại cấu hình. Không cần bấm **Lưu và chạy** hoặc nhập lại khóa. Nếu mất cấu hình, kiểm tra tài khoản trước. Chờ trạng thái sẵn sàng.
4. Vào **Máy in Bon → In thử** một lần, đo từ lúc nhấn đến khi giấy bắt đầu nhả. Chờ in xong, thử thêm một Bon ngay sau đó rồi thử lại sau 5 phút để máy nghỉ. Chỉ thử với Bon thử nghiệm. Không nhấn in lại đơn của khách để đo. Kiểm tra lề, chữ, số bản, cắt giấy, chuông và kết nối.
5. Nếu cần quay lại 2.2.0, dừng và đóng như trên, dùng bộ cài 2.2.0 trên cùng tài khoản, giữ nguyên dữ liệu hiện tại rồi bấm **Chạy**. Không khôi phục tệp queue cũ đè lên tệp mới, để tránh phát lại lệnh.

### Tìm nguyên nhân nếu giấy vẫn nhả chậm

- Chạy tệp **ASIA-MAI-COM5-Check.cmd** trên cùng tài khoản để xem thông tin driver và 10 dòng thời gian gần nhất. Công cụ chỉ đọc, không mở cổng COM, không gửi Bon, không sửa máy in. Đọc trực tiếp bằng Win+R và nhập `%LOCALAPPDATA%\AsiaMaiPrint\timing.log` nếu Windows không cho chạy tệp CMD. Chỉ chia sẻ các dòng thời gian cần chẩn đoán.
- Đơn tự in, **In lại** và **In thử** đi qua PrintService. **Xem trước Bon → In thủ công** gọi hộp thoại in của trình duyệt, bỏ qua hàng đợi của dịch vụ. Đo từ khi xác nhận trong hộp thoại. Nếu cả đường này và trang thử Windows đều chậm, ưu tiên kiểm tra Windows, driver và Bluetooth.
- Các số đo dùng mili giây. **queueMs** từ lúc tạo lệnh đến khi backend bắt đầu lấy Bon. **composeMs** dựng HTML. **claimMs** nhận lệnh qua mạng. **claimToSpoolMs** từ bắt đầu lấy lệnh đến ngay trước StartDoc, chỉ có cho lệnh mới. **rasterTotalMs** gồm Edge và dựng ảnh. **statusMs** đọc máy in. **dcMs** mở driver. **allowedMs** xác nhận lại quyền in lệnh này. **probeStatusMs**, **probeDcMs** và **healthMs** thuộc lần kiểm tra máy gần nhất, có thể đã diễn ra từ trước. **startDocMs**, **drawMs**, **endDocMs** nằm trong **windowsMs**. **spoolId** là mã lệnh Windows. **ackMs** xác nhận sau khi giao lệnh. Các số trùng thời gian, không cộng tất cả. Dòng **slowCycleMs** báo vòng kiểm tra chậm. **resumed** là lệnh đã có trong hàng đợi cục bộ.
- Nếu **queueMs** cao, xem **pollMs**, **healthMs**, lỗi kết nối và các Bon xếp trước. Nếu **statusMs**, **dcMs** hoặc **windowsMs** cao, kiểm tra driver và spooler. Nếu phần mềm giao lệnh rất nhanh nhưng giấy ra trễ, cần đo riêng phần sau spooler. Windows nhận lệnh chưa chứng minh Bon đã ra giấy.
- Trong Windows mở **Printers & scanners → Epson TM-m30III → Printer properties → Print Test Page**. Nếu cũng chậm, kiểm tra **Ports** đúng COM5 và **Advanced** đang dùng spooler. Nếu đang chọn đợi toàn bộ tài liệu, ghi lại cài đặt cũ, thử **Start printing immediately** khi hàng đợi trống rồi so sánh. Không chọn in trực tiếp bỏ qua spooler, không tắt theo dõi lỗi, không xóa hàng đợi. Nếu chỉ Bon đầu chậm sau khi để máy nghỉ, đối chiếu thời gian kết nối lại Bluetooth. Ghi lại phiên bản Epson APD trước khi cân nhắc cập nhật từ Epson cho đúng model và Windows. Nếu có thể thử USB tạm thời, dùng trang thử Windows và so sánh trên cùng máy. Giữ nguyên COM5 đang chạy cho đến khi xác định được nguyên nhân.

## 1. Cài từ USB trên Windows 10 hoặc 11 x64

1. **Chỉ cần chép tệp** `windows\ASIA-MAI-Print-Setup-x64.exe` từ gói bàn giao ra USB. Bộ cài đã kèm Python và các thư viện. Máy quầy cần có Microsoft Edge, driver của máy in và Internet để kết nối với quán. Không mang khóa bí mật trong USB.
2. Đăng nhập Windows bằng tài khoản nhân viên sẽ dùng mỗi ngày. Cài driver và **in một trang thử từ Windows**. Với máy LAN hoặc Wi-Fi, thêm máy in theo địa chỉ TCP/IP trong Windows. Chọn driver đồ họa của nhà sản xuất, giấy cuộn 80 mm tại quán, chiều dọc, một bản và cắt giấy cuối tài liệu nếu có. Tránh chọn PDF, Fax hoặc Generic/Text Only. Máy chỉ hỗ trợ ESC/POS thô cần bộ chuyển đổi riêng.
3. Nhấp đúp bộ cài. Giữ chọn **Mở cài đặt máy in** ở trang cuối. Cũng có thể mở **ASIA MAI Print** từ Desktop hay Start sau khi rút USB. Chọn máy in đúng tên. Nếu chưa thấy, bấm **Tải lại** sau khi cài driver.
4. Nhập địa chỉ HTTPS gốc của quán, không thêm `/admin` hoặc đường dẫn. Dán khóa `PRINT_TOKEN` của đúng máy chủ vào ô thứ ba. Người quản trị lấy khóa từ nơi lưu cấu hình bảo mật. Khóa này khác mật khẩu Admin. Không nối máy in thật với link Cloud preview.
5. Giữ dấu chọn **Tự chạy khi đăng nhập Windows**, bấm **Lưu và chạy**. Chờ báo đã lưu. Vào **Admin → Máy in Bon**, để tên máy trống để dùng máy vừa chọn hoặc chọn đúng tên. Đặt cùng khổ giấy với driver, chọn một bản, **Lưu → In thử**. Kiểm tra đầu Bon đen chữ trắng, tiếng Đức, dấu €, lề, số bản và cắt giấy. Xác nhận với bếp trước khi mở nhận đơn.
6. **Đóng** cửa sổ cài đặt vẫn để chương trình chạy nền. Sau khi bật máy cần đăng nhập Windows. Giữ Dashboard mở và bật tiếng. Mỗi quán chỉ chạy một Print Service. Xem **Lịch sử in** trong cửa sổ này và đối chiếu với tình trạng trong Admin.

**Khi cần đổi máy in hoặc khóa** hãy tạm ngừng nhận đơn và kiểm tra hàng đợi. Chọn **Dừng**, đợi báo đã dừng rồi cập nhật và bấm **Lưu và chạy**. Chỉ để trống khóa nếu giữ nguyên website và khóa cũ. **Chạy** dùng lại thiết lập đã lưu. Khi cập nhật phần mềm, dừng dịch vụ, đóng cửa sổ cài đặt, chạy bộ cài mới rồi mở và bấm **Chạy** để dùng lại cấu hình. Gỡ trong Windows → Ứng dụng → ASIA MAI Print Service. Thư mục chương trình là `%LOCALAPPDATA%\Programs\AsiaMaiPrint`. Gỡ cài đặt vẫn giữ cấu hình được mã hóa và lịch sử riêng tại `%LOCALAPPDATA%\AsiaMaiPrint` để tránh phát lại lệnh. Khi bỏ máy, thu hồi khóa phía máy chủ và xử lý dữ liệu cũ theo quy định của quán.

**Bảo mật bộ cài.** Tệp chưa ký số nên SmartScreen có thể cảnh báo. Kiểm tra nguồn và đối chiếu mã SHA-256 với bản bàn giao. Trong thư mục chứa tệp, dùng PowerShell chạy `Get-FileHash .\ASIA-MAI-Print-Setup-x64.exe -Algorithm SHA256`. Nếu mã khác hoặc chính sách Windows chặn, ngừng cài và liên hệ người quản trị. Giữ nguyên tính năng bảo vệ Windows.

## 2. Cài từ mã nguồn nếu không dùng bộ EXE

Bỏ qua toàn bộ mục này nếu đã cài từ USB. Hai cách cài dùng chung cấu hình và sổ lệnh in.

### Chuẩn bị

- Dùng máy Windows 10 hoặc 11 có Microsoft Edge, Python 3.12 hoặc 3.13 bản 64 bit, trình khởi chạy `py` và pip. Kiểm tra bằng `py -3 --version`. Máy cần Internet khi cài và kết nối HTTPS đến website khi hoạt động.
- Đăng nhập bằng tài khoản Windows nhân viên sẽ dùng mỗi ngày. Chép nguyên thư mục `print-service` từ ZIP vào vị trí cố định mà chỉ nhân viên được phép sửa. Giải nén trước khi chạy. Không xóa hay đổi tên thư mục sau khi bật tự khởi động.
- Cài driver máy in của nhà sản xuất. Máy USB, LAN hoặc Wi-Fi cần hiện trong **Printers & scanners** và in được trang thử Windows. Chọn máy in đồ họa Windows. Máy chỉ hỗ trợ lệnh ESC/POS thô sẽ cần bộ chuyển đổi riêng. Tránh chọn PDF, Fax hoặc Generic/Text Only.
- Tại quán chọn 80 mm, chiều dọc, giấy cuộn đủ dài và cắt giấy cuối tài liệu nếu máy hỗ trợ. Trong [Máy in Bon](receipt-margins.md), giữ lề trái 0 mm và lề phải 4 mm như tại quán. Hai lề trên và dưới mặc định 5 mm, có thể chỉnh riêng. Vùng in thực tế phụ thuộc Epson và driver. Không cộng lại lề trong driver. Để một bản trong driver để số bản không bị nhân đôi.
- Với máy mạng, thêm máy bằng địa chỉ TCP/IP trong Windows. Nếu cần, sau khi cài thư viện bằng `Einrichten.cmd`, dùng `Netzwerk.cmd` với quyền quản lý máy in, nhập IPv4 nội bộ của máy, chọn driver đã cài, kiểm tra lại rồi nhập `JA`. Chạy lại bước thiết lập sau khi máy in xuất hiện.
- Lấy địa chỉ HTTPS gốc của hệ thống thử hoặc chính thức và khóa `PRINT_TOKEN` của đúng máy chủ. Người quản trị lấy khóa từ nơi lưu cấu hình bảo mật. Khóa này khác mật khẩu Admin. Không dùng link Cloud preview để nối máy in thật.

### Ghép máy Windows với website

1. Mở **Einrichten.cmd**. Lần đầu chương trình tạo môi trường Python riêng bên trong `%LOCALAPPDATA%\AsiaMaiPrint` và cài các thư viện. Đợi đến khi hiện danh sách máy in.
2. Tại **Nummer des Bondruckers**, nhập số đứng trước tên máy in Bon. Nên đối chiếu bằng trang thử ở Windows nếu có hai máy gần giống nhau.
3. Tại **HTTPS-Adresse des Restaurants**, nhập địa chỉ website bắt đầu bằng `https://`, không thêm `/admin`, đường dẫn hoặc tham số. Tại **Druckschlüssel**, dán khóa của máy chủ. Màn hình không hiện ký tự khi nhập khóa. Thiết lập chỉ kiểm tra kết nối, không lấy đơn để in.
4. Tại **Mit Windows-Anmeldung starten? [J/n]**, nhấn Enter để tự chạy sau mỗi lần đăng nhập Windows. Chờ **Gespeichert**. Nếu thiết lập thất bại, kiểm tra URL, chứng chỉ, mạng, khóa và tên máy rồi chạy lại.
5. Mở **Starten.cmd** một lần và giữ cửa sổ đó mở. Từ lần đăng nhập sau, nếu đã chọn tự chạy, chương trình sẽ chạy nền. Chỉ chạy một dịch vụ cho nhà hàng. Dịch vụ độc lập với trình duyệt nhưng cần phiên Windows đang đăng nhập.
6. Vào **Admin → Máy in Bon**. Chọn đúng tên máy hoặc để trống để dùng máy đã chọn tại quầy. Đặt khổ giấy trùng driver, một bản, rồi chọn **Lưu → In thử**. Kiểm tra Bon giấy có chữ Đức, dấu € và đầu Bon đen chữ trắng, không cắt mất dòng và không ra thêm tờ. In thử không tạo đơn bán hàng.

## 3. Các tệp nhân viên cần biết

Với bản EXE, vào Start → ASIA MAI để mở **Status**, **Beenden** hoặc **Abbrechen**. Dùng nút **Chạy** và **Lưu và chạy** thay cho hai tệp chỉ có trong mã nguồn.

| Tệp | Công dụng |
|---|---|
| `Status.cmd` | Xem giờ liên lạc gần nhất và tối đa 25 lệnh gần đây. Đối chiếu **mã lệnh in** với lịch sử in trong Admin. Mã lệnh in có thể khác mã đơn. |
| `Starten.cmd` (mã nguồn) | Khởi động khi dịch vụ chưa chạy. Thông báo **Druckdienst läuft bereits** nghĩa là đã có một tiến trình. |
| `Beenden.cmd` | Dừng dịch vụ sau yêu cầu đang chạy. Dùng trước khi nâng cấp hoặc đổi cấu hình. Kiểm tra **Beendet** trong trạng thái. |
| `Abbrechen.cmd` | Chỉ hủy lệnh đang chờ trên máy quầy. Nhập mã lệnh in, kiểm tra rồi gõ **JA**. Không thể thu hồi lệnh đã chuyển cho Windows. Không hủy đơn của khách. |
| `Einrichten.cmd` (mã nguồn) | Chọn lại máy, thay địa chỉ hoặc khóa, đổi chế độ tự chạy. Trả lời **n** ở câu hỏi tự chạy để tắt chế độ đó. |

## 4. Có đơn nhưng chưa thấy Bon

1. Kiểm tra đơn đã được nhận chưa. Đơn **Chờ xác nhận** chỉ có Bon sau khi chọn **Nhận đơn**. Đơn bị từ chối sẽ không có Bon. Đơn hẹn giờ được gửi in ngay khi nhận, cần đọc kỹ ngày ghi trên giấy.
2. Kiểm tra **Máy in Bon → Lịch sử in**, `Status.cmd`, hàng đợi Windows, đèn nguồn và giấy. Nếu báo **Mất kết nối**, kiểm tra tài khoản Windows, Internet, máy in đang chọn và driver. Dịch vụ thử kết nối lại với khoảng chờ tăng dần tới 60 giây. Không mở nhiều bản.
3. **Đã gửi in / An Windows übergeben** nghĩa là Windows nhận lệnh. Có thể giấy chưa ra nếu máy đang tắt, kẹt giấy hoặc hàng đợi bị tạm dừng. Kiểm tra bếp trước khi in lại. Nếu thấy **Chưa rõ / Ausgabe unklar**, dừng và đối chiếu từng lệnh.
4. Đơn trễ hoặc lệnh cũ bị giữ phải được kiểm tra riêng. Xác nhận với bếp, kiểm tra giờ nhận và liên hệ khách khi cần. Chỉ chọn **Cho phép in Bon này** cho Bon còn thiếu. Nếu dịch vụ đã nhận lệnh mà mất phản hồi, sau 15 phút không được gia hạn hoặc xác nhận, máy chủ đánh dấu chưa rõ. Tránh gửi lệnh thứ hai trong thời gian chờ.
5. Chỉ khi đã chắc chắn thiếu Bon và không còn lệnh đang xử lý mới chọn **In lại**. Nếu cần in tay, dùng **Xem trước Bon → In thủ công**, bật in nền, bỏ đầu chân trang, đặt tỷ lệ 100% và kiểm tra bản xem trước. In tay không tự xóa hàng đợi Windows.

## 5. Đầu ca, nâng cấp và thay máy

- Sau khi bật máy phải đăng nhập Windows. Mở `Status.cmd`, thử chuông từ trong bếp, xác nhận Admin đang kết nối và máy in sẵn sàng. Để màn hình tắt được nhưng ngăn máy tự Sleep hoặc Hibernate theo [hướng dẫn nguồn điện](shift.md). Tắt trình duyệt không dừng Print Service. Việc nhận thêm đơn vẫn cần Admin có chuông hoạt động.
- Trước khi thay máy hoặc nâng cấp, tạm dừng nhận đơn, kiểm tra lệnh tồn, lưu bản sao dữ liệu máy chủ, dừng dịch vụ rồi thay mã chương trình. Giữ nguyên thư mục `%LOCALAPPDATA%\AsiaMaiPrint`. Nhật ký tại đây giúp nhận biết lệnh cũ. Không xóa nhật ký để xử lý lỗi.
- Khóa và dữ liệu Bon chờ được bảo vệ bằng DPAPI của tài khoản Windows. Nếu đổi tài khoản, máy tính hoặc tên miền, đối chiếu lịch sử và các mã lệnh trước, dừng máy cũ rồi ghép máy mới. Không chép cấu hình bí mật sang GitHub hoặc ZIP bàn giao.
- Nếu in được trang thử Windows nhưng Bon sai hoặc không ra, ghi lại model máy, phiên bản driver, loại kết nối, khổ giấy, thời điểm và mã lệnh. Không gửi khóa, nội dung đơn, số điện thoại hoặc ảnh chứa địa chỉ khách khi nhờ hỗ trợ.
