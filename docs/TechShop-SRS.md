# TechShop · Hướng dẫn chạy và đối chiếu SRS

Tài liệu tham chiếu là **SRS_TechShop_Phan123.docx**, chương 2 và 3. Ứng dụng dùng Laravel, Blade và JavaScript trong thư mục Ecommerce_WEB. Các mã AD dưới đây là mã của 5 quy trình đã thống nhất.

## 1. Chạy bản cập nhật

Chạy các lệnh từ thư mục Ecommerce_WEB. Giữ nguyên APP_KEY của hệ thống đã có dữ liệu. Sao lưu trước khi nâng cấp. Bản cập nhật dùng lược đồ do Laravel migrations quản lý. Nếu chỉ có bộ bảng tạo từ các script T-SQL thực nghiệm, hãy dùng một database Laravel riêng để kiểm tra trước.

### Docker Compose và SQL Server 2022 Express

Chạy cả ứng dụng, tác vụ định kỳ và kiểm thử trong Docker Desktop ở chế độ Linux containers. Các lệnh bên dưới dùng PowerShell tại thư mục Ecommerce_WEB.

Compose của ứng dụng dùng tên `techshop`, volume `techshop_sqlserver_data` và database mặc định `TechShopDB`. Tên cũ `ecommerce_web` có thể đã được dùng ở dự án khác. Khi đổi tên, Compose tạo volume riêng. Dữ liệu cũ vẫn ở volume ban đầu. Kiểm tra bằng `docker compose ls -a` và `docker volume ls` trước khi nâng cấp. Không dùng `down -v` cho dự án chứa dữ liệu cần giữ.

#### Chuẩn bị lần đầu

