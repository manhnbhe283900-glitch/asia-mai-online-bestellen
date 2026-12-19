# Biên bản kiểm tra trước khi nhận đơn thật

**ASIA MAI · Glüsinger Str. 22b · 21217 Seevetal · 040 – 76 75 99 63**

Dùng [checklist nâng cấp](final-update.md) và [phiếu hỏi chủ quán](owner-review.md) trước khi nghiệm thu. Chỉ đưa tên miền nhận đơn ra công chúng sau khi kiểm tra các mục bên dưới. Giữ môi trường thử tách riêng với máy chủ phục vụ khách.

## 1. Chủ quán và bếp

- [ ] Đối chiếu 64 mục với [bảng giá](menu-check.md), nhất là giá lấy tại quán có sửa tay của 41a, các loại sốt, đổi cơm sang mì hoặc cơm rang cộng 2 € và mô tả phần phở. Menu hiệu lực từ 15.11.2026.
- [ ] Xác nhận cả hai giá cho 91, Extras, 92, 93 và 95–101. Mười một mục này đang tắt. Giá đọc được được điền vào cả hai ô để quán kiểm tra trước khi kích hoạt. Xác nhận dung tích, tiền cọc vỏ, giá cơ bản và quy trình kiểm tra độ tuổi nếu bán đồ uống có cồn.
- [ ] Đối chiếu công thức, từng lựa chọn và nhãn nguyên liệu để điền đủ **Allergene und Zusatzstoffe**. Tên thành phần rõ ràng trên giấy chỉ hỗ trợ đối chiếu một phần. Không suy diễn dị ứng hay thuần chay từ ô trống. Xóa thông báo chưa hoàn chỉnh sau khi xác nhận xong.
- [ ] Duyệt sáu ảnh mẫu gồm 6, 13, 41a, 65, 66, M4 và ba banner. Chủ quán có thể thay qua **Mediathek**. Bốn vị trí gợi ý chọn tại **Website**.
- [ ] Duyệt chín khu vực đang giao. Xác định PLZ của Maschenhorst, mức trên giấy 27 €. Không mặc định nó là Horst. Xác nhận từng khu vực ngoài bảng in trước khi bật. [Danh sách đủ bốn PLZ](zones.md)
- [ ] Đối chiếu giờ thực tế ở ba cột lấy món, giao hàng và suất trưa. Thử ngày đặc biệt thay lịch tuần, ô trống và ngày lễ Niedersachsen. Ngày lễ tự động chỉ loại trừ suất trưa. Thêm ngày đóng hoàn toàn trong **Betriebsferien & Ruhetage**.
- [ ] Thử đúng phút cuối của suất trưa Ab sofort và một phút sau. Giỏ hỗn hợp phải hợp lệ cho cả món thường và món trưa. Món thường và đơn hẹn lấy trước mốc kết thúc ca. Đối chiếu bước chọn, thời gian tối thiểu và số ngày đặt trước với cấu hình hiện tại. Thời gian tương đối tính từ chính lúc server nhận đơn cuối cùng.

## 2. Thông tin pháp lý và dữ liệu

- [ ] Bổ sung tên đầy đủ, tư cách pháp nhân, đại diện, email, đăng ký kinh doanh, mã số thuế GTGT, giám sát, giải quyết tranh chấp nếu áp dụng. Kiểm tra Impressum tại `/impressum` và thay văn bản chờ xác nhận.
- [ ] Rà soát thông tin giá, giao kết, ngoại lệ rút lại đơn, chính sách đổi hoặc hủy, nghĩa vụ thông tin và yêu cầu tiếp cận số áp dụng cho quán. Các nội dung mẫu tại `/bestellbedingungen` cần được đơn vị có chuyên môn kiểm tra.
- [ ] Xác nhận đơn vị chịu trách nhiệm dữ liệu, cơ sở pháp lý, bên xử lý dữ liệu, vị trí lưu trữ, thời hạn xóa, quyền khách hàng và quy trình tiếp nhận yêu cầu. Hoàn thiện `/datenschutz` và `/allergene`. Thiết lập hợp đồng với hosting và nhà cung cấp thư nếu cần.
- [ ] Chốt RETENTION_DAYS, quyền truy cập, mã hóa ổ đĩa và bản sao lưu, lịch hủy Bon và xóa dữ liệu cũ. Chỉ xóa đơn thủ công sau khi xác nhận được phép xóa. RETENTION_DAYS chỉ dọn lệnh in thử. Đây là cấu hình kỹ thuật, không phải kết luận pháp lý về lưu trữ chứng từ.

## 3. Nghiệm thu tại quầy

