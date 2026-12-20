# ASIA MAI · Chỉnh lề Bon trên Epson TM-m30III

## Dành cho nhân viên

1. Tải lại Dashboard, mở **Máy in Bon**. Giữ nguyên máy in và khổ giấy 80 mm.
2. Kiểm tra bốn ô theo bảng. Cấu hình riêng của quán đã lưu được ưu tiên.
3. Mở **Xem trước Bon** sau khi chỉnh. Nhấn **Lưu** nếu có thay đổi, rồi **In thử** một lần khi máy sẵn sàng. Không dùng đơn thật để thử.
4. Kiểm tra dòng cuối còn nguyên và có giấy trắng trước vết cắt. Nếu cần thêm giấy trắng, tăng **Lề dưới** từng 1 mm. Không cộng lề trong driver. Nếu khoảng trắng biến mất, kiểm tra tùy chọn cắt bỏ vùng trắng hoặc tiết kiệm giấy trên Epson.

| Cột trái | Cột phải |
| --- | --- |
| Lề trái / Linker Rand · 0 mm | Lề phải / Rechter Rand · 4 mm |
| Lề trên / Oberer Rand · 5 mm | Lề dưới / Unterer Rand · 5 mm |

Mỗi ô nhận 0–30 mm, bước 0,1 mm. Cần còn ít nhất 32 mm cho nội dung sau khi trừ trái và phải. Khổ 80 mm với lề 0 và 4 mm cho bố cục rộng 76 mm. Vùng in của máy có thể hẹp hơn. Khoảng chạy giấy cơ học tới dao cắt phụ thuộc máy và driver. Giá trị 0 bỏ khoảng trắng do mẫu Bon thêm vào.

**Deutsch für die Schicht**
Dashboard neu laden und **Bon-Drucker** öffnen. Bei 80 mm Papier die vier Ränder oben prüfen. Pro Rand sind 0 bis 30 mm erlaubt. Mindestens 32 mm Druckbreite müssen übrig bleiben. Nach einer Änderung **Speichern**, dann einmal **Testdruck** wählen. Die letzte Zeile und den Abstand zum Schnitt prüfen. Für mehr Papier am Ende den **unteren Rand** schrittweise um 1 mm erhöhen. Im Treiber keinen zusätzlichen Rand einstellen.

## Dành cho quản trị viên

- Dùng lệnh Update trong Termius với quyền root khi không in hoặc gửi thư. Áp dụng cho bản bàn giao `b8fa644` với `PRODUCTION_ORDERS=enabled`. Script kiểm tra SHA-256, phiên bản và trạng thái dịch vụ. Nếu xuất hiện `STOP`, xem nguyên nhân trước khi thử lại. Không ép chuyển phiên bản.
- Trước khi chuyển bản, script kiểm tra bản sao lưu mã hóa dữ liệu ở `/var/lib/asia-mai-backups` và mã nguồn cùng cấu hình ở `/srv/asia-mai/release-backups`. Backend khởi động lại ngắn. Kiểm tra `ASIA MAI BON MARGINS UPDATE OK` và `HEALTH OK`. Nếu thấy `CHECK DASHBOARD`, kiểm tra trạng thái tiếp nhận, thiết bị chính và máy in. Trạng thái tạm dừng do chủ quán chọn vẫn được giữ nguyên.
- Bản mới `923fd16` dùng cùng mẫu cho xem trước, in thử, in tự động và in lại. Thay khoảng cố định 5 mm trên và 8 mm dưới bằng hai số riêng. Cấu hình cũ thiếu trường nào sẽ đọc mặc định 5 mm cho trường đó. Sau khi lưu, SQLite giữ cả hai giá trị, kể cả 0. Không thay đổi cấu trúc database. Bon đã giao cho Windows giữ định dạng cũ.
- Nếu kiểm tra thất bại sau khi chuyển, script cố gắng tự khôi phục mã nguồn trước đó. Nếu cần trở về bản cũ sau khi đã cập nhật thành công, dùng lệnh Rollback kèm gói bàn giao. Không khôi phục đè database. Bản cũ dùng khoảng trắng cố định và có thể bỏ hai giá trị mới khi lưu cấu hình. Hãy ghi lại bốn lề trước khi quay về.
- Đã kiểm tra trên dữ liệu thử, Dashboard Đức và Việt, kết xuất 203 dpi với PrintService 2.2.0 và 2.3.0, cùng quy trình cập nhật và quay lại bản cũ trên máy cục bộ. Cần kiểm tra vết cắt trên máy thật tại quán. Không cần cài lại PrintService hoặc đổi kết nối Bluetooth.
