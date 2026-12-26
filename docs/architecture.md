# Kiến trúc TechShop

Trình duyệt truy cập Nginx tại cổng 8000. Nginx trả HTML, CSS, JavaScript và ảnh công khai. Với API, Sanctum, ảnh riêng tư và `/up`, Nginx gửi yêu cầu qua FastCGI tới PHP-FPM ở `app:9000`. PHP-FPM chỉ thực thi `public/index.php` của Laravel. Chỉ backend truy cập SQL Server. Tiến trình `scheduler` chạy Artisan bằng PHP CLI với cùng mã nguồn và thư viện.

Container `app` kiểm tra `/up` trực tiếp qua FastCGI trước khi Nginx khởi động. Container `frontend` kiểm tra cùng đường dẫn qua HTTP để xác nhận cả Nginx và PHP-FPM đều phản hồi. Cổng FastCGI 9000 và cổng HTTP 8081 dành cho simulator chỉ dùng trong mạng Docker.

## Giao diện

| Thành phần | Trách nhiệm |
| --- | --- |
| `frontend/src/pages.json` | Danh sách URL, mẫu HTML và tệp riêng của từng trang. |
| `frontend/assets/js/pages`, `admin` | Hiển thị dữ liệu và xử lý thao tác của khách hoặc chủ cửa hàng. |
| `services` | Ánh xạ thao tác sang phương thức, đường dẫn và dữ liệu gửi qua HTTP. |
| `core/api.js`, `core/session.js` | Gửi yêu cầu, xử lý lỗi và làm mới mã CSRF khi phiên thay đổi. |
| `core/auth.js`, `core/page.js` | Nạp thông tin đăng nhập, thanh điều hướng, giỏ hàng và dữ liệu theo URL. |
| `config/shop.js`, `utils/status.js` | Địa chỉ API, giới hạn hiển thị và nhãn trạng thái. |

Nginx kiểm tra quyền mở trang quản trị qua `GET /api/v1/admin/access`. Laravel kiểm tra quyền riêng cho từng thao tác. Dịch vụ trả về `success`, `data` và `meta`. Khi yêu cầu thất bại, trang nhận mã HTTP, mã lỗi, thông báo và chi tiết do lớp API chuyển đổi.

## Đơn hàng

1. Giỏ hàng và Mua ngay cùng gọi `POST /orders/preview`. Mua ngay gửi mã phiên bản và số lượng. Backend tính giá, xác định voucher, thông tin nhận hàng, phương thức thanh toán và mã báo giá.
2. Sau khi lưu địa chỉ, trang thanh toán lấy lại báo giá. Khi đặt hàng, `CheckoutService` kiểm tra lại dữ liệu và ghi đơn trong giao dịch SQL.
3. `OrderService` cung cấp danh sách và chi tiết. `OrderActionPolicy` xác định các thao tác được phép cho từng người xem. Giao diện dựa vào `allowed_actions` để hiển thị nút.
4. `OrderWorkflow` khóa bản ghi và kiểm tra lại điều kiện trước khi thay đổi trạng thái. Payment, Shipping, Inventory và Voucher xử lý phần nghiệp vụ tương ứng trong cùng giao dịch.
5. `orders:expire` kiểm tra đơn VietQR mỗi 10 giây. Đồng hồ trên trang chỉ hiển thị thời gian còn lại. Trạng thái cuối cùng do backend quyết định.

Khi gửi lại cùng yêu cầu đặt hàng, hủy đơn, cập nhật trạng thái, tạo vận đơn hoặc cập nhật tồn kho, giữ nguyên `Idempotency-Key`. Thao tác mới dùng mã mới. Các đường dẫn trong phần này tính từ `/api/v1`.

## Dịch vụ bên ngoài

- Laravel gọi `CommerceProvider` để cấp QR, tạo hoặc hủy vận đơn và hoàn tiền. `SimulatorGateway` gửi lệnh đến dịch vụ Node.js qua mạng Docker. Lệnh được xử lý ngay và cùng nội dung cho cùng kết quả. Dịch vụ này không truy cập SQL Server.
- [Bảng điều khiển dịch vụ](simulator.md) ở cổng 8001 dùng phiên Admin của TechShop. Dịch vụ xác thực phiên qua Laravel trước khi đọc dữ liệu hoặc gửi sự kiện có chữ ký. Nginx chặn truy cập trực tiếp từ cửa hàng đến `/api/v1/provider/`.
- `ProviderController` kiểm tra dữ liệu vào. `ProviderTaskRepository` chỉ truy vấn các trường cần hiển thị trên bảng điều khiển. `ProviderEventService` kiểm tra mã sự kiện, gọi `OrderWorkflow` và lưu kết quả thành công để xử lý việc gửi lại. Mỗi đợt COD được ghi trong một giao dịch SQL.
- Khi tích hợp nhà cung cấp thật, cần thay bộ kết nối, lưu mã do nhà cung cấp phát hành, xác minh thông báo theo giao thức của họ và đối soát các lệnh có kết quả chưa rõ. Giao dịch SQL không thể thu hồi một khoản tiền đã chuyển ở hệ thống ngoài.
- Khi dùng `MAIL_MAILER=log` tại môi trường local, thư đăng ký và đặt lại mật khẩu nằm trong thư mục riêng `backend/storage/app/private/mailbox`.
- Bản đồ dùng Leaflet. Tìm kiếm địa chỉ và tải nền bản đồ cần kết nối mạng.

## Hiệu năng và dữ liệu

- Docker tạo mã phiên bản từ nội dung JavaScript và CSS. Nginx nén tệp văn bản và cho phép lưu các tệp có mã phiên bản trong một năm. Ảnh công khai được lưu trong một giờ. API và ảnh riêng tư trả về `private, no-store`.
- Migration `000024` kiểm tra chỉ mục hiện có trước khi bổ sung chỉ mục cho hạn thanh toán, lịch sử đơn, dòng hàng, phiên bản, danh mục và khoản thu. SQL Server lưu thời điểm nghiệp vụ theo UTC. Giao diện hiển thị giờ Việt Nam.
- Xem [quy trình sao lưu và khôi phục](../README.md#sao-lưu-và-khôi-phục) để kiểm tra và khôi phục cơ sở dữ liệu cùng ảnh sang vị trí riêng.

## Thay đổi frontend hoặc backend

Giữ tương thích với [OpenAPI v1](openapi.json), bao gồm dữ liệu phân trang, lỗi, thời gian và cách xác thực. Nếu thay backend, cần cung cấp điểm kiểm tra quyền cho Nginx và cơ chế phiên tương thích hoặc cập nhật bộ xử lý phiên ở frontend. Nếu thay frontend, giữ các đường dẫn nhận liên kết email hoặc đổi cấu hình tương ứng. Trang web hiện dùng cookie cùng nguồn. Ứng dụng di động độc lập cần bổ sung xác thực phù hợp.
