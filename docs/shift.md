# ASIA MAI · Trực quầy và phục hồi kết nối

Đọc [hướng dẫn đặt trước và thiết bị chính](preorders.md). Khóa production và tạm dừng thủ công đều chặn hai loại đơn. Nếu quán vẫn nhận đặt trước ngoài ca, giữ người trực email và tránh dùng nút tạm dừng chỉ để đóng cửa theo lịch.

## Đầu ca

1. Bật máy quầy, đăng nhập đúng tài khoản Windows đã cài dịch vụ in. Mở **ASIA MAI Print → Lịch sử in** (hoặc `Status.cmd`), kiểm tra đồng hồ hệ thống, nguồn máy in và giấy. Nếu dịch vụ chưa chạy, bấm **Chạy** (bản mã nguồn dùng `Starten.cmd`). Chỉ chạy một bản cho nhà hàng.
2. Vào [địa chỉ quản trị riêng](dashboard.md). Chọn **Tiếng Việt** hoặc **Deutsch** ở trên cùng bên phải. Trình duyệt nhớ lựa chọn trên thiết bị. Đổi ngôn ngữ ngay trong cửa sổ đơn nếu cần. Tên món, tùy chọn, ghi chú khách, nội dung trang khách và Bon vẫn giữ nguyên.
3. Trong **Quản lý thiết bị**, xác minh laptop này là thiết bị chính. Lần đầu, đặt tên rồi chọn **Đặt thiết bị này làm thiết bị chính** và xác nhận. Bấm **Bật chuông** nếu thấy cảnh báo. Bấm biểu tượng chuông để thử khi chưa có đơn chờ. Nghe thử từ trong bếp. Kiểm tra đầu ra âm thanh, âm lượng Windows, âm lượng ứng dụng và quyền phát âm thanh của trang. Trình duyệt không biết loa có đang tắt tiếng hay bị rút dây.
4. Kiểm tra bốn ô trạng thái trên đầu trang. Khi mở bán thật cần thấy **Đang nhận đơn**, bảng quản lý và dịch vụ in có kết nối, máy in **Sẵn sàng**. Xem giờ liên lạc cuối theo giờ Đức. Tại **Máy in Bon**, dùng **In thử** và xác nhận giấy thực sự ra. Lịch mở cửa, nghỉ lễ, giờ giao hàng và điều kiện đặt trước vẫn áp dụng.
5. Xử lý các cảnh báo tồn từ ca trước. Sau khi xác minh, nếu quán đang tạm dừng thủ công, vào **Cài đặt nhận đơn**, bỏ **Tạm dừng nhận đơn trực tuyến** rồi **Lưu**. Kiểm tra trên trang khách.

Phiên quản trị có hạn cố định **16 giờ từ lúc đăng nhập**. Chuột, bàn phím, chuyển trang và tín hiệu kết nối đều không gia hạn phiên. Đăng nhập mới lúc bắt đầu ca 10–12 giờ, đặc biệt khi nâng cấp từ phiên cũ 12 giờ. Có cảnh báo trong giờ cuối. Khi đổi ca, bàn giao đơn tồn và đăng nhập lại. Cuối ca, kiểm tra đơn hẹn và người theo dõi hộp thư rồi đăng xuất. Chỉ tạm dừng nếu quán muốn chặn cả đặt trước. Khi rời quầy hãy khóa máy, tránh đăng xuất Windows trong ca.

## Khi chuông reo

- Chấm đỏ cho biết **số đơn chờ xác nhận**. Danh sách xếp đơn đến trước lên đầu. Trên cửa sổ đơn, chọn mã và số tiền để xem từng đơn. Luôn đối chiếu mã đang mở trước khi nhấn nút.
- **Nhận đơn / Annehmen** tạo đúng một lệnh in gốc. **Từ chối / Ablehnen** yêu cầu xác nhận và không tạo Bon. Đóng cửa sổ, chuyển mục, đổi ngôn ngữ hoặc xử lý một phần không dừng chuông. Nhấn huy hiệu đỏ để quay về đơn đầu.
- Mặc định đơn **từ 30 € trở xuống** được tự nhận ngay khi lưu. Ngưỡng tính theo tổng tiền backend tính lại, gồm đúng 30 €. Nếu đổi ngưỡng hoặc tắt tự nhận, cấu hình mới chỉ áp dụng cho đơn mới. Đơn đã lưu giữ nguyên trạng thái.
- Khi chuông dự phòng phát từ Windows, kiểm tra ngay cửa sổ Admin, trạng thái mạng, quyền phát âm và phiên đăng nhập. Chuông cần biết trạng thái từ máy chủ để dừng. Khi mất mạng, khôi phục kết nối và kiểm tra đơn, tránh tự cho rằng đã hết đơn.

