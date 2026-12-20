# ASIA MAI · Sổ tay quản lý cửa hàng

**Đơn đặt trước** · [Đăng ký thiết bị quầy, cấu hình email, đổi giờ lấy món, thanh toán và hủy đơn](preorders.md). Khi Dashboard kết nối lại, danh sách và chuông tự đồng bộ.

## Đầu ca

Đọc [quy trình trực ca, bật chuông, xử lý mất mạng và đơn trễ](shift.md). Các nhãn tiếng Đức bên dưới vẫn có trong chế độ Deutsch. Chọn Tiếng Việt ở góc phải để thao tác bằng tiếng Việt. Đổi ngôn ngữ trong lúc nhập giữ nguyên bản nháp. Nội dung thực đơn, giá, tùy chọn món, ghi chú khách và Bon không bị dịch.

| Deutsch | Tiếng Việt |
|---|---|
| Bestellungen | Đơn hàng |
| Speisekarte | Thực đơn |
| Allergene & Zusatzstoffe | Dị ứng và phụ gia |
| Impressum | Thông tin pháp lý |
| Mediathek | Kho ảnh |
| Website | Trang web |
| Liefergebiete | Khu vực giao hàng |
| Öffnungszeiten | Giờ mở cửa |
| Bestelleinstellungen | Cài đặt nhận đơn |
| Bon-Drucker | Máy in Bon |
| E-Mail | Email |

Mở [địa chỉ quản trị riêng](dashboard.md) trên tên miền HTTPS của nhà hàng, nhập mật khẩu và chọn **Anmelden**. Giữ cửa sổ mở, bật chuông **Ton einschalten**, kiểm tra **Zu prüfen** và **Geplant** rồi in thử ở **Bon-Drucker**. Khóa màn hình khi rời quầy và chọn **Abmelden** cuối ca.

**Cách lưu** — Khi sửa món hoặc danh mục, bấm **Übernehmen** để áp dụng vào bản nháp, sau đó **Speichern** ở góc trên bên phải để lưu lên máy chủ. Các thiết lập khác chỉ cần **Speichern**. Đợi **Änderungen gespeichert** trước khi chuyển trang. **Verwerfen** bỏ thay đổi chưa lưu. Thao tác nhận hoặc từ chối đơn có hiệu lực ngay.

## Tải ảnh thật và gán đúng món

1. Vào **Mediathek → Bilder hochladen**. Chọn một hoặc nhiều ảnh JPG, PNG hoặc WebP, tối đa 20 MB mỗi ảnh. Hệ thống tạo bản WebP và ảnh nhỏ. Giữ ảnh gốc riêng.
2. Chọn **Ohne Zuordnung** để xem ảnh chưa dùng hoặc tìm tên tệp bằng **Dateiname suchen**. Mở ảnh, đối chiếu tên tệp, nguyên liệu, cách chế biến và số phần với menu giấy. **Verwendet für** liệt kê những vị trí đang dùng ảnh.
3. Khi đã khớp mã và tên món, chọn **Artikel auswählen → Bild zuordnen**. Nếu thay ảnh cũ, kiểm tra hình thu nhỏ rồi chọn **Artikelbild ersetzen**. Bấm **Speichern** và kiểm tra trên trang khách.
4. Muốn sửa từ món, vào **Speisekarte** → mở món → **Bild ändern** hoặc **Bild wählen** → chọn ảnh → **Dieses Bild verwenden → Übernehmen → Speichern**. **Entfernen** gỡ ảnh khỏi món, vẫn giữ ảnh trong thư viện.

**Chưa chắc thì bấm Abbrechen và để ảnh chờ duyệt.** Ví dụ, món 25 dùng phi lê gà, món 26 dùng thịt đùi gà. Món 62, 69, 75 và 82 có nhiều biến thể dùng chung một ảnh cho mỗi mã. Hỏi bếp nếu chưa nhận ra biến thể.

## Đổi món gợi ý trên trang chủ

