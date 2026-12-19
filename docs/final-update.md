# ASIA MAI · Bàn giao ngày 19.12.2026

> Báo cáo cũ của bản 003. Xem [bản 004, hướng dẫn nâng cấp và kết quả kiểm thử mới](preorders.md). Các trạng thái production bên dưới chỉ phản ánh lần bàn giao cũ.

**Chưa cập nhật production. Chưa mở nhận đơn.** Bản ứng dụng `45d569d42ea91a3452ccc165dbc0689add8990e7`, Print Service Windows x64 2.2.0. Các bước dưới đây do chủ quán thực hiện khi đã đồng ý cập nhật. Không cần cài mới VPS, chỉnh DNS hay nhập lại mật khẩu, đường dẫn và khóa in.

## 1. Trước khi cập nhật

1. Trên máy quầy, giữ driver Epson APD 6 ở **80 mm**, một bản. Ghi lại máy đã chọn và trạng thái tự chạy. Đối chiếu lịch sử Bon với hàng đợi Windows. Chờ hết lệnh đang chạy. Nếu chưa rõ Bon đã in chưa, kiểm tra giấy và hàng đợi trước. Không bấm in lại hàng loạt.
2. Đóng các tab Dashboard sau khi lưu sửa đổi. Trong **ASIA MAI Print**, nhấn **Dừng**, đợi báo đã dừng rồi **Đóng**. Giữ máy in ở trạng thái này trong lúc nâng cấp máy chủ.
3. Dùng Win+R mở `%LOCALAPPDATA%\AsiaMaiPrint`. Sao lưu riêng cả thư mục gồm config.dat và các tệp queue, giữ kín trên thiết bị của chủ quán. Nhật ký này ngăn phát lại lệnh cũ. Giữ bộ cài trước đó để dự phòng.
4. Kiểm tra mã SHA-256 tệp trước khi chạy. Trong Windows PowerShell, mở thư mục tải về và chạy lệnh sau.

```powershell
Get-FileHash .\ASIA-MAI-Print-Setup-x64.exe -Algorithm SHA256
```

## 2. Cập nhật VPS sau khi duyệt

Mở **ASIA-MAI-Cap-nhat-VPS.txt** trong bộ bàn giao. Dán toàn bộ một lần vào Termius bằng root. Lệnh ghim đúng commit của tiện ích và xác minh SHA-256 trước khi chạy. Tiện ích kiểm tra bản Dashboard riêng hiện tại `0698c38`, cấu hình production, khóa đơn, dịch vụ và timer sao lưu. Phiên bản không khớp hoặc thư cũ còn chờ xử lý sẽ khiến tiện ích dừng. Không bỏ qua lỗi checksum, không chạy lại install.sh hay upgrade-dashboard.sh.

Bản mới được dựng riêng và kiểm tra với mã SHA-256 của tar đã giải nén. Trước khi chuyển bản, máy chủ tạo bản sao lưu mã hóa bằng age, giải mã kiểm tra được danh mục và tệp manifest. Chỉ khi kiểm tra thành công mới dừng backend trong vài giây, chuyển schema bằng giao dịch và đổi đường dẫn current. Không chép database mẫu vào VPS. Bảng mã, thông tin pháp lý và lề được thêm trong bước nâng cấp. Giá, danh mục, biến thể, khu vực, ảnh, ngưỡng, lịch và phiên đăng nhập hiện tại được giữ. Cấu hình riêng và SMTP được đối chiếu bằng mã băm.

Dòng cuối cần có **ASIA MAI up OK | BACKUP OK | SMTP UNCHANGED | ORDERS LOCKED**. Khi đã đúng phiên bản sẽ có **ALREADY UPDATED**. Nếu mất kết nối Termius, kiểm tra trước khi thực hiện thêm.

```bash
journalctl -u asia-mai-final-update --no-pager -n 35
readlink -e /srv/asia-mai/current
bash /srv/asia-mai/current/deploy/debian13/verify.sh https://asiamai-meckelfeld.de
```

Giữ bản sao mã hóa ngoài VPS theo sổ tay sao lưu. Kiểm tra /admin vẫn 404. Mở Dashboard bằng icon cũ và tải lại trang. Không gửi log có chứa đường dẫn riêng, mật khẩu hoặc khóa qua chat.