Nếu chưa có .env, sao chép từ .env.example. Đặt MSSQL_SA_PASSWORD riêng cho máy phát triển trước khi tạo volume và giữ nguyên khi dùng lại volume. Compose truyền mật khẩu này cho app và scheduler. Chỉ tạo APP_KEY cho hệ thống mới khi khóa đang trống.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
docker compose build app
docker compose run --rm --no-deps app composer install
# Chỉ chạy khi APP_KEY còn trống
docker compose run --rm --no-deps app php artisan key:generate
```

#### Khởi tạo hoặc nâng cấp dữ liệu

Với hệ thống đang hoạt động, dừng app và scheduler rồi sao lưu trước khi chạy migration. Lệnh tạo database dưới đây dành cho lần đầu với tên mặc định. Bỏ qua lệnh này nếu đã có database. Nếu cần dùng lại dữ liệu cũ, hãy khôi phục bản sao vào đúng volume trước khi nâng cấp.

```powershell
docker compose up -d --wait sqlserver
"IF DB_ID('TechShopDB') IS NULL CREATE DATABASE TechShopDB" | docker compose exec -T sqlserver sh -c 'export SQLCMDPASSWORD=$MSSQL_SA_PASSWORD; exec /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -C -b'
docker compose run --rm --no-deps app php artisan migrate
docker compose run --rm --no-deps app php artisan migrate:status
```

Chỉ dùng `docker compose run --rm --no-deps app php artisan db:seed` cho database mẫu trống. Chạy lại seeder có thể đổi tài khoản và số lượng tồn kho.

#### Khởi động thường ngày

```powershell
docker compose up -d
docker compose ps
docker compose exec app php artisan schedule:list
docker compose logs --tail 15 scheduler
```

Mở http://127.0.0.1:8000. Cổng web và SQL Server chỉ mở trên máy hiện tại. Nếu đổi APP_PORT, cập nhật cả APP_URL và SANCTUM_STATEFUL_DOMAINS. Khi sửa .env, chạy `docker compose up -d --force-recreate app scheduler` để nạp lại cấu hình. Tác vụ `orders:expire` được lên lịch mỗi 10 giây. TechShop kiểm tra hạn 5 phút ngay khi nhận giao dịch, kể cả khi tác vụ chưa kịp hủy đơn.

### Lưu ý dữ liệu

- Migration 000023 bổ sung lịch sử kho và tài khoản, nhóm thuộc tính, phiên bản yêu thích, vận đơn, sổ giao dịch, trạng thái trả hàng và kết quả các yêu cầu đã lưu.
- Mục yêu thích cũ chỉ biết mẫu. Khi có nhiều phiên bản, migration ưu tiên phiên bản đang bán, còn hàng và có giá thấp nhất. Bảng cũ vẫn được giữ. Các phiên bản cũ chưa có nhóm dùng tên phiên bản làm lựa chọn.
- Trước khi áp dụng trên dữ liệu cũ, kiểm tra đơn VietQR đang chờ nhưng chưa có hạn thanh toán và đơn đã giao cho nhà vận chuyển nhưng chưa có vận đơn. Hệ thống không suy đoán thời điểm thanh toán hoặc tự tạo lịch sử vận chuyển cho các đơn này.
- Đặt hàng, hủy đơn và ghi nhận tiền sử dụng giao dịch Laravel trên SQL Server. Các thủ tục T-SQL thử nghiệm cũ không xử lý các quy tắc mới. Tránh gọi trực tiếp để cập nhật đơn. Cờ TECHSHOP_USE_SQLSRV_SP vẫn áp dụng cho phần tra cứu chi tiết báo cáo SQL Server.
- Cần giữ APP_KEY khi chuyển máy vì kết quả của yêu cầu lặp được mã hóa bằng khóa này.

## 2. Chức năng theo SRS

| Mục | Chức năng | Cách kiểm tra chính |
|---|---|---|
| 3.2.1 | Tài khoản, hồ sơ, địa chỉ | Xác minh email, đăng nhập, đổi và đặt lại mật khẩu, lưu địa chỉ bằng chữ hoặc kèm tọa độ. |
| 3.2.2 | Tra cứu | Tìm tên hoặc thương hiệu, gợi ý tối đa 4 mẫu còn hàng, lọc theo cùng một phiên bản và chọn lại cấu hình. |
| 3.2.3 | Giỏ hàng và Mua ngay | Giỏ có tối đa 99 chiếc mỗi phiên bản. Mua ngay dùng riêng phiên bản đang chọn. Thử đăng nhập khi đã có giỏ trên trình duyệt. |
| 3.2.4 | Yêu thích | Lưu hai phiên bản cùng mẫu, tạm ẩn một phiên bản rồi mở bán lại. |
| 3.2.5 | Voucher | Chọn, đổi hoặc bỏ mã. Kiểm tra mức tối thiểu, lượt dùng và tiền sau giảm. |
| 3.2.6 | Đặt và theo dõi đơn | Kiểm tra thông tin từ hồ sơ, tối đa 20 sản phẩm, COD tối đa 50 triệu đồng sau giảm. Thay đổi đơn trước khi xác nhận để kiểm tra yêu cầu xem lại. |
| 3.2.7 | Xử lý đơn | Chủ cửa hàng xác nhận COD, soạn hàng, báo thiếu/hỏng, tạo vận đơn hoặc hủy trước khi bàn giao. |
| 3.2.8 | Vận chuyển | Kiểm tra lấy hàng, giao thành công, khách từ chối, danh sách chờ nhận lại và xác nhận đã nhận đủ. |
| 3.2.9 | Thanh toán | Kiểm tra hết hạn VietQR, trả tiền trước, đối soát COD, hoàn tiền và thông báo lặp. |
| 3.2.10 | Danh mục và sản phẩm | Phiên bản mới mặc định ẩn. Nhập thuộc tính theo dạng Màu=Đen; Bộ nhớ=256 GB với tối đa 3 nhóm. Dùng cùng tên và thứ tự nhóm cho từng phiên bản. Khi mẫu chỉ có một phiên bản, có thể để trống. |
| 3.2.11 | Kho | Tách nhập thêm và điều chỉnh có lý do. Xem lịch sử từng SKU và lọc hàng hết hoặc sắp hết. |
| 3.2.12 | Quản lý voucher | Mã cố định sau khi tạo, một lượt mỗi khách. Kiểm tra phần trăm, tiền đồng, khoảng thời gian và số lượt. |
| 3.2.13 | Tài khoản khách | Chủ cửa hàng khóa có lý do, mở khóa, xem lịch sử. Phiên cũ không được dùng lại sau khi mở khóa. |
| 3.2.14 | Báo cáo | Tổng thực thu toàn kỳ và báo cáo theo ngày Việt Nam. Báo cáo mặc định từ đầu tháng đến hôm nay. Nhóm theo danh mục và thương hiệu hiển thị tiền hàng trước voucher. |

## 3. Thử các dịch vụ mô phỏng

### Email và bản đồ

Với APP_ENV=local và MAIL_MAILER=log, thư xác minh và khôi phục được ghi vào storage/app/private/mailbox. Mở liên kết trong tệp thư trên máy phát triển. Liên kết hết hiệu lực sau 30 phút hoặc sau khi dùng. Tệp thư chứa liên kết bí mật nên không đưa vào Git hay thư mục public.

Bản đồ chỉ tải khi mở mục chọn vị trí. Leaflet tải từ unpkg, dữ liệu bản đồ dùng OpenStreetMap. Bấm Tìm sẽ gửi nội dung ô tìm kiếm đến Nominatim. Chỉ nên nhập khu vực cần tìm, sau đó kéo ghim và xác nhận địa chỉ bằng chữ. Khi mất mạng có thể lưu địa chỉ bằng chữ.

### Thanh toán và giao hàng

QR có nội dung TECHSHOP-SIM và không tạo giao dịch ngân hàng. Vận đơn và phản hồi hủy vận đơn hiện được mô phỏng đồng bộ trong ứng dụng. Dùng mã đơn thực tế thay cho ORD-00000001 trong các lệnh. Các lệnh mô phỏng chỉ hoạt động ở local và testing.

| Quy trình | Thao tác |
|---|---|
| AD-01 Đặt hàng | Cập nhật hồ sơ, chọn giỏ hàng hoặc Mua ngay, chọn voucher và phương thức thanh toán. Ghi lại mã đơn. |
| AD-02 Thanh toán VietQR | Trong 5 phút chạy `docker compose exec app php artisan shop:simulate ORD-00000001 vietqr`. Dùng --amount=100 để thử sai tiền hoặc bỏ qua để thử hết hạn. |
| AD-03 Hủy đơn | Khách hủy COD đang chờ hoặc đơn đã xác nhận trước khi soạn. Với đơn đang soạn, chỉ chủ cửa hàng có thể hủy trước khi bên vận chuyển lấy hàng. |
| AD-04 Bàn giao | Chủ cửa hàng xác nhận COD nếu cần, bắt đầu soạn và tạo vận đơn. Chạy `docker compose exec app php artisan shop:simulate ORD-00000001 picked_up`. |
| AD-05 Giao thành công | Chạy `docker compose exec app php artisan shop:simulate ORD-00000001 delivered`. Với COD, chạy thêm `docker compose exec app php artisan shop:simulate ORD-00000001 cod`. Có thể thử thứ tự ngược lại sau khi lấy hàng. |
| AD-05 Khách từ chối | Dùng đơn khác đã lấy hàng. Chạy `docker compose exec app php artisan shop:simulate ORD-00000002 refused`. Lọc Giao thất bại trong quản trị, xác nhận nhận đủ để hoàn kho và hoàn tiền VietQR. Lượt voucher vẫn được tính. |

Khi TECHSHOP_PAYMENT_AVAILABLE=false, đơn chờ xác minh không bị hủy. Sau khi dịch vụ hoạt động lại, tác vụ kiểm tra sổ giao dịch mô phỏng trước khi hủy. Không dùng bộ mô phỏng cho tiền thật.

### Gửi qua Postman

Đặt TECHSHOP_SIMULATION_TOKEN trong .env trên máy thử nghiệm bằng chuỗi ngẫu nhiên riêng dài ít nhất 32 ký tự. Để trống sẽ tắt API này. Dùng Bearer Token và gửi POST /api/simulation/{orderNumber} với JSON. Không đưa token vào mã giao diện.

```json
{"event":"vietqr","reference":"TEST-0001","amount":4890000}
```

Với picked_up, delivered hoặc refused, gửi event và tracking. Với cod, gửi thêm reference, amount và transferred_at ở dạng 2026-12-16T16:00:00+07:00. Thời điểm phải thuộc khoảng từ khi đặt đơn đến hiện tại. Mỗi giao dịch có một mã riêng. Mã đơn trên URL là mã thanh toán.

Khi gọi API đặt hàng trực tiếp, gửi POST /api/orders/preview với voucher_code nếu có và cặp variant_id, quantity nếu Mua ngay. Dùng quote_hash và thông tin hồ sơ trả về khi gọi POST /api/orders/checkout. Giữ cùng Idempotency-Key khi gửi lại cùng yêu cầu. Đổi mã khi xác nhận nội dung mới. Giao diện sinh mã cho thao tác đặt, hủy, tạo vận đơn, xác nhận trả hàng và cập nhật kho.

## 4. Kiểm tra và giới hạn

### Chạy bộ kiểm thử riêng

Sau khi dựng image và cài thư viện trong Docker, chạy hai lệnh sau từ Ecommerce_WEB.

```powershell
docker compose -f docker-compose.test.yml run --rm tests
docker compose -f docker-compose.test.yml down
```

Compose kiểm thử dùng mạng nội bộ, SQL Server riêng và database tạm `TechShopTest`. Dữ liệu kiểm thử mất khi dừng và xóa container SQL bằng lệnh down trên. Mã nguồn và thư viện được gắn ở chế độ chỉ đọc. Trước khi PHPUnit làm mới dữ liệu, bộ kiểm thử xác minh môi trường, máy chủ, driver và tên database thực tế.

### Phạm vi đã kiểm tra

- Ngày 16/12/2026, bộ kiểm thử trên Docker đạt 67/67 bài với 384 phép kiểm tra. Đã dựng lại image từ Dockerfile và kiểm tra đủ 23 migration trên database mẫu.
- Khi thử qua HTTP, hai lần gửi cùng mã yêu cầu chỉ tạo một đơn. Với hai đơn mẫu, tồn kho giảm từ 20 xuống 18. Đơn COD đã giao và nhận tiền được ghi nhận 29.990.000 đồng. Đơn VietQR hết hạn sau 5 phút, scheduler hủy sau hạn khoảng 9 giây và hoàn kho một lần, đưa tồn kho về 19.
- PHP 8.4, SQL Server 2022 Express và driver pdo_sqlsrv trong Docker. Đã kiểm tra cài mới, hạ và nâng lại migration 000023 trên dữ liệu mẫu, chuyển mục yêu thích, trigger lịch sử đơn, báo cáo qua view SQL Server, đăng nhập và đặt hàng qua HTTP.
- Trong một lần gửi đồng thời 20 yêu cầu GET /api/products từ bên trong container, cả 20 trả HTTP 200 và có dữ liệu. Thời gian phản hồi ở phân vị 95 là 4,12 giây. Đây là phép đo đơn lẻ trên máy phát triển, chưa đại diện cho tải sử dụng hỗn hợp.
- Ngân hàng và vận chuyển dùng sự kiện mô phỏng. Chưa kiểm tra SMTP, bản đồ trực tuyến, giao diện trên thiết bị di động hoặc toàn bộ yêu cầu hiệu năng. Chưa thử phản hồi đến trễ từ đơn vị vận chuyển độc lập.
- Với dữ liệu cục bộ, sao lưu thủ công bằng cách tạm dừng cập nhật và scheduler, tạo bản sao database bằng công cụ của hệ quản trị, sao chép storage/app/public/products và các ảnh nhập từ nguồn khác. Đặt cùng mã thời điểm cho database và thư mục ảnh. Giữ bản sao APP_KEY ở nơi bảo mật. Khôi phục thử vào môi trường riêng từ cùng bộ, đối chiếu SKU, ảnh chính, ảnh phiên bản và đơn hàng trước khi sử dụng. Chưa thử phục hồi dữ liệu thật.
