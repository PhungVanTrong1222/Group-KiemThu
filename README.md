# TechShop

## Chạy lần đầu trên Windows

Cài Git và Docker Desktop, mở Docker Desktop ở chế độ Linux containers. Cần mạng để tải image và thư viện lần đầu. Mở PowerShell tại thư mục muốn lưu dự án rồi chạy lần lượt các lệnh dưới đây. Nếu đã clone, chỉ cần mở PowerShell trong thư mục chứa `setup.ps1` và chạy lệnh cuối.

```powershell
git clone https://github.com/PhungVanTrong1222/Group-KiemThu.git
Set-Location Group-KiemThu
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\setup.ps1
```

Lệnh cuối chỉ đặt chính sách chạy script cho tiến trình PowerShell vừa mở. Nếu máy đã cho phép chạy script cục bộ, có thể dùng trực tiếp `.\setup.ps1`.

Script tạo `.env` riêng, dựng ứng dụng, cài thư viện, chờ SQL Server, khởi tạo TechShopDB và nhập danh mục kèm ảnh. Khi hiện **TechShop đã sẵn sàng**, mở các địa chỉ script in ra. Mặc định là [cửa hàng](http://127.0.0.1:8000), [quản trị](http://127.0.0.1:8000/admin) và [mô phỏng thanh toán, giao hàng](http://127.0.0.1:8001).

| Tài khoản mẫu trên máy mới | Email | Mật khẩu ban đầu |
| --- | --- | --- |
| Chủ cửa hàng | `admin@techshop.vn` | `admin123` |
| Khách hàng | `customer@example.com` | `customer123` |

Các tài khoản này chỉ dùng cục bộ. Mỗi máy có dữ liệu riêng. Đơn hàng, người dùng và ảnh tải lên từ máy khác không được sao chép. Không chia sẻ `.env` hoặc đưa tệp này lên Git.

- **Cổng đang bận** — Khi tạo `.env`, script tự dò cổng trống gần 8000, 8001 và 1433. Có thể chọn trước bằng `.\setup.ps1 -WebPort 8080 -SimulatorPort 8081 -SqlPort 14330`. Nếu cổng thay đổi, cập nhật `base_url` và `simulator_url` trong Postman.
- **Cài đặt bị ngắt** — Đợi Docker hoặc mạng hoạt động rồi chạy lại script trong cùng thư mục. Giữ nguyên `.env` và các volume. Nếu có volume cũ nhưng thiếu `.env`, script sẽ dừng để bạn khôi phục đúng cấu hình.
- **Máy đã có dữ liệu** — Script giữ nguyên `.env`, không chạy lại seed hoặc nhập danh mục trên database đã khởi tạo. Việc nâng cấp cấu trúc database cũ thực hiện riêng sau khi sao lưu. Không chạy `migrate:fresh` hoặc `docker compose down -v` trên máy cần giữ dữ liệu.

## Khởi động với dữ liệu hiện có

```powershell
docker compose up -d
docker compose ps
```

Giữ nguyên tệp `.env` ở thư mục gốc, đặc biệt là `APP_KEY` và mật khẩu SQL Server. Hai container Laravel cùng đọc tệp này. Dữ liệu SQL Server nằm trong volume `techshop_sqlserver_data`. Ảnh sản phẩm nằm trong volume `techshop_product_images`. Lần khởi động đầu tiên với volume mới, `app` sao chép và so sánh nội dung `backend/storage/app/public` trước khi công bố thư mục ảnh. Các lần sau dùng trực tiếp volume. Giữ bản gốc để dự phòng và sao lưu cả hai volume trước khi chuyển máy. Dùng `docker compose stop` để dừng mà vẫn giữ dữ liệu.

Xem [kiến trúc ứng dụng](docs/architecture.md) để tra cứu cách các trang gọi API và phạm vi của từng mô-đun.

Nếu máy đã có volume thư viện Composer và còn chạy phiên bản Artisan Serve, chuyển đồng thời các dịch vụ bằng lệnh dưới đây. Giữ nguyên SQL Server và các volume hiện có. Nếu máy chưa có volume thư viện, xem [Sửa backend](#sửa-backend) để cài đặt trước.

```powershell
docker compose up -d --build --no-deps --wait app scheduler frontend simulator
```

Nếu nâng cấp từ phiên bản đã có bảng `shipments` và `payment_events`, hãy [sao lưu dữ liệu](#sao-lưu-và-khôi-phục) rồi chạy một lần các lệnh sau. Giữ nguyên dữ liệu hiện có, bỏ qua bước khởi tạo trên máy mới.

```powershell
docker compose up -d --build app scheduler simulator frontend
docker compose exec -T app php artisan migrate --path=database/migrations/2026_12_18_000024_add_workflow_indexes.php
docker compose exec -T app php artisan provider:status
```

Đăng nhập bằng tài khoản chủ cửa hàng ở [TechShop](http://127.0.0.1:8000/login) rồi mở [bảng điều khiển dịch vụ](http://127.0.0.1:8001) trong cùng trình duyệt. Xem [hướng dẫn thanh toán, vận chuyển và đối soát COD](docs/simulator.md).

## Các thành phần

| Thành phần | Trách nhiệm |
| --- | --- |
| `frontend/` | HTML, CSS, JavaScript thuần. Nginx phục vụ trang, ảnh công khai và chuyển các yêu cầu API sang Laravel. |
| `backend/` | PHP-FPM 8.4 chạy Laravel với OPcache. Các mô-đun xác thực, phân quyền, nghiệp vụ và dữ liệu nằm ở `app/Modules`. |
| `scheduler` | Chạy cùng mã Laravel với `app`. Lịch trong `backend/routes/console.php` kiểm tra đơn VietQR hết hạn mỗi 10 giây, kể cả khi khách đóng trang. |
| `simulator/` | Dịch vụ Node.js riêng trên cổng 8001. Gửi kết quả thanh toán và vận chuyển qua API nội bộ, lưu nhật ký riêng. |
| `sqlserver` | SQL Server Express. Docker tự khởi động lại dịch vụ cùng ứng dụng trừ khi bạn chủ động dừng nó. |
| [docs/openapi.json](docs/openapi.json) | Các đường dẫn, tham số và phản hồi API v1. |
| [docs/postman/](docs/postman/README.md) | Collection, Environment và hướng dẫn gọi API trên Docker bằng Postman. |

### Sửa giao diện

- Khai báo URL, tiêu đề và tệp riêng của trang trong `frontend/src/pages.json`. Đặt HTML ở `src/pages/customer` hoặc `src/pages/admin`. Các trang dùng chung khung ở `src/layouts` và thành phần ở `src/components`.
- Mã điều khiển trang nằm trong `frontend/assets/js/pages` và `admin`. Gọi phương thức ở `services`. Tệp `core/api.js` xử lý yêu cầu và lỗi. `core/session.js` quản lý CSRF. Các trang dùng `import` để nạp hàm và dịch vụ cần thiết.
- Docker chạy `build.mjs` bằng Node để kiểm tra liên kết ES module, ghép HTML và tạo quy tắc URL cho Nginx. Trình duyệt chạy JavaScript thuần. Thư viện giao diện được đóng gói khi build. Bản đồ và tra cứu địa chỉ vẫn cần mạng.

Sau khi thay đổi frontend, dựng lại riêng dịch vụ này.

```powershell
docker compose up -d --no-deps --build frontend
```

### Cấu hình chung

Các giới hạn nằm trong `.env.example`. Docker Compose cấp cùng giá trị cho Laravel và quá trình dựng giao diện. Khi thay đổi `MAX_ORDER_ITEMS`, `MAX_CART_QUANTITY`, `VIETQR_MINUTES` hoặc `MAX_IMAGE_MB`, chạy `docker compose up -d --build --no-deps app scheduler frontend`. Mức tải ảnh tối đa hiện tại của PHP là 10 MB. Nếu tăng giới hạn, cần cập nhật cả `backend/docker/php.ini` và `frontend/nginx.conf` cho phù hợp.

`FRONTEND_URL` mặc định lấy từ `APP_URL`. Hai đường dẫn `FRONTEND_ACCOUNT_PATH` và `FRONTEND_LOGIN_PATH` lần lượt trỏ tới trang xác minh email và đăng nhập.

### Sửa backend

Các mô-đun nghiệp vụ gồm Identity, Catalog, Favorite, Cart, Voucher, Inventory, Order, Payment, Shipping và Report. Các gợi ý tìm kiếm thuộc Catalog. Order điều phối việc đặt hàng, hủy, thanh toán và vận chuyển trong giao dịch SQL. Mã dùng chung nằm ở `app/Shared`.

Đường dẫn bắt đầu tại `backend/routes/api.php`. Website gọi `/api/v1`. Đường dẫn cũ `/api` vẫn dùng chung mã xử lý để tương thích. `routes/web.php` phục vụ ảnh riêng tư và kiểm tra phiên trước khi Nginx trả trang quản trị. Mỗi API quản trị kiểm tra quyền tương ứng ở backend.

Khi thay đổi hợp đồng API, cập nhật OpenAPI cùng mã nguồn. Giữ tương thích với các ứng dụng đang dùng v1. Nếu cần đổi định dạng dữ liệu theo cách không tương thích, tạo phiên bản mới và duy trì v1 trong thời gian chuyển đổi. Website hiện dùng phiên và cookie Sanctum cùng tên miền. Ứng dụng di động độc lập cần bổ sung cách đăng nhập phù hợp.

Mã PHP được gắn trực tiếp vào container. OPcache kiểm tra thay đổi theo chu kỳ 2 giây. Sau khi sửa controller, service hoặc route, đợi khoảng 2 giây rồi tải lại trang. Khi sửa `backend/docker/php.ini`, khởi động lại `app` và `scheduler`. Khi sửa `backend/docker/fpm.conf` hoặc Dockerfile của backend, chạy `docker compose up -d --build --no-deps --wait app scheduler`.

Hai dịch vụ `app` và `scheduler` đọc thư viện Composer từ volume `techshop_php_vendor` để giảm thời gian đọc tệp trên Docker Desktop. Thư mục `backend/vendor` trên máy không cập nhật volume này. Khi chuyển từ cấu hình cũ sang volume hoặc khi `composer.lock` thay đổi, chạy tại thư mục chứa `docker-compose.yml` với tệp `.env` hiện có.

```powershell
docker compose run --rm --no-deps app composer install --no-interaction --prefer-dist --optimize-autoloader
docker compose up -d --no-deps --force-recreate app scheduler
```

Khi khởi động, `app` tạo bộ nhớ đệm cấu hình Laravel trong RAM riêng của container. Thay đổi mã nghiệp vụ vẫn được nhận trực tiếp. Sau khi sửa `backend/config`, tệp `.env` hoặc tác vụ định kỳ, chạy lại hai tiến trình. Nếu biến trong `.env` được Docker Compose truyền qua `environment`, dùng `docker compose up -d --no-deps --force-recreate app scheduler` để nạp lại các biến đó.

```powershell
docker compose restart app scheduler
docker compose exec app php artisan route:list --path=api/v1
docker compose exec app php artisan schedule:list
```

Khi trang mở được nhưng không tải được sản phẩm, dùng `docker compose ps -a` để xem cả các dịch vụ đã dừng. Nếu `sqlserver` đang dừng, chạy `docker compose start sqlserver` và đợi trạng thái `healthy`. Để xem các lượt xử lý VietQR gần nhất, dùng `docker compose logs --tail 10 scheduler`.

## Sao lưu và khôi phục

Chạy từ PowerShell khi `app` và `sqlserver` đang hoạt động. Tạm ngừng cập nhật danh mục và ảnh trong lúc sao lưu vì SQL Server và thư mục ảnh được sao chép lần lượt.

```powershell
.\ops\TechShopData.ps1 -Action Backup
```

Lệnh in mã bản sao và lưu `TechShopDB.bak`, `images.tar.gz`, `checksums.json` trong `backups/<mã bản sao>`. Bảo vệ thư mục này vì có dữ liệu khách hàng. Cất riêng `.env` và giữ nguyên `APP_KEY` để giải mã các phản hồi đã lưu. Bản sao không gồm phiên đăng nhập, khóa ký và nhật ký của simulator.

Để kiểm tra một bản sao do chính bạn tạo, nhập mã thư mục khi được hỏi. `Verify` đối chiếu SHA-256, kiểm tra bản sao SQL bằng `RESTORE VERIFYONLY` và đọc danh sách tệp ảnh.

```powershell
$snapshot = Read-Host 'Mã bản sao'
.\ops\TechShopData.ps1 -Action Verify -Snapshot $snapshot
```

Chỉ chạy lệnh sau khi cần tạo **bản khôi phục riêng**. Lệnh yêu cầu tên cơ sở dữ liệu mới bắt đầu bằng `TechShopRestore_` và bản sao có tên tệp logic `TechShopDB`, `TechShopDB_log`. Ảnh được giải nén vào volume mới `techshop_restore_images_<mã>`. Ứng dụng vẫn dùng dữ liệu cũ. Kiểm tra cả cơ sở dữ liệu và volume ảnh mới trước khi cân nhắc chuyển sang bản khôi phục.

```powershell
.\ops\TechShopData.ps1 -Action RestoreCopy -Snapshot $snapshot -Target TechShopRestore_Review
```