## 3. Cập nhật laptop sau khi VPS báo OK

Mở **ASIA-MAI-Print-Setup-x64.exe** bằng tài khoản Windows đang dùng tại quầy. Bộ cài chưa ký Authenticode. Không gỡ bản cũ hoặc xóa thư mục dữ liệu. Kiểm tra tên máy, URL và tự chạy. Ô khóa để trống vì Windows giữ khóa được bảo vệ. Nhấn **Chạy**, không nhập lại khóa. Nếu mất cấu hình, dừng và kiểm tra tài khoản. Chỉ giữ một Print Service. Backend mới yêu cầu giao thức 3 để tránh bản cũ kéo Bon ra sai vùng.

Vào **Máy in Bon → Lề trái 23 mm → Lề phải 4 mm**. Với giấy 80 mm, chiều rộng dự kiến là **53 mm**. Lưu, mở **Xem trước Bon** và chọn **In thử** đúng một lần. Lề tính từ mép giấy. Driver có thể giới hạn vùng thực tế. Đo trên giấy cả nền đen, chữ, tổng tiền và chân trang. Vùng 20 mm bên trái phải trắng. Trường hợp driver báo khổ ảo, kiểm tra sai lệch bằng thước. Chỉ chỉnh Dashboard khi cần. Không đổi driver sang 58 mm.

### Kiểm tra tốc độ

Bấm giờ từ In thử đến khi giấy bắt đầu chạy. Ghi lại lần đầu, sau đó ba lần riêng biệt, chờ xong lần trước. So sánh với Windows Testseite. Xem `%LOCALAPPDATA%\AsiaMaiPrint\timing.log`. Trên VPS, `journalctl -u asia-mai.service --no-pager -g print.insert.ms -n 10` hiển thị chi phí câu lệnh thêm job. Các khoảng thời gian có phần trùng nhau. Trạng thái đã in chỉ xác nhận Windows nhận lệnh. Xem thêm [hướng dẫn máy in](print-vi.md).

## 4. Nội dung cần chủ quán xác nhận

- **Dị ứng và phụ gia** giữ 18 số theo thứ tự trên giấy. Danh mục dùng chính tả tiếng Đức của danh sách đã cung cấp. Kiểm tra lại đặc biệt mục 18 “Citronella Gras” với bếp, không tự đổi thành Zitronengras. Đổi tên sẽ áp dụng cho mọi món dùng mã đó. Chỉ sửa chính tả hoặc thay tên có cùng ý nghĩa. Nếu đổi sang chất khác, tạo mã mới. Không xóa hay đổi số đang dùng. Nút mũi tên chỉ đổi thứ tự hiển thị. Sau **Xong**, bấm **Lưu** chung.
- **Thực đơn → Sửa món** nhập mã cách nhau bằng khoảng trắng, ví dụ `1 11 12`. Mã trùng bị loại, mã lạ bị từ chối. Ghi chú cũ được giữ tới khi nhập mã thay thế. Không dùng ví dụ làm dữ liệu thực. Đối chiếu món, từng lựa chọn và sốt. Một trường chung cho một món không thể tự xác định thành phần từng lựa chọn. Nếu các biến thể khác nhau, cần diễn đạt điều kiện chính xác bằng tiếng Đức trong tên mục phù hợp hoặc tách món trước khi bán. Không coi ô trống hay câu nhắc gọi điện là đủ thông tin.
- **Impressum → Thông tin pháp lý** điền thông tin bằng tiếng Đức. Tên, địa chỉ và điện thoại dùng chung với thông tin liên hệ của quán. Email liên hệ được điền là info@asiamai-meckelfeld.de. Thay email tại đây không đổi tài khoản SMTP. Hỏi họ tên pháp lý của chủ, tên công ty, loại hình, đại diện, tòa và số đăng ký, mã thuế USt-IdNr. và W-IdNr. nếu có, cơ quan giám sát nếu cần giấy phép, thông tin giải quyết tranh chấp, tình trạng thanh lý hoặc thông tin vốn nếu áp dụng. Không đăng mã số thuế cá nhân. Mục trống ẩn khỏi trang khách. Kiểm tra cả Datenschutz và Bestellbedingungen trong Website, thay mọi đoạn hướng dẫn trước mở bán.
- **Giá và ngưỡng** kiểm tra Abholpreis và Lieferpreis cho món đơn và nhiều biến thể. Nhóm bắt buộc chọn sẵn lựa chọn đầu tiên, nhóm tùy chọn không cộng tiền trước. Kiểm tra giá, sốt, phụ phí, PLZ, địa bàn, mức tối thiểu và giờ Berlin. Ngưỡng hiện tại của quán được giữ. Khi bật tự nhận, tổng tiền bằng ngưỡng cũng được nhận tự động. Thay ngưỡng chỉ áp dụng cho đơn sau khi lưu.

