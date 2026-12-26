# TechShop API trong Postman

Collection có **60 thao tác trên 53 đường dẫn API v1**. Ngoài ra còn 13 yêu cầu hỗ trợ cho kết nối, ảnh, phiên đăng nhập và dịch vụ mô phỏng. Mỗi thao tác được tính theo cặp phương thức HTTP và đường dẫn.

## Bắt đầu

1. Nếu TechShop đã được thiết lập, mở Docker Desktop và chạy `docker compose up -d` trong thư mục `Ecommerce_WEB`. Kiểm tra các dịch vụ bằng `docker compose ps`.
2. Trong Postman Desktop, chọn **Import** và chọn cùng lúc hai tệp `TechShop.postman_collection.json` và `TechShop.postman_environment.json`. Nếu nhận được ZIP, giải nén trước.
3. Chọn môi trường **TechShop · Docker**. Mở **TechShop API → 00 → Kiểm tra máy chủ TechShop** và bấm **Send**. Kết quả mong đợi là HTTP 200.
4. Mở **02 → Tìm kiếm và lọc sản phẩm**. Trong **Params**, đánh dấu `q` để tìm theo biến `keyword` hoặc nhập từ khóa khác rồi bấm **Send**. Để xem chi tiết, chép `data[].slug` vào `product_slug` và gửi **Chi tiết sản phẩm**.

Địa chỉ mặc định của web là `http://127.0.0.1:8000`. Dịch vụ mô phỏng dùng `http://127.0.0.1:8001`. Nếu đổi cổng, cập nhật `base_url` và `simulator_url` trong Environment. Giữ cùng tên máy, không thêm dấu / cuối URL. Nếu dùng Postman trên trình duyệt, chọn Desktop Agent để truy cập máy cục bộ.

## Tìm endpoint

| Nhóm | Nội dung | API v1 | Hỗ trợ |
| --- | --- | ---: | ---: |
| 00 | Kiểm tra máy chủ, lấy cookie CSRF và đọc ảnh theo mã | 0 | 3 |
| 01 | Tài khoản và hồ sơ | 8 | 0 |
| 02 | Danh mục, thương hiệu, tìm kiếm, chi tiết và gợi ý | 5 | 0 |
| 03–04 | Giỏ hàng và phiên bản yêu thích | 8 | 0 |
| 05 | Kiểm tra voucher, xem trước, đặt, theo dõi và hủy đơn | 6 | 0 |
| 06–07 | Quyền quản trị, danh mục, sản phẩm, ảnh và tồn kho | 17 | 0 |
| 08–10 | Đơn hàng, khách hàng, voucher, giao dịch và báo cáo | 12 | 0 |
| 11 | Quyền mở bảng điều khiển và API ở cổng 8001 | 1 | 5 |
| 12 | API mô phỏng cũ, mặc định tắt | 1 | 0 |
| 13–14 | Hai chiều trao đổi nội bộ giữa Laravel và dịch vụ mô phỏng | 2 | 5 |
| **Tổng** | **73 yêu cầu** | **60** | **13** |

Đường dẫn chuẩn dùng `api_prefix = api/v1`. Đổi thành `api` nếu cần gọi 56 đường dẫn tương thích cũ, sau đó đặt lại `api/v1`. Bốn thao tác kiểm tra quyền và trao đổi nội bộ chỉ có ở v1 nên giữ nguyên đường dẫn. Các tệp tĩnh do Nginx phục vụ và các trang HTML nằm ngoài danh sách API.

## Đăng nhập và quyền ghi

1. Gửi **00 → Lấy cookie CSRF**. HTTP 204 kèm cookie là thành công. Để Postman tự quản lý cookie. Collection đọc cookie mới nhất và gắn `X-XSRF-TOKEN` cho các thao tác cần xác thực CSRF.
2. Điền `email` và `password` bằng giá trị cục bộ của **tài khoản đã có**. Gửi **01 → Đăng nhập**, sau đó **Thông tin tài khoản hiện tại** để kiểm tra. Nếu tài khoản có giỏ khách trên cùng phiên, đăng nhập có thể gộp giỏ.
3. Khi đổi tài khoản, gửi **Đăng xuất**, lấy lại cookie và điền thông tin mới. Đăng xuất thành công xóa biến mật khẩu và mã báo giá. Không chia sẻ tệp môi trường đã điền thông tin, cookie, token hoặc địa chỉ cá nhân.

