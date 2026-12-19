# ASIA MAI trên Netcup · Debian 13

**Giữ khóa nhận đơn cho đến khi chủ quán nghiệm thu và xác nhận.** Cổng nhận đơn được kiểm tra trực tiếp trong giao dịch SQLite. Tín hiệu Dashboard, máy in, khởi động lại và thao tác trong Admin đều không gỡ được khóa này. Mọi cấu hình hoặc khóa bí mật phải được nhập riêng trên VPS.

**VPS đã có Dashboard riêng ở bản 0698c38** dùng [hướng dẫn cập nhật và quay lại](final-update.md) với [final-update.sh](../deploy/debian13/final-update.sh). Các bước cài mới và chuyển sang Dashboard riêng bên dưới chỉ dùng cho lần cài ban đầu hoặc các bản cũ hơn. Không chạy lại trên hệ thống hiện tại.

## 1. Kết nối từ điện thoại

1. Trong thư cấp vServer của Netcup, đối chiếu IPv4, hệ điều hành và dòng **SSH key fingerprints → ED25519**. Dùng ứng dụng SSH đáng tin cậy, kết nối IPv4 của VPS, cổng 22. So sánh đủ chuỗi SHA256 trước khi nhập thông tin đăng nhập. Nếu không trùng, dừng và kiểm tra trên Server Control Panel (SCP).
2. Nếu SSH báo **Connection refused** trước khi hỏi mật khẩu, kiểm tra trạng thái máy trong SCP. Dùng màn hình điều khiển của đúng VPS để kiểm tra các lệnh sau. Không cài lại image hoặc reset dữ liệu.