Khi đã bật email, đơn tự nhận có thư xác nhận ngay. Đơn cần duyệt có thư báo tiếp nhận và sau đó là thư quyết định khi nhân viên xử lý. Nếu báo lỗi thư, kiểm tra trạng thái đơn trước. Không nhập lại đơn hoặc in lại chỉ vì khách chưa thấy thư.

## Dấu hiệu mất kết nối

| Dấu hiệu | Việc cần làm |
|---|---|
| Bảng quản lý mất kết nối | Giữ cửa sổ mở để tự kết nối lại. Kiểm tra Internet, kết nối máy chủ, giờ tín hiệu cuối và hạn phiên. Đơn đang hiện có thể đã cũ. |
| Dịch vụ in mất kết nối | Kiểm tra Windows đã đăng nhập, phần mềm đang chạy, cấu hình HTTPS và kết nối. Xem `Status.cmd`. |
| Dịch vụ đang kết nối nhưng máy in chưa sẵn sàng | Kiểm tra máy in đã chọn, nguồn, giấy, lỗi Windows, máy bị tạm dừng, chế độ ngoại tuyến, khổ giấy và driver. Một số driver chỉ phát hiện lỗi khi gửi lệnh. |
| Chủ quán tạm dừng | Kết nối lại không tự bỏ công tắc. Chỉ mở lại khi quán đồng ý và đã kiểm tra điều kiện. |
| Có đơn tồn hoặc chưa rõ đã in chưa | Nhấn **Kiểm tra ngay**, soát từng đơn và thực hiện theo phần dưới. |

**Dashboard chính** gửi tín hiệu mỗi 5 giây. Sau 15 giây không xác nhận được phản hồi, quán mất trạng thái nhận ngay. Điện thoại đăng nhập riêng không thay thế máy quầy. **Cài đặt nhận đơn → Tạm dừng khi mất kết nối sau (giây)** áp dụng cho PrintService, từ 30–900 giây, mặc định 120. Máy in báo lỗi, mất chuông hoặc hết phiên có thể chặn nhận ngay sớm hơn. Đặt trước vẫn được phép nếu máy chủ hoạt động, giờ nhận hợp lệ và cả hai công tắc khóa đều tắt. Kiểm tra thư chủ quán khi máy quầy mất kết nối. Nếu chỉ máy in mất kết nối, Dashboard vẫn nhận thông báo bình thường.

## Sau gián đoạn

1. Kiểm tra **thời điểm đặt**, **giờ nhận** và **số phút chờ**. Đơn “Sofort” cần làm ngay. Đơn hẹn khác ngày phải xem cả ngày và giờ. Hỏi bếp và gọi khách để chốt lại nếu trễ.
2. Đơn tức thì chờ hoặc lệnh tức thì chưa gửi từ hai phút cần kiểm tra. Với đơn hẹn đã nhận, lệnh đang chờ tự in khi máy sẵn sàng, dù còn nhiều giờ hoặc đến ngày mai mới lấy. Tới giờ hẹn mà chưa in thì cần xác minh từng đơn. Khi kết nối lại, xem cả đơn đã nhận và đơn đang chờ.
3. So mã với Bon giấy, Windows Print Queue và `Status.cmd`. Đánh dấu **Đã kiểm tra và xác nhận với bếp** chỉ khi đã đối chiếu. Đơn chưa nhận vẫn phải chọn nhận hoặc từ chối.
4. Nếu thiếu đúng Bon đang bị giữ, chọn **Cho phép in Bon này** cho riêng lệnh đó. Lệnh sẽ bị giữ lại nếu thêm hai phút chưa được gửi hoặc nếu vừa qua giờ hẹn. Không có nút duyệt hàng loạt. Nếu đơn đã phục vụ và không cần in, dùng **Hoàn tất không in**. Với lệnh cũ của đơn đã hoàn tất, dùng **Bỏ qua lệnh in này** sau khi kiểm tra.
5. Khi đã chuyển cho Windows mà chưa có phản hồi, chờ và kiểm tra thiết bị. Sau 15 phút không có phản hồi, máy chủ đánh dấu chưa rõ. Trạng thái **Chưa rõ / Unklar** không tự in lại. Chỉ chọn **In lại** khi chắc chắn thiếu Bon và hàng đợi không còn lệnh cũ. Khi đang có lệnh in tự động, xem Bon được nhưng chức năng in tay bị khóa để tránh trùng. Báo **Đã gửi in** nghĩa là Windows nhận lệnh. Kiểm tra giấy trực tiếp.
6. Để nhận đơn tức thì, khi hai đầu mối sẵn sàng và các đơn chờ quá hạn, lệnh tồn hoặc lỗi in chưa giải quyết đã được xử lý, hệ thống kiểm tra lại trước khi mở. Công tắc tạm dừng thủ công vẫn có hiệu lực. Sau một yêu cầu bị gián đoạn, gửi lại cùng mã yêu cầu sẽ lấy kết quả cũ nếu máy chủ đã lưu.

