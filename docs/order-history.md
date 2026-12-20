# ASIA MAI V4 · Tra cứu và xóa từng đơn

## Tại quầy

1. Vào **Xem lại tất cả đơn hàng** dưới mục **Đơn hàng**. Trên điện thoại, mở nút ☰ trước.
2. Chọn ngày, tháng và năm trong ô **Ngày** hoặc bấm vào một dòng ngày. Ví dụ **20.12.2026 · 5 đơn** mở danh sách năm đơn còn lưu. Ngày tính theo lúc khách đặt tại Đức, kể cả khi hẹn giao ngày khác. Ô chọn ngày dùng định dạng của thiết bị.
3. Bấm vào đơn để mở chi tiết. Bấm lại ngày hoặc **Tất cả các ngày** để quay lại. Nếu một ngày có trên 40 đơn, bấm nút tải thêm. Có thể chọn trực tiếp cả những ngày cũ hơn 500 đơn gần nhất.
4. Muốn xóa riêng, dùng **thùng rác ở bên phải dòng đơn** hoặc nút **Xóa đơn hàng** trong chi tiết. Đối chiếu mã đơn, khách, giờ đặt và số tiền. Chỉ khi quán có quyền xóa và không còn nghĩa vụ lưu giữ, đánh dấu xác nhận rồi bấm **Xóa vĩnh viễn**. Chọn **Hủy** để giữ nguyên.
5. Không dùng nút **Xóa lịch sử** ở màn hình Đơn hàng để xóa một đơn. Nút đó vẫn áp dụng cho toàn bộ đơn đã hoàn thành và bị từ chối, kể cả ngoài bộ lọc.

Đơn hoàn thành, bị từ chối hoặc đã hủy có thể xóa riêng. Đơn đang chờ, đã nhận nhưng chưa hoàn thành và đặt trước còn hoạt động được bảo vệ. Nếu còn lệnh in hoặc thư đang xử lý, chờ hoàn tất rồi thử lại. Nếu đơn vừa thay đổi, đóng hộp thoại rồi kiểm tra lại đơn.

Thao tác xóa riêng xóa bản ghi đơn và các bản ghi in, thư, đề xuất giờ gắn với đơn đó trong database hiện hành. Chỉ giữ dấu chống gửi và in lặp không chứa nội dung đơn. Không tạo bản sao lưu trữ theo ngày, không tự xóa khi hết ca. Bản sao lưu mã hóa đã tạo vẫn theo thời hạn hiện hành. Bon đã ra giấy và email đã gửi không thể thu hồi. Không dùng rollback phần mềm để khôi phục đơn đã xóa.

## Am Tresen

1. **Alle Bestellungen ansehen** öffnen. Am Handy zuerst auf ☰ tippen.
2. Unter **Datum** das Bestelldatum wählen oder eine Tageszeile öffnen. Es gilt der Eingang der Bestellung in Berliner Ortszeit, auch bei einer Vorbestellung für einen anderen Tag. Mit **Alle Tage** zurück zur Übersicht.
3. Für Details auf die Bestellung tippen. Zum Löschen nur den Papierkorb in der gewünschten Zeile oder **Bestellung löschen** in den Details wählen. Nummer, Name, Uhrzeit und Betrag prüfen. Die Berechtigung nur bestätigen, wenn keine Aufbewahrungspflicht entgegensteht. **Endgültig löschen** entfernt diese Bestellung dauerhaft. **Abbrechen** schließt den Dialog ohne Änderung.
4. Offene Bestellungen sowie laufende Druck- oder Versandaufträge sind geschützt. **Verlauf löschen** bleibt eine Sammelaktion. Bestehende Sicherungen bleiben bis zum Ende der Aufbewahrungsfrist erhalten.

## Cập nhật VPS hiện tại

Chỉ dùng lệnh Termius đi kèm bản tra cứu đơn. Bản nền phải là V4 246c324 đã cập nhật giao diện 30d9d02 và có PRODUCTION_ORDERS=enabled. Không dùng trình nâng cấp từ V3. Chọn thời điểm vắng khách, lưu nội dung đang sửa, chờ máy in và email gửi xong. Không cần khóa hay mở lại production.

- Trình cập nhật kiểm tra mã phiên bản, SHA-256, cấu hình, schema 004, API, HTTPS, Dashboard và bản sao SQLite cùng media mã hóa trước khi chuyển. Mã cũ giữ riêng. Backend khởi động lại ngắn để nạp API mới. PrintService Windows không cần cài lại. Phiên đăng nhập còn hạn và đăng ký máy quầy giữ nguyên.
- Thành công khi thấy **ASIA MAI HISTORY UPDATE OK** hoặc **ALREADY AT TARGET**. Mở lại Dashboard, kiểm tra chuông, máy quầy và máy in. Trạng thái **releaseLocked=false** cho biết VPS vẫn cho phép nhận đơn. Các cờ **accepting** và **preordering** có thể vẫn tắt nếu quán đang tạm dừng. Không thay đổi quyết định của chủ quán.
- Nếu gặp **STOP**, xem nguyên nhân trước khi chạy lại. Nếu kiểm tra sau khi chuyển thất bại, trình cập nhật thử tự quay lại mã cũ. Dòng **RESTORED PREVIOUS RELEASE | LOCAL HEALTH OK** xác nhận đã quay lại. Nếu báo **URGENT**, kiểm tra ngay dịch vụ và liên kết current. Xem nhật ký bằng lệnh `journalctl -u asia-mai-history-3b9fc14 -n 40 --no-pager`. Không đăng nội dung tệp môi trường hay đường dẫn quản trị.
- Nếu cần chủ động quay lại, dùng tệp Rollback của bản tra cứu. Quay lui chỉ thay mã và khởi động lại backend. Cơ sở dữ liệu vẫn giữ trạng thái mới nhất, kể cả đơn đến trong thời gian cập nhật.

## Kiểm thử trước khi bàn giao

- 70 kiểm thử Node và 13 kiểm thử PrintService đạt. Đã kiểm tra tài khoản không có quyền, sai mã đơn, xác nhận hết hiệu lực khi dữ liệu thay đổi, thao tác lặp, đơn còn chờ, lệnh in, email và chống gửi đơn lại sau khi xóa.
- 10 bộ thử tích hợp đạt trên dữ liệu riêng. Đã thử 502 đơn cùng ngày và cả hai lần đổi giờ mùa hè tại Đức. Đã kiểm tra tra cứu, mở chi tiết, hủy xác nhận, xóa riêng, cập nhật số lượng và xóa đơn cuối ngày bằng Chromium và WebKit mô phỏng iPhone 13. Giao diện được kiểm tra từ 320 đến 1366 px.
- Đã diễn tập cục bộ trên Debian 13 với SQLite, Caddy, backup mã hóa, giả lập bộ quản lý dịch vụ và dùng bản tải đã kiểm tra từ GitHub. Thử sai checksum, tác vụ in đang chạy, thiếu backup, lỗi HTTPS sau chuyển mã, tự phục hồi, cập nhật lặp, quay lui và cập nhật lại. Đã đối chiếu dữ liệu mẫu, thiết bị chính, tạm dừng thủ công, hàng đợi và cấu hình trước và sau.
- Chưa chạy bản cập nhật trên VPS thật. Chưa nghiệm thu bằng iPhone, máy quầy và máy in vật lý trong đợt này. Không gửi thư hoặc in Bon thật trong kiểm thử. Không xóa đơn thật để thử giao diện.