## 5. Checklist nghiệm thu trước mở bán

- [ ] Đã kiểm tra backup, đúng bản, khóa đơn vẫn bật. Đăng nhập bằng icon cũ trên laptop và điện thoại.
- [ ] Đã duyệt Impressum, thông tin dị ứng theo từng lựa chọn, điều kiện đặt hàng, quyền riêng tư, giá và giao hàng.
- [ ] Đã đo Bon thật đúng lề, không mất tiền hoặc chữ, đủ nền đen. Đã thử Bluetooth, cắt giấy, nhiều Bon, sau khi máy in ngủ và khi hết giấy.
- [ ] Bật loa, thu nhỏ cửa sổ, tắt màn hình, không cho Windows Sleep hoặc Hibernate. Khởi động lại và đăng nhập để thử autostart. Kiểm tra Wi-Fi và kết nối lại. Giữ Dashboard máy quầy và Print Service hoạt động cả ca.
- [ ] Trong môi trường thử tách riêng dùng địa chỉ email do quán kiểm soát và được phép nhận thư. Thử nhận tự động, chờ rồi nhận, chờ rồi từ chối, lấy/giao và hẹn ngày mai. Kiểm tra Inbox, Spam, Trả lời và đúng thời gian. Không dùng khách thật. Không nối nhật ký in của quán vào database thử. Không thay khóa production hoặc bật đơn thật để thử.
- [ ] Kiểm tra đơn 29,99 / 30,00 / 30,01 / 50,00 € khi ngưỡng thử là 30,00 €. Hai đơn đầu nhận ngay. Hai đơn cuối chờ duyệt, chuông chỉ tắt khi hết đơn chờ. Mỗi đơn chấp nhận có một lệnh in gốc. Hẹn ngày mai vẫn in ngay với NICHT HEUTE!. Từ chối không in.
- [ ] Kiểm tra hai máy cùng thao tác một đơn, rớt mạng và khởi động lại. Không in lại khi chưa kiểm tra giấy, trạng thái máy in và hàng đợi.
- [ ] Chủ quán ký duyệt riêng trước khi thay đổi khóa production. Nút tạm dừng trong Dashboard không thể vượt khóa này.

## 6. Quay lại bản trước

Nếu chuyển bản lỗi, tiện ích cố gắng tự quay lại và báo **REVERTED | ORDERS LOCKED**. Không chạy rollback lần nữa khi đã quay lại. Nếu đã nâng cấp xong nhưng cần quay về, dừng Print Service, đóng Dashboard sau khi lưu. Trong lúc vẫn khóa và không còn thư chờ, dán **ASIA-MAI-Rollback-VPS.txt** vào Termius root. Dòng thành công là **ASIA MAI down OK | BACKUP OK | SMTP UNCHANGED | ORDERS LOCKED**.

Tiện ích sao lưu lại trước khi chuyển, giữ dữ liệu đơn và lệnh in tại chỗ, đưa cấu hình về dạng v2 và giữ bản v3 để nâng cấp lại. Sau khi quay lại, không sửa cấu hình bằng bản cũ. Nếu đã sửa, cần đối chiếu riêng trước khi nâng cấp lại. Nếu báo lỗi, không xóa dữ liệu, không ghi đè database bằng backup. Kiểm tra dịch vụ, đường dẫn current và nhật ký trước khi xử lý. Nếu cần quay lại máy quầy, dùng bộ cài đã lưu của bản 2.1 trên cùng tài khoản, giữ nguyên nhật ký mới. Bản cũ không tránh được vùng hỏng, không mở bán.