Trong **Website → Startseite → Empfehlungen**, chọn tối đa bốn món theo thứ tự. Có thể chọn món chưa có ảnh. Chọn **Keine** cho cả bốn vị trí để khách xem toàn bộ menu ngay khi mở trang. Kiểm tra lại các lựa chọn khi xóa món hoặc danh mục.

## Chỉnh giá và tùy chọn trong Speisekarte

- Tìm mã rồi mở món. Nhập riêng **Abholpreis** và **Lieferpreis** bằng euro, chẳng hạn `11,90`. Khi hết món, tắt **Aktiv** và lưu.
- Vào **Varianten & Extras → Gruppe hinzufügen**. Mỗi nhóm cho chọn tối đa một mục. Bật **Pflichtauswahl** nếu bắt buộc. **Abholung +** và **Lieferung +** là tiền cộng thêm. Ví dụ, đổi cơm trắng sang mì xào thêm 2 € thì điền `2,00` vào cả hai ô.
- Dùng **+ Kategorie** để thêm nhóm món, **+ Artikel** để thêm món vào nhóm. Xóa nội dung tìm kiếm trước khi kéo thả hoặc dùng mũi tên đổi thứ tự. Xóa danh mục sẽ xóa cả các món trong đó.
- Trước khi mở bán, đối chiếu [bảng giá và các mục cần xác nhận](menu-check.md), điền **Allergene und Zusatzstoffe**. Chỉ bật **Vegan** khi bếp đã xác nhận cả sốt và các nguyên liệu.

## Mã dị ứng và Impressum

Trong **Dị ứng và phụ gia**, xem bảng 1–18, kiểm tra nhãn với bếp rồi sửa tên, thêm mã hoặc đổi thứ tự. Sửa tên có hiệu lực với tất cả món dùng mã đó. Không đổi nghĩa của mã đã dùng. Vào **Thực đơn**, mở món, nhập các số cách nhau bằng dấu cách, bấm **Xong** rồi **Lưu**. Mã lạ bị chặn, mã lặp tự gộp. Ghi chú dị ứng cũ được giữ tới khi nhập mã thay thế. Không hiểu ô trống là món an toàn cho người dị ứng.

Trong **Thông tin pháp lý**, điền các trường bằng tiếng Đức và kiểm tra trên trang khách sau khi lưu. Xem [phiếu xác nhận của chủ quán và bếp](owner-review.md). Nội dung liên hệ dùng chung với thông tin quán. Sửa email hiển thị không thay đổi đăng nhập SMTP.

## Xử lý đơn trong Bestellungen

| Trạng thái | Thao tác tại quầy |
|---|---|
| **Zu prüfen** | Mở đơn, kiểm tra ngày, giờ, địa chỉ giao, món, ghi chú và tổng tiền. Gọi khách nếu cần. **Annehmen** để nhận và tạo lệnh in. **Ablehnen** rồi xác nhận để từ chối. |
| **Angenommen** | Đơn đã nhận. Kiểm tra Bon trước khi báo bếp. Khi đã giao xong hoặc khách lấy xong, chọn **Als erledigt markieren**. |
| **Geplant** | Lọc đơn hẹn còn chờ duyệt hoặc đã nhận. Bon in ngay lúc nhận đơn. Gặp **NICHT HEUTE!** thì kiểm tra ngày gạch chân và để riêng cho đúng ca. |
| **Erledigt** / **Abgelehnt** | Đơn đã hoàn thành hoặc bị từ chối. Tìm lại theo mã đơn hoặc tên trong **Bestellverlauf**. |

Khi thấy **Verbindung unterbrochen**, kiểm tra mạng, đợi kết nối lại rồi bấm **Bestellungen aktualisieren**. Đối chiếu trạng thái trước khi thao tác tiếp.

## Tạm dừng, đặt trước và giao hàng

