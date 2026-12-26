# Dịch vụ giả lập của TechShop

## Cách mở

1. Khởi động [TechShop bằng Docker](../README.md). Dùng môi trường `local` và giữ `TECHSHOP_PAYMENT_AVAILABLE=true` để sử dụng VietQR.
2. Đăng nhập tài khoản chủ cửa hàng ở [trang đăng nhập](http://127.0.0.1:8000/login). Tài khoản cần cả hai quyền `admin.orders` và `admin.payments`.
3. Mở [bảng điều khiển](http://127.0.0.1:8001) trong cùng hồ sơ trình duyệt. Dùng cùng tên máy cho cả hai trang vì cookie của `localhost` và `127.0.0.1` khác nhau. Khi cần xem với vai trò khách hàng, dùng cửa sổ riêng tư hoặc hồ sơ khác.
4. Chọn một mục và tìm theo mã đơn. Mỗi mục chỉ hiển thị các đơn phù hợp. Chọn **Tải lại** sau khi thay đổi trạng thái trên TechShop.

Mã QR chỉ chứa chuỗi nội bộ, mã đơn và số tiền. Không có kết nối ngân hàng, hãng vận chuyển hay dịch vụ thu phí. **Thao tác xác nhận trên bảng này thay đổi đơn hàng trong cơ sở dữ liệu TechShop đang chạy.** Mở danh sách và nhật ký chỉ để xem.

## Xử lý một đơn hàng

| Bước | Thao tác | Kết quả trên TechShop |
| --- | --- | --- |
| Thanh toán VietQR | Khách đặt đơn. Trong mục **Thanh toán VietQR**, chọn đơn còn hạn và xác nhận số tiền. | Backend kiểm tra số tiền và hạn thanh toán trước khi xác nhận đơn. Quá 5 phút theo cấu hình mặc định, hệ thống từ chối thanh toán. Lịch chạy mỗi 10 giây xử lý các đơn hết hạn. |
| Đơn COD | Chủ cửa hàng xác nhận đơn trong trang quản trị. | Đơn được xác nhận, khoản COD vẫn chưa thanh toán. |
| Chuẩn bị hàng | Chủ cửa hàng bắt đầu xử lý, nhập cân nặng và kích thước rồi tạo vận đơn trên TechShop. | Dịch vụ cấp mã vận đơn. Khi chủ cửa hàng hủy đơn có vận đơn trước lúc lấy hàng, TechShop gửi lệnh hủy vận đơn. |
| Giao hàng | Trong **Vận chuyển**, chọn **Đã lấy hàng**, sau đó chọn **Giao thành công** hoặc **Khách từ chối nhận**. | Đơn chuyển sang đang giao rồi sang đã giao hoặc giao thất bại. |
| Thu hộ COD | Trong **Đối soát COD**, chọn các đơn đã giao, kiểm tra tổng tiền và xác nhận chuyển tiền. | Mỗi đợt tối đa 25 đơn trên cùng trang. Nếu một dòng không hợp lệ, toàn bộ đợt bị từ chối. Tải lại danh sách trước khi chọn lại. |
| Khách từ chối nhận | Trong **Hàng trả về**, báo đã trả kiện. Chủ cửa hàng kiểm tra hàng thực nhận rồi xác nhận nhận đủ ở trang quản trị TechShop. | Thông báo của hãng chỉ cập nhật vận đơn. Kho tăng khi chủ cửa hàng xác nhận. Lượt voucher đã dùng cho đơn bị từ chối nhận không được trả lại. |
| Hoàn tiền | Mở **Hoàn tiền** để tra cứu mã giao dịch. | Khi hủy đơn VietQR đã thanh toán hoặc xác nhận nhận đủ hàng trả về của đơn đã thanh toán, TechShop tự gửi yêu cầu hoàn tiền. Không cần xác nhận lần hai. |

## Nhật ký và xử lý khi mất kết nối

- **Đã trả kết quả** nghĩa là dịch vụ đã trả lời lệnh cấp QR, tạo hoặc hủy vận đơn, hay hoàn tiền. Kiểm tra chi tiết đơn trên TechShop để biết giao dịch SQL đã được ghi nhận hay chưa.
- **Đã ghi nhận** nghĩa là TechShop đã xác nhận sự kiện. **Bị từ chối** nghĩa là cần kiểm tra lý do và trạng thái hiện tại của đơn.
- Với **Chưa rõ kết quả**, mở nhật ký và chọn **Gửi lại**. Dịch vụ giữ nguyên mã sự kiện, nội dung và thời điểm chuyển COD. TechShop trả kết quả đã lưu nếu lần trước đã xử lý thành công. Dùng cùng mã với nội dung khác sẽ bị từ chối.
- Volume `techshop_provider_journal` giữ 300 mục gần nhất và các mục còn chờ kết quả. Đây là lịch sử trao đổi. Đơn hàng, tồn kho và thanh toán được lưu trong SQL Server.

Các lệnh sau chỉ kiểm tra kết nối và lịch xử lý.

```powershell
docker compose ps
docker compose exec -T app php artisan provider:status
docker compose exec -T app php artisan schedule:list
```

Nếu đổi cổng, cập nhật `APP_PORT`, `APP_URL`, `SANCTUM_STATEFUL_DOMAINS` và `SIMULATOR_PORT` trong `.env` cho phù hợp rồi chạy `docker compose up -d`. Khi sửa mã dịch vụ, chạy `docker compose up -d --no-deps --build simulator`.

## Giao tiếp nội bộ

- Trình duyệt gửi yêu cầu tới cổng 8001. Dịch vụ kiểm tra phiên qua `GET /api/v1/admin/provider-access`. Các lệnh gửi từ bảng điều khiển cần đúng nguồn trang. API nội bộ của Laravel chỉ hoạt động trong `local` hoặc `testing`.
- Laravel gọi `POST /internal/{status,qr,waybill,cancel,refund}` trên `simulator:8080`. Simulator kiểm tra phiên, đọc `GET /api/v1/provider/tasks` và gửi `POST /api/v1/provider/events` qua Nginx tại `frontend:8081`. Cổng này chỉ dùng trong Docker. Xem trường dữ liệu trong [OpenAPI](openapi.json).
- Khóa dùng chung được sinh khi khởi tạo volume `techshop_provider_keys`. Laravel chỉ đọc khóa. Khóa gồm 64 ký tự hex dùng trực tiếp dưới dạng văn bản. Không gửi khóa ra trình duyệt.
- `X-Time` là thời gian Unix theo giây, cần đồng bộ trong vòng 60 giây. `X-Signature` là HMAC-SHA256 dạng hex chữ thường. Dữ liệu ký gồm phương thức HTTP viết hoa, đường dẫn gốc kèm chuỗi truy vấn, `X-Time` và nội dung gốc của yêu cầu. Ghép bốn phần bằng ký tự xuống dòng LF. GET dùng nội dung rỗng.
- Khi thành công, phản hồi có chữ ký tính theo cùng cách với bốn phần `RESULT`, đường dẫn gốc kèm chuỗi truy vấn, chữ ký của yêu cầu và nội dung gốc của phản hồi.
- Lệnh `shop:simulate` và API cũ `POST /api/v1/simulation/{orderNumber}` được giữ để tương thích. API cũ cần Bearer token khớp `TECHSHOP_SIMULATION_TOKEN` có ít nhất 32 ký tự. Mặc định biến này để trống. Bảng điều khiển hoạt động độc lập với token này.
