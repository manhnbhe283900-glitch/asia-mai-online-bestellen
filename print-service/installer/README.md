# Đóng gói ASIA MAI Print Service cho Windows x64

Dùng [hướng dẫn cài tại quán](../../docs/print-vi.md) nếu đã có tệp EXE. Mục này dành cho người bảo trì mã nguồn.

## Tạo bộ cài

Dùng Python 3.12 trở lên và NSIS 3.11 có đích `amd64-unicode`, trình cắm nsExec, Modern UI 2 và bản dịch tiếng Việt. Đảm bảo gọi được `makensis` từ PATH. Chạy từ thư mục gốc của dự án, trong một bản giải nén riêng.

```sh
python -B print-service/installer/build.py --cache ../asia-print-cache --out ../asia-print-release
```

Lần đầu cần Internet. Script kiểm tra SHA-256 trong [danh sách thành phần](windows.lock.json) trước khi giải nén từng tệp, kể cả khi dùng lại cache. Khi cập nhật phiên bản, kiểm tra nguồn và mã băm do Python.org và PyPI công bố rồi cập nhật danh sách, chạy lại kiểm thử và kiểm tra giấy phép. Python nhúng, Pillow, greenlet, pywin32 và Playwright cùng trình điều khiển của Playwright được cài riêng cho người dùng. Microsoft Edge và driver của nhà sản xuất cần có trên máy. Bộ cài không tải thư viện khi cài ở quán.

Script chỉ sao chép những mô-đun được liệt kê, các tiện ích Windows, hướng dẫn Việt và Đức cùng thư viện đã khóa vào thư mục tạm. Dữ liệu máy quầy, cấu hình máy chủ và ảnh món ăn không thuộc bộ cài. Đầu ra là một tệp `ASIA-MAI-Print-Setup-x64.exe`. Cập nhật phiên bản trong `setup.nsi` khi phát hành bản nâng cấp. Mã băm gắn với từng bản dựng và có thể thay đổi theo thời gian tạo. Nếu ký Authenticode, tính lại SHA-256 sau khi ký và bảo quản khóa ký ngoài kho mã.

## Kiểm tra trước khi phát hành

1. Chạy [bộ kiểm thử](../../docs/tests.md) và kiểm thử trên tài khoản Windows sạch dùng cho thử nghiệm. Không chạy bộ cài thử trên máy đang xử lý đơn.
2. Cài từ USB, rút USB, mở lối tắt trên Desktop. Thử khi không có driver, sau đó cài driver và chọn **Tải lại**. Thử cả tiếng Đức và tiếng Việt.
3. Dùng website thử qua HTTPS và khóa thử riêng. Kiểm tra URL sai, khóa sai, không hiển thị lại khóa và lưu thành công. Không dùng khóa thật trong lệnh, ảnh chụp hoặc log.
4. Kiểm tra chạy sau đăng nhập, đóng cửa sổ, mở lại, thử bật bản thứ hai, in thử 58/80 mm, ngắt mạng và khôi phục. Đối chiếu giấy với lệnh đã gửi. Kiểm tra cài đè bị chặn khi dịch vụ đang chạy.
5. Sau khi dừng dịch vụ và đóng cửa sổ, thử nâng cấp và gỡ cài đặt. Xác nhận dữ liệu người dùng trong `%LOCALAPPDATA%\AsiaMaiPrint` vẫn còn, lối tắt cũ đã được xóa. Thử cài lại và đối chiếu nhật ký để bảo đảm không phát lại lệnh cũ.
6. Chép EXE đã kiểm tra vào `windows/`, cập nhật tệp SHA-256 đi kèm và phân phối cùng phiên bản backend.