```sh
systemctl is-active ssh
ss -lnt 'sport = :22'
ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

3. Nếu OpenSSH đã cài nhưng chưa chạy, kiểm tra cấu hình bằng `sshd -t` trước khi dùng `systemctl enable --now ssh`. Kiểm tra các quy tắc cổng 22 ở cả máy chủ và SCP. Không tắt tường lửa để xử lý lỗi. Nếu ứng dụng SSH trên điện thoại vào được còn Cloud không vào được, cài từ phiên trên điện thoại.
4. Với quản trị lâu dài, tạo khóa Ed25519 trong thiết bị quản trị và bảo vệ bằng mã mở khóa. Thêm riêng **khóa công khai** vào `~/.ssh/authorized_keys` của tài khoản quản trị chuyên dụng, thư mục 700, tệp 600, đúng chủ sở hữu. Không cấp shell cho tài khoản chạy ứng dụng. Giữ phiên quản trị cũ, thử khóa trong phiên thứ hai và thử quyền quản trị trước khi cân nhắc tắt mật khẩu. Đổi mật khẩu ban đầu của Netcup. Khóa cộng tác viên phải có phạm vi hẹp, có ngày hết hạn và được thu hồi khi xong việc. Không gửi mật khẩu, mã OTP, khóa riêng, link đặt lại mật khẩu hoặc tệp môi trường qua chat.

## 2. Cài lần đầu

Dành cho VPS riêng Debian 13 amd64 hoặc arm64 mới, có systemd. Kho lưu mã phải được lấy qua HTTPS theo đúng mã commit đã kiểm tra. Cài lần đầu dùng quyền root. Script [install.sh](../deploy/debian13/install.sh) kiểm tra xung đột thư mục, cổng và tài khoản. Nếu máy đã có ứng dụng, môi trường hoặc Caddy, dừng để kiểm tra và sao lưu trước. Không chạy đè hoặc xóa thư mục khi gặp lỗi. Cài từ một bản mã sạch đã xác minh, ở thư mục gốc của dự án, với tên miền dạng `ten-quan.de` và mã Git 40 ký tự.

```sh
bash deploy/debian13/install.sh "$DOMAIN" "$REVISION"
```

- Node 24 cố định phiên bản và SHA-256. Cài thư viện theo lockfile và build bằng tài khoản dịch vụ không có quyền đăng nhập. Backend chạy một bản tại 127.0.0.1:3000. Caddy làm proxy duy nhất và cấp HTTPS tự động. Dùng `systemctl` để quản lý tiến trình.
- SQLite tại `/var/lib/asia-mai/orders.sqlite`. Ảnh tải lên nằm trong `/var/lib/asia-mai/media`. Cài mới dùng menu trong bộ mã nguồn. Đơn thử, tài khoản và thay đổi riêng ở preview không được sao chép.
- Cấu hình riêng `/etc/asia-mai.env`. Mật khẩu ban đầu ở `/etc/asia-mai/initial-login` chỉ cho root đọc. Chuyển vào kho mật khẩu của chủ quán rồi xóa bản ban đầu khi đã xác nhận đăng nhập. Khóa máy in ở trường `PRINT_TOKEN`. Không chụp màn hình có các giá trị này. Không nối máy in thật với preview.
- Khi chạy bằng systemd-run với tên `asia-mai-install`, có thể xem kết quả sau khi điện thoại mất kết nối bằng lệnh bên dưới. Chỉ gửi dòng trạng thái, không gửi toàn bộ log.

```sh
journalctl -u asia-mai-install --no-pager -g 'READY |STOP' -n 3
systemctl is-enabled asia-mai caddy asia-mai-backup.timer
systemctl is-active asia-mai caddy asia-mai-backup.timer
bash /srv/asia-mai/current/deploy/debian13/verify.sh
```

## 3. Tên miền và HTTPS

Chờ **LOCAL OK**, **ORDERS LOCKED** và **BACKUP OK**. Lưu lại vùng DNS ban đầu trong CCP. Nếu dùng Webhosting cho mail, gắn tên miền với gói mail trước, kiểm tra việc Netcup tự thêm bản ghi. Tắt lựa chọn ghi đè DNS tự động khi không cần. Giữ nguyên các bản ghi xác thực và mail đang dùng. Chỉ cập nhật địa chỉ web sau khi xác minh VPS.

| Host | Loại | Đích |
|---|---|---|
| @ | A | IPv4 của VPS |
| www | CNAME | Tên miền gốc có dấu chấm cuối nếu giao diện yêu cầu |

Kiểm tra bản ghi AAAA trước khi chuyển. Chỉ công bố IPv6 của VPS đã thử thành công. Không tạo CNAME cùng tên với A hay AAAA. Nếu còn trang cũ, giữ giá trị ban đầu để quay lại khi cần. Cho phép TCP 80/443, SSH qua đường quản trị an toàn. Không mở 3000, 2019 hoặc database ra Internet. Đợi DNS cập nhật và kiểm tra Caddy. Khi cả hai tên đã phân giải đúng, chạy các lệnh sau, thay tên miền mẫu.

```sh
bash /srv/asia-mai/current/deploy/debian13/verify.sh https://ten-quan.de
curl -sSI https://ten-quan.de/admin  # 404
systemctl list-timers asia-mai-backup.timer
```

Kiểm tra HTTP chuyển HTTPS, www chuyển về tên gốc, đường dẫn /admin cũ trả 404, trạng thái `releaseLocked=true` và `accepting=false`, cổng Admin, cookie Secure, SSE, chuông và In thử. Kiểm tra lại sau khi reboot có kế hoạch. Không hiển thị trang đăng nhập quản trị qua HTTP. Thiết lập giám sát ngoài VPS cho HTTPS, dung lượng đĩa và lần sao lưu thành công gần nhất.

## 4. Webhosting và SMTP

- Trong Webhosting Control Panel (WCP), tạo hộp thư riêng của quán, xem **Outgoing mail server**, tên đăng nhập đầy đủ, kiểu TLS và cổng. Host IMAP/POP3 trong email kích hoạt chưa xác nhận đầu gửi.
- Dùng các giá trị mail chính xác do WCP cấp cho gói. Không trỏ `mail` vào VPS đặt món. Theo [tài liệu DNS Netcup](https://www.netcup.com/en/helpcenter/documentation/web-hosting/webhosting-dns), cấu hình thường gồm A cho mail, MX 10 và MX 50, một TXT SPF duy nhất và hai CNAME DKIM key1 và key2. Đối chiếu với WCP trước khi sửa. Thiết lập DMARC theo chính sách quán sau khi xác thực SPF và DKIM. Không ghi đè bản ghi hiện có của dịch vụ khác.
- [Netcup Mail Block](https://www.netcup.com/en/helpcenter/documentation/server/firewall) có thể chặn cả hai chiều. Đối chiếu trong SCP. Trước khi thay chính sách, chuẩn bị quy tắc giữ chặn SMTP vào và cổng 25 ra, chỉ cho kết nối gửi cần thiết qua 465 hoặc 587. Không mở SMTP vào VPS. Bảo toàn SSH và truy cập web. Bộ cài không sửa firewall.
- Sau khi xác minh máy chủ gửi trong [WCP](https://www.netcup.com/en/helpcenter/documentation/web-hosting/external-mailclients), chạy `bash /srv/asia-mai/current/deploy/debian13/smtp.sh` ở terminal riêng của root. Nhập mật khẩu hộp thư tại lời nhắc ẩn. Script dùng TLS, xác minh chứng chỉ và đăng nhập mà không gửi thư. Khi thành công, lưu vào `/etc/asia-mai/smtp.env` và khởi động lại backend. Cần được phép trước khi gửi thư thử. Xem [hướng dẫn email](smtp.md).

### Thử gửi và nhận thư nội bộ khi đơn vẫn khóa

Sau khi chủ quán đồng ý gửi một thư, chạy lệnh sau bằng quyền root trên VPS có bản triển khai chứa tiện ích [mail-check.sh](../deploy/debian13/mail-check.sh).

```bash
bash /srv/asia-mai/current/deploy/debian13/mail-check.sh --send-once
```

Tiện ích kiểm tra backend và khóa đơn trước khi gửi, dùng tài khoản ứng dụng và cấu hình SMTP của systemd. Yêu cầu máy chủ Netcup dạng `mxNNNN.netcup.net`, TLS 465 và cùng hộp thư `info@` của tên miền chính cho tài khoản, người gửi và người nhận. Mỗi lần chạy chỉ gửi một thư nội bộ. Tiện ích không tạo đơn, không gọi máy in, không sửa dữ liệu và không kiểm tra chuyển phát đến nhà cung cấp khác.

- `SMTP ACCEPTED` cho biết máy chủ gửi đã nhận thư. `IMAP INBOX VERIFIED` xác nhận tìm thấy đúng Message-ID trong Inbox qua IMAPS 993. Chỉ tìm mã thư, không tải nội dung hay đánh dấu đã đọc.
- Nếu chưa có xác nhận, tìm tiêu đề `ASIA MAI - SMTP-Test` kèm mã in trên màn hình trong Inbox và Spam trước khi cân nhắc gửi lại. Lỗi IMAP không chứng minh gửi SMTP thất bại.
- Kiểm tra dòng cuối `orders LOCKED`. Không gửi mật khẩu, nội dung cấu hình hoặc nhật ký chứa bí mật cho người khác.

Nếu cần kiểm tra lại một thư đã gửi, dùng `bash /srv/asia-mai/current/deploy/debian13/mail-find.sh XXXXXXXX` với 8 ký tự đầu của mã thư. Công cụ chỉ tra IMAP trong Inbox, thư rác và thùng rác, không gửi lại email.

## Đường dẫn Dashboard riêng

Chạy `bash /srv/asia-mai/current/deploy/debian13/dashboard-url.sh` trong Termius bằng root để xem đường dẫn kín. Không dán đường dẫn, ảnh màn hình chứa đường dẫn hoặc mật khẩu lên GitHub hay chat. Xem [hướng dẫn cài Windows, iPhone và Android](dashboard.md).

## 5. Backup và phục hồi

Lịch chạy mỗi ngày lúc 03:15 giờ Berlin, có thể lệch tối đa 5 phút và có chạy bù. Bản sao SQLite nhất quán, ảnh tải lên và manifest được đóng gói và mã hóa bằng age. Lịch tự dọn bản do chính dịch vụ tạo sau 14 ngày khi đã có bản mới thành công. Kiểm tra dung lượng `/run` cho dữ liệu tạm. Dữ liệu lớn cần chuyển vùng tạm sang nơi riêng đủ dung lượng.

- Kho cục bộ tại `/var/lib/asia-mai-backups`. Lưu bản mã hóa cùng mã băm manifest ở nơi độc lập ngoài VPS. Giữ riêng khóa giải mã `/etc/asia-mai/backup.key` trong kho bí mật đã kiểm tra. Việc này cần nơi lưu do chủ quán chỉ định. Giữ riêng cấu hình máy chủ và phiên bản chương trình đi kèm.
- Kiểm tra bằng `journalctl -u asia-mai-backup.service -n 12`. Định kỳ giải mã bằng `age -d -i /etc/asia-mai/backup.key` vào thư mục thử riêng và làm theo [quy trình phục hồi](backup.md), dùng Node tại `/opt/asia-mai-node/bin`. Không phục hồi trực tiếp vào dữ liệu đang chạy.
- Tắt nhận đơn trước khi nâng cấp. Lưu DB và media, giữ lại mã đã kiểm thử, kiểm tra migration và thử trên bản sao. Nếu cần quay lại, dùng bản trước tương thích schema và giữ khóa vận hành. Khôi phục DB là bước riêng, phải đối chiếu các đơn và hàng đợi đã phát sinh.

## 6. Duyệt mở bán

Giữ `PRODUCTION_ORDERS=locked` trong `/etc/asia-mai.env`. Đơn từ trình duyệt cũ cũng bị chặn. Thử đơn hoàn chỉnh trên môi trường tách biệt bằng dữ liệu giả. Chỉ sau khi hoàn tất [nghiệm thu tại quán](launch.md) và có xác nhận chủ quán, người quản trị mới được đổi thành `enabled`, khởi động lại backend và gỡ chỉ thị noindex trong Caddy. Vẫn phải đủ điều kiện chuông, máy in, hàng đợi, lịch phục vụ và công tắc của quán. Giữ khóa nếu còn thiếu điều kiện. Khi có sự cố, tạm dừng trong Dashboard hoặc đặt lại khóa trên máy chủ, khởi động lại và xác minh bằng verify.sh.

## Nâng cấp Dashboard riêng trên VPS đang khóa

Tiện ích `deploy/debian13/upgrade-dashboard.sh` chỉ dùng cho bản Netcup 26e31f5 đã cài của nhà hàng. Bản đích 0698c38 chứa Dashboard và tiện ích kiểm tra thư. Không chạy lại install.sh. Không chạy mail-check.sh khi chỉ muốn tìm lại thư.

- Chạy bằng root sau khi kiểm tra mã SHA-256 của tiện ích. Quá trình tải và build chạy tách biệt với dịch vụ đang hoạt động. Chỉ đổi bản chạy sau khi tác vụ sao lưu thành công, giải mã kiểm tra được bản sao và khóa đơn vẫn bật. Giữ nguyên chứng chỉ, Caddy, cơ sở dữ liệu, thư viện ảnh, SMTP, mật khẩu và khóa máy in. Backend khởi động lại trong ít giây.
- Khi lỗi sau chuyển phiên bản, tiện ích cố gắng quay lại bản ứng dụng và cấu hình trước đó. Không tự phục hồi đè database. Nếu có lỗi, xem tình trạng dịch vụ ngay. Nếu chạy qua systemd-run, kiểm tra `journalctl -u asia-mai-dashboard-upgrade --no-pager -n 25` tại máy. Không gửi log có chứa dữ liệu nhạy cảm.
- Sau khi thấy `DASHBOARD OK` hoặc `ALREADY UPDATED`, mở riêng link quản trị bằng `bash /srv/asia-mai/current/deploy/debian13/dashboard-url.sh`. Lưu link riêng, không đưa vào chat hay ảnh chụp công khai. Đăng nhập lại và kiểm tra chuông, quyền thông báo, thiết bị in và khóa đơn.