- **Bestelleinstellungen → Online-Bestellungen pausieren → Speichern** dừng nhận cả đơn mới lẫn đặt trước. Đơn đã nhận vẫn cần xử lý. Tắt công tắc rồi lưu để mở lại.
- Mặc định đơn đến **30,00 €** được tự nhận. Sửa ngưỡng tại **Automatisch annehmen bis einschließlich**. Tắt **Kleine Bestellungen automatisch annehmen** để duyệt tất cả. **Vorbestellungen** cho chỉnh thời gian tối thiểu, bước thời gian và số ngày đặt trước.
- **Öffnungszeiten → Wochenplan** dùng giờ Đức. Nhập hai ca như `12:00-14:30,17:00-21:00` hoặc để trống nếu nghỉ. **Feiertage** tắt suất trưa. **Sondertag hinzufügen** thêm ngày đặc biệt ưu tiên trên lịch tuần. Điền cả ba cột muốn áp dụng ngày đó. Ô trống nghĩa là nghỉ dịch vụ đó. Muốn đóng cả ngày, thêm ngày vào **Betriebsferien & Ruhetage**.
- **Liefergebiete** → mở PLZ hoặc chọn **Neue PLZ**. Thêm khu vực, nhập **Mindestbestellwert** [đã xác minh](zones.md), bật **Gebiet aktiv** và **PLZ aktiv** rồi lưu. Đây là mức đơn tối thiểu. Không cộng phí giao hàng.

## In Bon và xử lý sự cố

Ở **Bon-Drucker**, chọn **Windows-Drucker** hoặc để trống để dùng máy đã chọn tại quầy. Với cấu hình hiện tại của quán, giữ giấy **80 mm**, trái **0 mm**, phải **4 mm**, trên **5 mm**, dưới **5 mm**. Xem [hướng dẫn chỉnh lề Bon](receipt-margins.md). Chọn cỡ chữ, một bản và **Speichern → Testdruck**. Kiểm tra giấy ra thực tế.

| Druckverlauf | Cách xử lý |
|---|---|
| **Wartet** / **In Bearbeitung** | Đang xếp hàng hoặc đã chuyển cho dịch vụ in. Kiểm tra giấy, nguồn, mạng và `Status.cmd` trên Windows. Tránh in thêm trong lúc chờ. |
| **Gedruckt** | Windows đã nhận lệnh. Kiểm tra máy có ra giấy. |
| **Fehler** / **Unklar** | Kiểm tra Bon đã in, `Status.cmd` và hàng đợi Windows. Sau khi xử lý lỗi, nếu chắc chắn thiếu Bon và không còn lệnh chờ, mở đơn → **Nachdrucken** và xác nhận một lần. |

Xem [hướng dẫn máy in](print-vi.md) để hủy lệnh còn chờ trên máy Windows. Khi cần in dự phòng, mở đơn đã nhận → **Bonvorschau → Manuell drucken**. Chỉ in thủ công khi đã chắc chắn không có lệnh chờ. Khi quán đang dùng dịch vụ in, nút in tay bị khóa nếu Bon đã xếp hàng hoặc đã được chuyển cho dịch vụ. Dùng mã đơn đối chiếu để bếp tránh làm hai lần.

## Trang chủ và email

Trong **Website**, đổi logo và liên hệ tại **Restaurant**, sửa ba banner ở **Startseite**, hoàn thiện **Rechtliche Angaben** rồi lưu. Bật **E-Mail → Bestätigung per E-Mail senden** sau khi kỹ thuật viên [cấu hình SMTP](smtp.md) trên máy chủ. Đơn tự nhận có một thư xác nhận. Đơn chờ có thư báo tiếp nhận rồi có thư quyết định khi nhân viên nhận hoặc từ chối. Khi kết quả gửi chưa rõ, kiểm tra hộp thư và báo cáo nhà cung cấp trước khi liên hệ khách. **E-Mail-Fehler** là lỗi gửi thư. Kiểm tra đơn trong **Bestellungen** trước khi liên hệ khách để tránh tạo đơn trùng.

## Cài ứng dụng và xóa đơn

Xem [hướng dẫn Windows, iPhone, Android và xóa lịch sử](dashboard.md). Không xóa nếu còn nghĩa vụ lưu chứng từ. Nút xóa áp dụng cho toàn bộ đơn hoàn thành và từ chối, kể cả đơn ngoài bộ lọc.