Thực hiện trên môi trường thử, với dữ liệu giả. Ghi giờ, mã đơn, số lệnh và số tờ giấy đã in. Đọc [hướng dẫn Windows và trực ca](shift.md).

- [ ] Trên laptop quầy, [nâng cấp tại chỗ](print-vi.md) và giữ nguyên cấu hình. Chỉ ghép với website thử trong môi trường riêng có nhật ký in riêng. Kiểm tra mở lại từ Start, in một trang Windows và một Bon từ Admin.
- [ ] Đăng nhập mới, bật chuông. Chuyển Deutsch và Tiếng Việt, đóng mở lại trang. Xác nhận ngôn ngữ được nhớ và món, tùy chọn, Bon vẫn bằng tiếng Đức.
- [ ] Đặt lần lượt 40, 50, 35 và 30 €. Kiểm tra 3 đơn chờ, 1 lệnh tự in. Đóng popup, sang cài đặt, thu nhỏ trình duyệt và tắt màn hình. Kiểm tra nghe được chuông từ bếp. Nhận A, từ chối B, nhận C. Badge về 0, chuông dừng, tổng 3 Bon gốc khi chọn một bản.
- [ ] Thử một ca thật 10–12 giờ không thao tác, khóa màn hình, tắt màn hình và chuyển tab. Kiểm tra trạm vẫn báo tín hiệu, phiên còn hạn, âm thanh và dịch vụ Windows vẫn hoạt động. Mô phỏng trình duyệt ngừng phản hồi để thử chuông Windows dự phòng.
- [ ] Đăng ký laptop trong **Quản lý thiết bị**, bật chuông, rồi ngắt mạng tại quầy. Giữ 4G trên điện thoại. Sau 15 giây kiểm tra Dashboard chính offline, Ab sofort bị chặn, đặt trước hợp lệ vẫn được gửi khi đã mở môi trường thử. Kiểm tra 5 thư, 3 Bon và 2 đơn chờ theo [kịch bản nghiệm thu](preorders.md). Nối lại sau 5, 30 và 120 phút. Xác minh đơn cũ còn nguyên, Bon trễ cần duyệt riêng và không phát lại Bon đã ra giấy.
- [ ] Thử tắt máy in và hết giấy, khởi động lại máy quầy, khởi động lại máy chủ, hết hạn phiên và dừng thủ công. Xác minh các đầu mối báo lại trước khi mở, dừng thủ công vẫn được giữ. Kiểm tra hàng đợi Windows nếu thiết bị không trả tình trạng chính xác.
- [ ] Xác nhận hosting có ổ bền vững và gói 24/7 không tự ngủ. Kiểm tra sau một đêm ít truy cập và sau reboot máy chủ. Xác nhận có người nhận cảnh báo khi hệ thống mất kết nối.

- [ ] Mở Admin trên máy Windows, cài dưới dạng cửa sổ độc lập, kiểm tra loa và thông báo khi đang ở màn hình khác. Duyệt ngưỡng tự nhận mặc định 30,00 € kể cả đúng 30,00 €. Đơn cao hơn cần người nhận hoặc từ chối, liên hệ khách khi cần.
- [ ] Xác nhận model, driver, chiều rộng in thực, cách cắt giấy, số bản và khả năng in nền đen. Thử Bon SOFORT, HEUTE, NICHT HEUTE!, tên dài, ghi chú, tiếng Đức và món có dấu. Đơn hẹn in khi được chấp nhận.
- [ ] Thử hết giấy, tắt nguồn, mất mạng, khởi động lại Windows, kiểm tra tự chạy sau đăng nhập, lệnh in không rõ trạng thái và quy trình in tay. Kiểm tra hàng đợi trước mọi lệnh in lại. [Hướng dẫn máy in](print-vi.md)
- [ ] Thử gửi email đến hòm thư do quán kiểm soát. Đơn chờ duyệt có thư tiếp nhận rồi có thư xác nhận hoặc từ chối. Đơn tự nhận chỉ có thư xác nhận. Kiểm tra thư rác và địa chỉ người gửi. Không tiết lộ mã nội bộ cho khách.
- [ ] Đặt thử cả hai hình thức trên điện thoại và máy tính. Xác minh không có phí giao, đúng thứ tự chọn thời gian, thông tin khách, ghi chú, số Bon và thông báo chờ duyệt. Kiểm tra nội dung tại quán với ít nhất một thiết bị iOS và một Android thật.
- [ ] Xác minh HTTPS, DNS, đồng hồ server, sao lưu tự động, phục hồi thử, mật khẩu và khóa máy in. Chốt người trực, số liên hệ khi có lỗi và cách tạm dừng nhận đơn. [Hướng dẫn vận hành](admin.md)

Ngày nghiệm thu ____________________  Người phụ trách ____________________
