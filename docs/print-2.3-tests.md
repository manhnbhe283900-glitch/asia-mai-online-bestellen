# ASIA MAI Print 2.3.0 · Kết quả kiểm thử

Bản đối chiếu là 2.2.0 trên nhánh feature/asia-mai-ordering tại 7456c62. Chạy trên máy thử riêng. Không gửi Bon đến quán.

| Kiểm tra | Kết quả |
| --- | --- |
| Backend | 70/70 đạt |
| PrintService | 18/18 đạt, gồm mất kết nối, khởi động lại, thiếu xác nhận và lỗi Spooler |
| Tích hợp | HTTPS cục bộ, backend và Chromium thật, máy in mô phỏng. Một đơn tự động qua mất kết nối và khởi động lại, ba Bon thử liên tiếp và một lệnh in lại. Đúng năm lần giao, mỗi lệnh một lần |
| Ảnh Bon | Năm lần đối chiếu ở 203 và 300 dpi với giấy 58 và 80 mm, gồm Bon dài. Khớp từng điểm ảnh |
| Nâng cấp EXE | Trên Wine x64, bộ cài từ chối khi dịch vụ đang giữ khóa. Cài từ 2.2.0 lên 2.3.0 và quay lại 2.2.0 giữ nguyên tệp cấu hình và hàng đợi thử nghiệm. Kiểm tra bản sao lưu thành công |

## Độ trễ quan sát được

Trong một lượt chạy cục bộ với trình duyệt đã khởi động, thời gian từ đầu loạt ba Bon thử đến khi từng Bon đến bộ mô phỏng lần lượt là 626, 1.227 và 1.799 ms. Bản 2.2.0 mất khoảng 4,96 giây đến khi kết thúc xử lý Bon thứ ba, ước tính từ queueMs và cycleMs. Lệnh in lại riêng mất 590 ms ở bản mới. Hai cách đo có mốc kết thúc hơi khác nhau. Số liệu này không phải cam kết thời gian giấy bắt đầu chạy.

## Cần thử tại quán

Chưa đo Windows Print Spooler, trình điều khiển Epson, kết nối Bluetooth COM5, thời gian thức dậy của TM-m30III hoặc thời điểm giấy bắt đầu nhả trên máy thật. Công cụ CMD chỉ đọc thông tin và chưa được chạy trên máy quán. Hãy thử Bon khi máy sẵn sàng và sau năm phút nghỉ, sau đó đối chiếu timing.log với trang thử của Windows nếu còn chậm. Không in lại đơn của khách để đo.