## Windows trong ca

- Trong **Settings → System → Power & battery → Screen, sleep & hibernate timeouts** trên Windows 11 hoặc **Power & sleep** trên Windows 10, chọn **Never** cho Sleep khi cắm nguồn. Kiểm tra thêm **Control Panel → Power Options → Change advanced power settings → Sleep → Hibernate after**, đặt **Never** khi cắm nguồn. Có thể đặt tắt màn hình sau 10 phút. Ghi lại cài đặt cũ nếu đây là máy dùng chung.
- Có thể dùng các lệnh sau trong Terminal có quyền thay đổi cấu hình nguồn. Chúng áp dụng cho gói nguồn hiện tại khi cắm điện. Không vô hiệu hóa chế độ bảo vệ khi pin yếu.

```powershell
powercfg /getactivescheme
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0
powercfg /change monitor-timeout-ac 10
powercfg /query
```

- Dùng nguồn ổn định. Với laptop, kiểm tra riêng hành vi đóng nắp, chế độ dùng pin và chính sách của công ty. Nên để nắp mở. Đặt giờ hoạt động Windows Update phủ ca làm việc. Mất điện, khởi động lại và Sleep có thể dừng mọi chương trình. Sau khởi động lại, đăng nhập Windows, kiểm tra tự khởi động dịch vụ và mở lại Admin.
- Trong Chrome, thêm tên miền vào **Settings → Performance → Always keep these sites active**. Trong Edge, thêm ngoại lệ tại **System and performance → Never put these sites to sleep**. Không tắt tiếng trang. Kiểm tra Windows không chuyển loa sang màn hình HDMI đã tắt. Ưu tiên loa riêng tại quầy.
- Windows có thể tắt màn hình và khóa phiên trong khi máy và Print Service vẫn hoạt động. Chạy thử thu nhỏ cửa sổ, chuyển tab, khóa màn hình, tắt màn hình và gọi đơn từ máy khác. Không dùng máy ở chế độ Sleep để nhận đơn.

## Cơ chế giám sát

Admin nhận sự kiện khi có thay đổi và khoảng 10 giây một lần, có đường dự phòng khi máy chủ trung gian chặn luồng sự kiện. Backend yêu cầu trình duyệt xác nhận đã nhận phản hồi trước. Một kết nối chỉ gửi đi không duy trì trạng thái sẵn sàng. Print Service là tiến trình riêng, khi rảnh kiểm tra Windows và báo tình trạng khoảng 3 giây một lần. Khi mất mạng nó tự thử lại với khoảng chờ tăng dần tới 60 giây.

Nếu còn đơn chờ mà máy chủ không thấy trình duyệt xác nhận đang reo trong khoảng 20 giây, dịch vụ Windows sẽ phát âm dự phòng khi nhận được tín hiệu. Hệ thống không thể phát hiện loa bị tắt vật lý, buộc trình duyệt đã bị hệ điều hành đóng băng phải chạy hoặc nhận đơn mới khi toàn bộ kết nối đã mất. Khi khởi động lại backend, các tín hiệu cũ hết hiệu lực. Cơ sở dữ liệu giữ đơn và lịch sử in theo thời hạn lưu trữ.

Xem thêm [nghiệm thu tại quán](launch.md), [triển khai máy chủ](deploy.md) và [cài đặt máy in](print-vi.md).