**Không bấm Run collection để gọi toàn bộ thư mục.** Một số yêu cầu có thể tạo đơn, hủy đơn, khóa tài khoản, đổi giá hoặc thay đổi tồn kho. Mặc định `allow_writes = false` để chặn thao tác ghi nghiệp vụ. Vẫn có thể đăng nhập, đăng xuất, xem trước đơn và kiểm tra voucher. Chỉ đặt `allow_writes = true` khi đã kiểm tra đúng tài khoản, mã đối tượng và Body, rồi chuyển về `false` sau khi gửi. Nếu Postman bỏ qua yêu cầu, mở **Postman Console** để xem lý do.

## Các luồng thường dùng

- **Giỏ hàng** — Lấy `variant_id` từ `data.variants[].id` của chi tiết sản phẩm. Khi sửa hoặc xóa một dòng, dùng `item_id` từ `data.items[].id` của giỏ. Hai mã này khác nhau.
- **Đặt hàng** — Đăng nhập và gửi **05 → Xem trước đơn hàng**. Body `{}` dùng cả giỏ. Mua ngay cần gửi cùng `variant_id` và `quantity` ở cả hai bước xem trước và đặt hàng. Nếu dùng voucher, thêm cùng `voucher_code` ở cả hai bước. Postman tự lưu `quote_hash`. Điền `fullname`, `phone`, `address` khớp với `data.shipping_address`, chọn `payment_method` trong `data.available_payment_methods`. Kiểm tra tổng tiền trước khi đặt. Khi tạo thành công, Postman lưu `order_number`.
- **Gửi lại khi mất phản hồi** — Với yêu cầu có `Idempotency-Key`, chép ngay `last_request_key` sang `idempotency_key` để gửi lại đúng yêu cầu cũ. Giữ nguyên URL và Body. Xóa `idempotency_key` trước thao tác mới để Postman tự tạo mã khác.
- **Quản trị** — Dùng đúng vai trò chủ cửa hàng. Lấy các mã `category_id`, `product_id`, `variant_id`, `image_id`, `voucher_id`, `customer_id` từ danh sách hoặc chi tiết tương ứng. Khi tải ảnh, chọn tệp tại **Body → form-data → image**.
- **Thanh toán và giao hàng** — Đăng nhập bằng tài khoản chủ cửa hàng, mở nhóm 11, kiểm tra quyền rồi chọn **Tra cứu tác vụ**. Nhóm `group` nhận `vietqr`, `shipping`, `cod`, `returns` hoặc `refunds`. Trước khi gửi sự kiện, điền `event_id` là UUID mới viết thường, `order_number` và dữ liệu đúng theo tác vụ. VietQR dùng `amount`. Lấy hàng, giao hàng, từ chối và trả kiện dùng `tracking`. COD cần cả hai, tối đa 25 đơn mỗi đợt. Nếu chưa rõ kết quả, xem nhật ký trước khi gửi lại. Sự kiện hợp lệ thay đổi dữ liệu đơn trong TechShop.

Nhóm 12 dùng Bearer token riêng khi kênh cũ được bật. Nhóm 13 và 14 lưu mẫu giao tiếp có chữ ký, cần đúng mạng và chữ ký của dịch vụ gửi. Cổng nội bộ `frontend:8081` chỉ truy cập được trong Docker. Khi thao tác trên máy cá nhân, dùng nhóm 11 để dịch vụ tự ký. Không đưa khóa ký vào Postman và không mở thêm cổng.

## Khi gặp lỗi

| Kết quả | Cách kiểm tra |
| --- | --- |
| Không kết nối được | Kiểm tra Docker, cổng, Environment và Desktop Agent. |
| 401 hoặc 403 | Kiểm tra phiên, vai trò và quyền của tài khoản. |
| 419 | Lấy lại cookie CSRF, kiểm tra cùng tên máy và đăng nhập lại nếu hết phiên. |
| 409 | Xem mã lỗi. Với `QUOTE_CHANGED`, xem lại đơn. Với `IDEMPOTENCY_CONFLICT`, kiểm tra mã và nội dung yêu cầu. |
| 422 | Xem `error.details`, kiểm tra biến, kiểu dữ liệu và các trường bắt buộc. |

Trong thư mục dự án `Ecommerce_WEB`, xem `docs/openapi.json` và `docs/simulator.md` để đối chiếu. Tham khảo [nhập dữ liệu vào Postman](https://learning.postman.com/docs/getting-started/importing-and-exporting/importing-data/), [quản lý cookie](https://learning.postman.com/docs/tests-and-scripts/write-scripts/postman-sandbox-reference/pm-cookies/) và [bỏ qua yêu cầu bằng script](https://learning.postman.com/docs/tests-and-scripts/write-scripts/postman-sandbox-reference/pm-execution/).
