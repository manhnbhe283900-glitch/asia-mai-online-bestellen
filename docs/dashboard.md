# ASIA MAI · Cài Dashboard riêng

## Địa chỉ của quán

Trên VPS, chủ quán dùng phiên root riêng trong Termius.

```bash
bash /srv/asia-mai/current/deploy/debian13/dashboard-url.sh
```

Lưu đường dẫn HTTPS vào trình quản lý mật khẩu. Không chia sẻ đường dẫn cho khách. Đăng nhập vẫn cần mật khẩu. Đường dẫn cũ `/admin` trả 404. Không có chuyển hướng. Nếu đã cài icon cũ, gỡ và cài lại sau khi đổi đường dẫn. Phiên đăng nhập kéo dài tối đa 16 giờ. Đăng xuất khi giao ca.

Cài mới bằng `npm run password -- --init` tự tạo ADMIN_PATH. Với môi trường phát triển cũ thiếu giá trị này, tạo một lần bằng `openssl rand -hex 24` rồi đặt ADMIN_PATH bằng dấu / theo sau là chuỗi vừa tạo trong tệp cấu hình riêng và khởi động lại backend. Không dùng mã ví dụ hoặc đưa giá trị thật vào mã nguồn.

## Windows 10/11

- Giải nén bộ ASIA-MAI-Dashboard-Windows. Mở Install.cmd bằng tài khoản nhân viên, dán đường dẫn riêng, nhấn Enter. Chỉ nhập mật khẩu trong cửa sổ đăng nhập HTTPS. Nhấp đúp logo ASIA MAI trên Desktop để mở cửa sổ riêng bằng Edge hoặc Chrome.
- Hoặc mở đường dẫn trong Edge hay Chrome, đăng nhập và chọn **Cài ứng dụng / App installieren** ở cuối thanh bên. Nếu không hiện hộp cài, dùng menu trình duyệt để cài trang thành ứng dụng rồi tạo lối tắt Desktop.
- Chỉ dùng một cách để tránh hai chuông. Cửa sổ riêng không có thanh địa chỉ khi ở trong phạm vi ứng dụng. Trình duyệt có thể hiển thị thanh bảo mật nếu rời phạm vi đó. Icon lưu địa chỉ riêng trên máy. Không dùng Desktop đồng bộ công khai.
- Print Service và driver vẫn cài riêng. Kiểm tra chuông, trạng thái máy in, nguồn điện và [quy trình trực ca](shift.md). Không cho máy ngủ.

## Điện thoại

- **iPhone** mở bằng Safari, Chia sẻ → Thêm vào Màn hình chính → bật Mở dưới dạng ứng dụng web nếu có → Thêm.
- **Android** mở bằng Chrome, menu ⋮ → Thêm vào màn hình chính → Cài đặt.
- Mở từ logo mới và đăng nhập. Dùng HTTPS từ xa. Kiểm tra thông báo âm thanh. Điện thoại có thể dừng tab, mạng và chuông khi khóa màn hình. Luôn giữ máy quầy và Print Service hoạt động.

## Xóa lịch sử thủ công

Bất cứ lúc nào vào **Đơn hàng → Xóa lịch sử**. Kiểm tra tổng số đơn hoàn thành và từ chối, kể cả ngoài bộ lọc tìm kiếm. Nếu có Bon hoặc email chưa xử lý, giải quyết trước khi xóa. Lệnh còn chờ của đơn bị xóa cũng bị loại. Tác vụ đã gửi tới máy in hoặc máy chủ thư có thể vẫn hoàn tất.

Chỉ người được phép mới đánh dấu xác nhận quán không có nghĩa vụ tiếp tục lưu dữ liệu rồi bấm **Xóa vĩnh viễn**. Kiểm tra yêu cầu lưu chứng từ với người phụ trách kế toán hoặc pháp lý trước khi sử dụng. Nếu chưa rõ, chọn Hủy. Không có lịch tự xóa đơn. Đơn đang chờ, đã nhận và đặt trước chưa hoàn thành được giữ. Nếu danh sách thay đổi trong lúc xác nhận, mở lại để kiểm tra.

Dữ liệu đơn và các lệnh in liên kết bị xóa khỏi database đang hoạt động. Không có kho lưu trữ đơn đã xóa. Các mã băm không chứa tên, địa chỉ, món hay số tiền dùng để chặn phát lại yêu cầu cũ và nhận phản hồi in đến muộn. Bản sao lưu mã hóa đã tạo vẫn tồn tại theo lịch riêng. Nếu khôi phục từ bản sao cũ, rà soát lại các yêu cầu xóa, lệnh in và email trước khi đưa hệ thống trở lại hoạt động.
