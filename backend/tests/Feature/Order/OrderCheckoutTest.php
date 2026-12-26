<?php

namespace Tests\Feature\Order;

use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class OrderCheckoutTest extends TestCase
{
    protected ?User $customer = null;

    protected ?User $admin = null;

    private function address(): array
    {
        return ['fullname' => 'Nguyễn Văn A', 'phone' => '0987654321', 'address' => '123 Đường ABC, Hà Nội'];
    }

    private function place(array $data)
    {
        $this->actingAs($this->customer);
        $hash = $this->postJson('/api/orders/preview', $data)->json('data.quote_hash');

        return $this->postJson('/api/orders/checkout', $data + $this->address() + ['quote_hash' => $hash]);
    }

    protected function setUp(): void
    {
        parent::setUp();

        $this->customer = User::where('email', 'customer@example.com')->first();
        if (! $this->customer) {
            $customerRoleId = DB::table('roles')->where('code', 'customer')->value('id');
            $now = Carbon::now('UTC')->format('Y-m-d H:i:s.u');
            $userId = DB::table('users')->insertGetId([
                'fullname' => 'Nguyễn Văn A',
                'email' => 'customer@example.com',
                'password_hash' => '$2y$12$e/a/e.8qJ3d1hN1yv0.0qO7b6/2a6.9yQk/qY6.rXv8eO6Wl1kK/q', // customer123
                'role_id' => $customerRoleId,
                'status' => 'Active',
                'created_at' => $now,
                'updated_at' => $now,
            ]);
            $this->customer = User::find($userId);
        }

        DB::table('users')->where('id', $this->customer->id)->update($this->address());
        $this->admin = User::where('email', 'admin@techshop.vn')->first();
    }

    /**
     * Helper chuẩn bị variant và tồn kho
     */
    protected function prepareProductVariant(int $initialStock = 10): object
    {
        $now = Carbon::now('UTC')->format('Y-m-d H:i:s.u');

        $categoryId = DB::table('categories')->where('slug', 'dien-thoai')->value('id');
        if (! $categoryId) {
            $categoryId = DB::table('categories')->insertGetId([
                'name' => 'Điện thoại',
                'slug' => 'dien-thoai',
                'status' => 'Active',
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }

        $productId = DB::table('products')->insertGetId([
            'category_id' => $categoryId,
            'name' => 'Test Phone '.uniqid(),
            'slug' => 'test-phone-'.uniqid(),
            'status' => 'Active',
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        $sku = 'TEST-SKU-'.strtoupper(uniqid());
        $variantId = DB::table('product_variants')->insertGetId([
            'product_id' => $productId,
            'sku' => $sku,
            'variant_name' => '128GB Black',
            'price' => 10000000,
            'sale_price' => 9000000,
            'status' => 'Active',
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        DB::table('inventory')->insert([
            'variant_id' => $variantId,
            'quantity' => $initialStock,
            'updated_at' => $now,
        ]);

        return (object) [
            'product_id' => $productId,
            'variant_id' => $variantId,
            'sku' => $sku,
            'price' => 10000000,
            'sale_price' => 9000000,
        ];
    }

    /**
     * Helper tạo active cart và thêm item
     */
    protected function setupCartWithItem(int $variantId, int $quantity): int
    {
        $now = Carbon::now('UTC')->format('Y-m-d H:i:s.u');

        // Tìm hoặc tạo active cart
        $cart = DB::table('carts')
            ->where('user_id', $this->customer->id)
            ->where('status', 'Active')
            ->first();

        if (! $cart) {
            $cartId = DB::table('carts')->insertGetId([
                'user_id' => $this->customer->id,
                'status' => 'Active',
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        } else {
            $cartId = $cart->id;
            DB::table('cart_items')->where('cart_id', $cartId)->delete();
        }

        DB::table('cart_items')->insert([
            'cart_id' => $cartId,
            'variant_id' => $variantId,
            'quantity' => $quantity,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        return $cartId;
    }

    /**
     * Tạo một đơn VietQR Pending để kiểm thử thao tác đối soát của admin.
     */
    protected function checkoutVietQrOrder(int $variantId, int $quantity): string
    {
        $this->setupCartWithItem($variantId, $quantity);

        $response = $this->place([
            'fullname' => 'Nguyễn Văn A',
            'phone' => '0987654321',
            'address' => '123 Đường ABC, Hà Nội',
            'payment_method' => 'VietQR',
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.payment_method', 'VietQR')
            ->assertJsonPath('data.status', 'Pending');

        return $response->json('data.order_number');
    }

    /**
     * Test checkout thất bại khi giỏ hàng trống (422 EMPTY_CART)
     */
    public function test_checkout_empty_cart_returns_422_error(): void
    {
        // Xóa sạch items trong cart active của user
        $cart = DB::table('carts')
            ->where('user_id', $this->customer->id)
            ->where('status', 'Active')
            ->first();

        if ($cart) {
            DB::table('cart_items')->where('cart_id', $cart->id)->delete();
        }

        $response = $this->place([
            'fullname' => 'Nguyễn Văn A',
            'phone' => '0987654321',
            'address' => '123 Đường ABC, Hà Nội',
            'payment_method' => 'COD',
        ]);

        $response->assertStatus(422)
            ->assertJson([
                'success' => false,
                'error' => [
                    'code' => 'EMPTY_CART',
                ],
            ]);
    }

    /**
     * Test checkout COD thành công, trừ kho đúng và xóa giỏ hàng
     */
    public function test_checkout_cod_success_and_deducts_inventory(): void
    {
        $variant = $this->prepareProductVariant(10);
        $this->setupCartWithItem($variant->variant_id, 2);

        $response = $this->place([
            'fullname' => 'Nguyễn Văn A',
            'phone' => '0987654321',
            'address' => '123 Đường ABC, Hà Nội',
            'payment_method' => 'COD',
            'note' => 'Giao trong giờ hành chính',
        ]);

        $response->assertStatus(201)
            ->assertJson([
                'success' => true,
                'data' => [
                    'status' => 'Pending',
                    'payment_method' => 'COD',
                    'payment_url' => null,
                    'total_amount' => 18000000, // 9,000,000 * 2
                ],
            ]);

        $orderData = $response->json('data');
        $orderNumber = $orderData['order_number'];

        // Kiểm tra tồn kho đã bị trừ từ 10 xuống 8
        $currentStock = DB::table('inventory')->where('variant_id', $variant->variant_id)->value('quantity');
        $this->assertEquals(8, $currentStock);

        // Kiểm tra đơn hàng trong DB
        $orderInDb = DB::table('orders')->where('order_number', $orderNumber)->first();
        $this->assertNotNull($orderInDb);
        $this->assertEquals('Pending', $orderInDb->status);

        // Kiểm tra payments trong DB
        $paymentInDb = DB::table('payments')->where('order_id', $orderInDb->id)->first();
        $this->assertNotNull($paymentInDb);
        $this->assertEquals('COD', $paymentInDb->method);
        $this->assertEquals('Pending', $paymentInDb->status);
        $this->assertDatabaseHas('order_status_histories', [
            'order_id' => $orderInDb->id,
            'actor_user_id' => $this->customer->id,
            'from_status' => null,
            'to_status' => 'Pending',
            'action' => 'checkout_created',
        ]);

        // Kiểm tra giỏ hàng đã được xóa sạch
        $cart = DB::table('carts')->where('user_id', $this->customer->id)->where('status', 'Active')->first();
        $itemsInCart = DB::table('cart_items')->where('cart_id', $cart->id)->count();
        $this->assertEquals(0, $itemsInCart);
    }

    /**
     * Voucher phải được báo giá theo server, lưu vào đơn và hạ số tiền payment.
     */
    public function test_checkout_with_voucher_persists_discount_and_payment_amount(): void
    {
        $variant = $this->prepareProductVariant(5);
        $this->setupCartWithItem($variant->variant_id, 1);
        $now = Carbon::now('UTC')->format('Y-m-d H:i:s.u');
        $code = 'TEST10-'.strtoupper(uniqid());

        $voucherId = DB::table('vouchers')->insertGetId([
            'code' => $code,
            'name' => 'Giảm 10% cho kiểm thử',
            'discount_type' => 'Percentage',
            'discount_value' => 10,
            'max_discount_amount' => 500000,
            'min_order_amount' => 0,
            'usage_limit' => 1,
            'used_count' => 0,
            'per_user_limit' => 1,
            'status' => 'Active',
            'starts_at' => null,
            'ends_at' => null,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        $this->actingAs($this->customer)
            ->postJson('/api/vouchers/preview', ['code' => strtolower($code)])
            ->assertOk()
            ->assertJsonPath('data.code', $code)
            ->assertJsonPath('data.discount_amount', 500000)
            ->assertJsonPath('data.total_amount', 8500000);

        $response = $this->place([
            'fullname' => 'Nguyễn Văn A',
            'phone' => '0987654321',
            'address' => '123 Đường ABC, Hà Nội',
            'payment_method' => 'VietQR',
            'voucher_code' => $code,
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.voucher_code', $code)
            ->assertJsonPath('data.discount_amount', 500000)
            ->assertJsonPath('data.total_amount', 8500000)
            ->assertJsonPath('data.payment.amount', 8500000);

        $orderId = (int) $response->json('data.order_id');
        $this->assertDatabaseHas('voucher_redemptions', [
            'voucher_id' => $voucherId,
            'user_id' => $this->customer->id,
            'order_id' => $orderId,
            'discount_amount' => 500000,
        ]);
        $this->assertSame(1, (int) DB::table('vouchers')->where('id', $voucherId)->value('used_count'));
    }

    /**
     * Test checkout VietQR trả đủ dữ liệu chuyển khoản, vẫn giữ payment Pending
     * và không tạo payment attempt/webhook.
     */
    public function test_checkout_vietqr_returns_transfer_instructions(): void
    {
        $variant = $this->prepareProductVariant(5);
        $this->setupCartWithItem($variant->variant_id, 1);

        $response = $this->place([
            'fullname' => 'Nguyễn Văn A',
            'phone' => '0987654321',
            'address' => '123 Đường ABC, Hà Nội',
            'payment_method' => 'VietQR',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.payment_method', 'VietQR')
            ->assertJsonPath('data.payment.status', 'Pending')
            ->assertJsonPath('data.payment_instructions.simulated', true)
            ->assertJsonPath('data.payment_instructions.amount', 9000000);

        $orderNumber = $response->json('data.order_number');
        $instructions = $response->json('data.payment_instructions');
        $this->assertStringContainsString($orderNumber, $instructions['payload']);

        $order = DB::table('orders')->where('order_number', $orderNumber)->first();
        $this->assertNotNull($order);
        $this->assertEquals(300, Carbon::parse($order->created_at)->diffInSeconds(Carbon::parse($order->payment_expires_at)));

        $payment = DB::table('payments')->where('order_id', $order->id)->first();
        $this->assertEquals('VietQR', $payment->method);
        $this->assertEquals('Pending', $payment->status);
        $this->assertSame(0, DB::table('payment_attempts')->where('payment_id', $payment->id)->count());

        $this->actingAs($this->customer)
            ->getJson("/api/orders/{$orderNumber}")
            ->assertOk()
            ->assertJsonPath('data.payment_instructions.simulated', true)
            ->assertJsonPath('data.payment_instructions.amount', 9000000)
            ->assertJsonPath('data.payment_instructions.transfer_content', $orderNumber);
    }

    private function event(string $number, string $event, array $data = [])
    {
        $token = str_repeat('x', 40);
        config(['techshop.simulation_token' => $token]);

        return $this->withToken($token)->postJson("/api/simulation/$number", ['event' => $event] + $data);
    }

    private function pay(string $number)
    {
        return $this->event($number, 'vietqr', ['reference' => 'TX-'.$number, 'amount' => 9000000]);
    }

    private function ship(string $number): string
    {
        $path = "/api/admin/orders/$number";
        $this->actingAs($this->admin)->patchJson("$path/status", ['status' => 'Processing'])->assertOk();
        $size = ['weight_g' => 320, 'length_cm' => 25, 'width_cm' => 20, 'height_cm' => 15];
        $tracking = $this->postJson("$path/waybill", $size)->assertOk()->json('data.tracking');
        $this->postJson("$path/waybill", $size)->assertJsonPath('data.tracking', $tracking);
        $this->event($number, 'picked_up', compact('tracking'))->assertOk();
        $this->patchJson("$path/status", ['status' => 'Cancelled', 'reason' => 'Muộn'])->assertConflict();

        return $tracking;
    }

    public function test_sqlserver_trigger_does_not_mix_up_consecutive_orders(): void
    {
        $variant = $this->prepareProductVariant();
        $first = $this->checkoutVietQrOrder($variant->variant_id, 1);
        $this->pay($first)->assertOk();
        $second = $this->checkoutVietQrOrder($variant->variant_id, 2);
        $this->assertNotSame($first, $second);
        $orderId = DB::table('orders')->where('order_number', $second)->soleValue('id');
        $this->assertDatabaseHas('order_items', ['order_id' => $orderId, 'quantity' => 2]);
        $this->assertDatabaseHas('payments', ['order_id' => $orderId, 'status' => 'Pending']);
        $this->assertSame(['checkout_created'], DB::table('order_status_histories')
            ->where('order_id', $orderId)->pluck('action')->all());
        $this->actingAs($this->admin)->getJson("/api/admin/reports/orders/$second")
            ->assertOk()->assertJsonPath('data.source', 'dbo.vw_OrderDetails')
            ->assertJsonCount(1, 'data.rows')->assertJsonPath('data.rows.0.OrderNumber', $second);
    }

    public function test_vietqr_matches_amount_and_only_records_one_receipt(): void
    {
        $number = $this->checkoutVietQrOrder($this->prepareProductVariant()->variant_id, 1);
        $this->event($number, 'vietqr', ['reference' => 'BAD', 'amount' => 100])->assertConflict();
        $this->assertDatabaseHas('orders', ['order_number' => $number, 'status' => 'Pending']);
        $this->pay($number)->assertOk()->assertJsonPath('data.status', 'Confirmed');
        $this->pay($number)->assertOk();
        $this->event($number, 'vietqr', ['reference' => 'ANOTHER', 'amount' => 9000000])->assertConflict();
        $this->assertDatabaseCount('payment_events', 1);
        $this->assertDatabaseHas('payments', ['method' => 'VietQR', 'status' => 'Paid']);
        $this->assertDatabaseHas('order_status_histories', ['from_status' => 'Pending', 'to_status' => 'Confirmed', 'action' => 'vietqr']);
    }

    public function test_vietqr_delivery_and_history(): void
    {
        $number = $this->checkoutVietQrOrder($this->prepareProductVariant()->variant_id, 1);
        $this->pay($number)->assertOk();
        $tracking = $this->ship($number);
        $this->event($number, 'delivered', compact('tracking'))->assertOk();
        $detail = $this->getJson("/api/admin/orders/$number")->assertOk()->assertJsonPath('data.payment.status', 'Paid');
        $this->assertSame(['Pending', 'Confirmed', 'Processing', 'Processing', 'Shipped', 'Delivered'], array_column($detail->json('data.status_history'), 'to_status'));
    }

    public function test_timeout_waits_for_verification_and_restores_stock_once(): void
    {
        $v = $this->prepareProductVariant();
        $number = $this->checkoutVietQrOrder($v->variant_id, 1);
        $this->travel(5)->minutes();
        config(['techshop.payment_available' => false]);
        $this->artisan('orders:expire')->assertSuccessful();
        $this->assertDatabaseHas('orders', ['order_number' => $number, 'status' => 'Pending']);
        $this->getJson("/api/orders/$number")->assertOk()
            ->assertJsonPath('data.cancelled_for_timeout', false)
            ->assertJsonPath('data.seconds_left', 0)
            ->assertJsonPath('data.payment_instructions', null);
        config(['techshop.payment_available' => true]);
        $this->pay($number)->assertConflict();
        $this->artisan('orders:expire')->assertSuccessful();
        $this->artisan('orders:expire')->assertSuccessful();
        $this->assertDatabaseHas('orders', ['order_number' => $number, 'status' => 'Cancelled']);
        $this->getJson("/api/orders/$number")->assertOk()
            ->assertJsonPath('data.status', 'Cancelled')
            ->assertJsonPath('data.payment.status', 'Cancelled')
            ->assertJsonPath('data.cancelled_for_timeout', true)
            ->assertJsonPath('data.payment_instructions', null);
        $this->assertDatabaseHas('inventory', ['variant_id' => $v->variant_id, 'quantity' => 10]);
        $this->pay($number)->assertConflict();
    }

    public function test_pending_qr_cannot_be_confirmed_or_cancelled_manually(): void
    {
        $number = $this->checkoutVietQrOrder($this->prepareProductVariant()->variant_id, 1);
        $this->postJson("/api/orders/$number/cancel", ['reason' => 'Thử'])->assertConflict();
        $this->postJson("/api/simulation/$number", ['event' => 'vietqr'])->assertForbidden();
        $this->actingAs($this->admin)->patchJson("/api/admin/orders/$number/status", ['status' => 'Confirmed'])->assertConflict();
        $this->patchJson("/api/admin/orders/$number/status", ['status' => 'Cancelled', 'reason' => 'Thử'])->assertConflict();
        $this->postJson("/api/admin/payments/$number/confirm-vietqr")->assertNotFound();
        $this->assertDatabaseHas('orders', ['order_number' => $number, 'status' => 'Pending']);
    }

    public function test_paid_vietqr_refunds_once_before_preparation(): void
    {
        $number = $this->checkoutVietQrOrder($this->prepareProductVariant()->variant_id, 1);
        $this->pay($number)->assertOk();
        $this->postJson("/api/orders/$number/cancel", ['reason' => 'Đổi ý'])->assertOk();
        $this->postJson("/api/orders/$number/cancel", ['reason' => 'Đổi ý'])->assertConflict();
        $this->assertDatabaseHas('payments', ['status' => 'Refunded']);
        $this->assertDatabaseCount('payment_events', 2);
    }

    public function test_refused_order_waits_for_return_to_restore_inventory_and_refund(): void
    {
        $v = $this->prepareProductVariant();
        $number = $this->checkoutVietQrOrder($v->variant_id, 1);
        $this->pay($number)->assertOk();
        $tracking = $this->ship($number);
        $this->event($number, 'refused', compact('tracking'))->assertOk();
        $this->assertDatabaseHas('inventory', ['variant_id' => $v->variant_id, 'quantity' => 9]);
        $this->assertDatabaseHas('payments', ['status' => 'Paid']);
        $this->patchJson("/api/admin/orders/$number/status", ['status' => 'Returned'])->assertOk();
        $this->patchJson("/api/admin/orders/$number/status", ['status' => 'Returned'])->assertConflict();
        $this->assertDatabaseHas('inventory', ['variant_id' => $v->variant_id, 'quantity' => 10]);
        $this->assertDatabaseHas('payments', ['status' => 'Refunded']);
        $this->assertDatabaseCount('payment_events', 2);
    }

    /**
     * Luồng trạng thái chung vẫn được dùng để xác nhận đơn COD chưa thanh toán.
     */
    public function test_admin_can_confirm_pending_cod_through_generic_order_status_api(): void
    {
        $variant = $this->prepareProductVariant(10);
        $this->setupCartWithItem($variant->variant_id, 1);

        $checkout = $this->place([
            'fullname' => 'Nguyễn Văn A',
            'phone' => '0987654321',
            'address' => '123 Đường ABC, Hà Nội',
            'payment_method' => 'COD',
        ]);
        $orderNumber = $checkout->json('data.order_number');

        $this->actingAs($this->admin)
            ->patchJson("/api/admin/orders/{$orderNumber}/status", ['status' => 'Confirmed'])
            ->assertOk()
            ->assertJsonPath('data.previous_status', 'Pending')
            ->assertJsonPath('data.status', 'Confirmed');

        $order = DB::table('orders')->where('order_number', $orderNumber)->first();
        $payment = DB::table('payments')->where('order_id', $order->id)->first();
        $this->assertEquals('Confirmed', $order->status);
        $this->assertEquals('Pending', $payment->status);
        $this->assertDatabaseHas('order_status_histories', [
            'order_id' => $order->id,
            'actor_user_id' => $this->admin->id,
            'from_status' => 'Pending',
            'to_status' => 'Confirmed',
            'action' => 'admin_status_updated',
        ]);
    }

    /**
     * Admin hủy COD có thể ghi lý do, giữ nguyên ghi chú khách hàng.
     */
    public function test_admin_can_cancel_pending_cod_with_reason(): void
    {
        $variant = $this->prepareProductVariant(10);
        $this->setupCartWithItem($variant->variant_id, 2);

        $checkout = $this->place([
            'fullname' => 'Nguyễn Văn A',
            'phone' => '0987654321',
            'address' => '123 Đường ABC, Hà Nội',
            'payment_method' => 'COD',
        ]);
        $orderNumber = $checkout->json('data.order_number');

        $this->actingAs($this->admin)
            ->patchJson("/api/admin/orders/{$orderNumber}/status", [
                'status' => 'Cancelled',
                'reason' => 'Khách yêu cầu hủy trước khi giao',
            ])
            ->assertOk()
            ->assertJsonPath('data.status', 'Cancelled')
            ->assertJsonPath('data.reason', 'Khách yêu cầu hủy trước khi giao');

        $order = DB::table('orders')->where('order_number', $orderNumber)->first();
        $this->assertNull($order->note);
        $this->assertEquals(10, DB::table('inventory')->where('variant_id', $variant->variant_id)->value('quantity'));
        $this->assertDatabaseHas('order_status_histories', [
            'order_id' => $order->id,
            'actor_user_id' => $this->admin->id,
            'from_status' => 'Pending',
            'to_status' => 'Cancelled',
            'action' => 'admin_status_updated',
            'reason' => 'Khách yêu cầu hủy trước khi giao',
        ]);
    }

    /**
     * Lý do chỉ hợp lệ cho thao tác hủy đơn, không được gắn vào trạng thái khác.
     */
    public function test_admin_order_status_reason_is_rejected_when_not_cancelling(): void
    {
        $variant = $this->prepareProductVariant(10);
        $this->setupCartWithItem($variant->variant_id, 1);

        $checkout = $this->place([
            'fullname' => 'Nguyễn Văn A',
            'phone' => '0987654321',
            'address' => '123 Đường ABC, Hà Nội',
            'payment_method' => 'COD',
        ]);
        $orderNumber = $checkout->json('data.order_number');

        $this->actingAs($this->admin)
            ->patchJson("/api/admin/orders/{$orderNumber}/status", [
                'status' => 'Confirmed',
                'reason' => 'Không hợp lệ ở trạng thái này',
            ])
            ->assertStatus(422)
            ->assertJsonPath('error.code', 'VALIDATION_ERROR');
    }

    public function test_cod_requires_delivery_and_matching_remittance_in_either_order(): void
    {
        foreach ([true, false] as $early) {
            $v = $this->prepareProductVariant();
            $this->setupCartWithItem($v->variant_id, 1);
            $number = $this->place(['payment_method' => 'COD'])->assertCreated()->json('data.order_number');
            $this->actingAs($this->admin)->patchJson("/api/admin/orders/$number/status", ['status' => 'Confirmed'])->assertOk();
            $tracking = $this->ship($number);
            $receipt = ['tracking' => $tracking, 'reference' => 'SHIP-'.$number, 'amount' => 9000000, 'transferred_at' => now('UTC')->format('c')];
            $this->event($number, 'cod', ['amount' => 900] + $receipt)->assertConflict();
            if ($early) {
                $this->event($number, 'cod', $receipt)->assertOk();
            } else {
                $this->event($number, 'delivered', compact('tracking'))->assertOk();
            }
            $this->getJson("/api/admin/orders/$number")->assertJsonPath('data.payment.status', $early ? 'Pending' : 'Processing');
            if ($early) {
                $this->event($number, 'delivered', compact('tracking'))->assertOk();
            } else {
                $this->event($number, 'cod', $receipt)->assertOk();
            }
            $this->event($number, 'cod', $receipt)->assertOk();
            $this->getJson("/api/admin/orders/$number")->assertJsonPath('data.payment.status', 'Paid');
        }
    }

    /**
     * Test checkout thất bại khi kho không đủ số lượng (409 INSUFFICIENT_STOCK)
     */
    public function test_checkout_insufficient_stock_returns_409(): void
    {
        $variant = $this->prepareProductVariant(1);
        $this->setupCartWithItem($variant->variant_id, 5); // Đặt 5 trong khi tồn chỉ có 1

        $response = $this->place([
            'fullname' => 'Nguyễn Văn A',
            'phone' => '0987654321',
            'address' => '123 Đường ABC, Hà Nội',
            'payment_method' => 'COD',
        ]);

        $response->assertStatus(409)
            ->assertJson([
                'success' => false,
                'error' => [
                    'code' => 'INSUFFICIENT_STOCK',
                ],
            ]);

        // Đảm bảo tồn kho không bị trừ khi lỗi
        $currentStock = DB::table('inventory')->where('variant_id', $variant->variant_id)->value('quantity');
        $this->assertEquals(1, $currentStock);
    }

    /**
     * Test khách hàng hủy đơn Pending thì hoàn lại tồn kho nguyên tử
     */
    public function test_cancel_pending_order_restores_inventory(): void
    {
        $variant = $this->prepareProductVariant(10);
        $this->setupCartWithItem($variant->variant_id, 3);

        $checkoutRes = $this->place([
            'fullname' => 'Nguyễn Văn A',
            'phone' => '0987654321',
            'address' => '123 Đường ABC, Hà Nội',
            'payment_method' => 'COD',
        ]);

        $orderNumber = $checkoutRes->json('data.order_number');

        // Tồn kho hiện tại là 7
        $this->assertEquals(7, DB::table('inventory')->where('variant_id', $variant->variant_id)->value('quantity'));

        // Hủy đơn
        $cancelRes = $this->actingAs($this->customer)->postJson("/api/orders/{$orderNumber}/cancel", [
            'reason' => 'Đổi ý không mua nữa',
        ]);

        $cancelRes->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data' => [
                    'order_number' => $orderNumber,
                    'status' => 'Cancelled',
                ],
            ]);

        // Tồn kho phải được hoàn lại đúng 10
        $this->assertEquals(10, DB::table('inventory')->where('variant_id', $variant->variant_id)->value('quantity'));

        // Trạng thái order và payment trong DB là Cancelled
        $order = DB::table('orders')->where('order_number', $orderNumber)->first();
        $this->assertEquals('Cancelled', $order->status);

        $payment = DB::table('payments')->where('order_id', $order->id)->first();
        $this->assertEquals('Cancelled', $payment->status);
        $this->assertDatabaseHas('order_status_histories', [
            'order_id' => $order->id,
            'actor_user_id' => $this->customer->id,
            'from_status' => 'Pending',
            'to_status' => 'Cancelled',
            'action' => 'customer_cancelled',
            'reason' => 'Đổi ý không mua nữa',
        ]);
    }

    /**
     * VNPay đã bị loại khỏi payment contract; request cũ phải bị validation từ chối.
     */
    public function test_checkout_rejects_removed_vnpay_method(): void
    {
        $response = $this->place([
            'fullname' => 'Nguyễn Văn A',
            'phone' => '0987654321',
            'address' => '123 Đường ABC, Hà Nội',
            'payment_method' => 'VNPay',
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('error.code', 'VALIDATION_ERROR');
    }

    /**
     * Các endpoint VNPay cũ không còn được đăng ký.
     */
    public function test_vnpay_routes_are_not_registered(): void
    {
        $this->actingAs($this->customer)
            ->postJson('/api/payments/vnpay/create', ['order_number' => 'ORD-00000001'])
            ->assertNotFound();
    }

    public function test_buy_now_preserves_cart_and_retries_are_idempotent(): void
    {
        $v = $this->prepareProductVariant();
        $cartId = $this->setupCartWithItem($v->variant_id, 3);
        $data = ['payment_method' => 'COD', 'variant_id' => $v->variant_id, 'quantity' => 1, 'voucher_code' => 'TECH10'];
        $this->actingAs($this->customer);
        $hash = $this->postJson('/api/orders/preview', $data)->assertOk()->json('data.quote_hash');
        $data += $this->address() + ['quote_hash' => $hash];
        $this->withHeader('Idempotency-Key', 'buy-now-test-001');
        $number = $this->postJson('/api/orders/checkout', $data)->assertCreated()
            ->assertJsonPath('data.total_amount', 8500000)->json('data.order_number');
        $this->postJson('/api/orders/checkout', $data)->assertCreated()->assertJsonPath('data.order_number', $number);
        $this->postJson('/api/orders/checkout', ['quantity' => 2] + $data)->assertConflict();
        $this->assertDatabaseHas('inventory', ['variant_id' => $v->variant_id, 'quantity' => 9]);
        $this->assertDatabaseHas('cart_items', ['cart_id' => $cartId, 'quantity' => 3]);
        $this->assertDatabaseHas('vouchers', ['code' => 'TECH10', 'used_count' => 1]);
        $this->withHeader('Idempotency-Key', 'cancel-test-001');
        $this->postJson("/api/orders/$number/cancel", ['reason' => 'Đổi ý'])->assertOk();
        $this->postJson("/api/orders/$number/cancel", ['reason' => 'Đổi ý'])->assertOk();
        $this->assertDatabaseHas('vouchers', ['code' => 'TECH10', 'used_count' => 0]);
        $this->assertDatabaseHas('inventory', ['variant_id' => $v->variant_id, 'quantity' => 10]);
    }

    public function test_recheck_uses_sku_even_if_total_is_unchanged(): void
    {
        $first = $this->prepareProductVariant();
        $second = $this->prepareProductVariant();
        $this->setupCartWithItem($first->variant_id, 1);
        $this->actingAs($this->customer);
        $hash = $this->postJson('/api/orders/preview')->assertOk()->json('data.quote_hash');
        $cart = $this->setupCartWithItem($second->variant_id, 1);
        $this->postJson('/api/orders/checkout', $this->address() + ['payment_method' => 'COD', 'quote_hash' => $hash])
            ->assertConflict()->assertJsonPath('error.code', 'QUOTE_CHANGED');
        $this->assertDatabaseHas('cart_items', ['cart_id' => $cart, 'quantity' => 1]);
        $this->assertDatabaseCount('orders', 0);
    }

    public function test_buy_now_uses_the_saved_address_and_a_new_quote_without_changing_the_cart(): void
    {
        $variant = $this->prepareProductVariant();
        $cartId = $this->setupCartWithItem($variant->variant_id, 3);
        DB::table('users')->where('id', $this->customer->id)->update(['phone' => null, 'address' => null]);
        $this->actingAs($this->customer);
        $buy = ['variant_id' => $variant->variant_id, 'quantity' => 2, 'voucher_code' => 'TECH10'];
        $before = $this->postJson('/api/orders/preview', $buy)->assertOk()
            ->assertJsonPath('data.shipping_address.address', null)->json('data.quote_hash');
        $profile = $this->address() + ['latitude' => 21.0285, 'longitude' => 105.8542];
        $this->patchJson('/api/profile', $profile)->assertOk()->assertJsonPath('data.phone', $profile['phone']);
        $order = $buy + $this->address() + ['payment_method' => 'COD'];
        $this->postJson('/api/orders/checkout', $order + ['quote_hash' => $before])
            ->assertConflict()->assertJsonPath('error.code', 'QUOTE_CHANGED');
        $this->assertDatabaseCount('orders', 0);
        $after = $this->postJson('/api/orders/preview', $buy)->assertOk()
            ->assertJsonPath('data.shipping_address.address', $profile['address'])
            ->assertJsonPath('data.voucher.code', 'TECH10')->json('data.quote_hash');
        $this->assertNotSame($before, $after);
        $this->postJson('/api/orders/checkout', $order + ['quote_hash' => $after])
            ->assertCreated()->assertJsonPath('data.shipping_address.address', $profile['address']);
        $this->assertDatabaseHas('cart_items', ['cart_id' => $cartId, 'quantity' => 3]);
        $this->assertDatabaseHas('inventory', ['variant_id' => $variant->variant_id, 'quantity' => 8]);
    }

    public function test_order_limits_and_profile_are_enforced_by_server(): void
    {
        $v = $this->prepareProductVariant(100);
        $this->setupCartWithItem($v->variant_id, 21);
        $this->place(['payment_method' => 'VietQR'])->assertUnprocessable()->assertJsonPath('error.code', 'ORDER_QUANTITY');
        $this->setupCartWithItem($v->variant_id, 6);
        $this->place(['payment_method' => 'COD'])->assertUnprocessable()->assertJsonPath('error.code', 'COD_LIMIT');
        DB::table('users')->where('id', $this->customer->id)->update(['address' => null]);
        $this->place(['payment_method' => 'VietQR'])->assertUnprocessable()->assertJsonPath('error.code', 'PROFILE_REQUIRED');
        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseHas('inventory', ['variant_id' => $v->variant_id, 'quantity' => 100]);
    }

    public function test_shortage_restores_the_order_then_deducts_only_the_loss(): void
    {
        $v = $this->prepareProductVariant();
        $this->setupCartWithItem($v->variant_id, 3);
        $number = $this->place(['payment_method' => 'COD'])->assertCreated()->json('data.order_number');
        $url = "/api/admin/orders/$number/status";
        $this->actingAs($this->admin)->patchJson($url, ['status' => 'Confirmed'])->assertOk();
        $this->patchJson($url, ['status' => 'Processing'])->assertOk();
        $this->patchJson($url, ['status' => 'Cancelled', 'reason' => 'Hỏng', 'shortages' => [['variant_id' => $v->variant_id, 'quantity' => 4]]])->assertUnprocessable();
        $this->assertDatabaseHas('inventory', ['variant_id' => $v->variant_id, 'quantity' => 7]);
        $this->patchJson($url, ['status' => 'Cancelled', 'reason' => 'Hỏng', 'shortages' => [['variant_id' => $v->variant_id, 'quantity' => 1]]])->assertOk();
        $this->assertDatabaseHas('inventory', ['variant_id' => $v->variant_id, 'quantity' => 9]);
    }

    public function test_refusal_keeps_voucher_and_refund_updates_original_report(): void
    {
        $this->travelTo(Carbon::parse('2026-10-31 18:30:00', 'UTC'));
        $v = $this->prepareProductVariant();
        $this->setupCartWithItem($v->variant_id, 1);
        $number = $this->place(['payment_method' => 'VietQR', 'voucher_code' => 'TECH10'])->assertCreated()->json('data.order_number');
        $this->event($number, 'vietqr', ['reference' => 'PAY-123', 'amount' => 8500000])->assertOk();
        $tracking = $this->ship($number);
        $this->event($number, 'refused', compact('tracking'))->assertOk();
        $url = '/api/admin/reports/revenue?from_date=2026-11-01&to_date=2026-11-01';
        $this->getJson($url)->assertOk()->assertJsonPath('data.total_received', 8500000);
        $this->travel(3)->days();
        $this->patchJson("/api/admin/orders/$number/status", ['status' => 'Returned'])->assertOk();
        $this->assertDatabaseHas('vouchers', ['code' => 'TECH10', 'used_count' => 1]);
        $this->getJson($url)->assertOk()->assertJsonPath('data.total_received', 0);
    }

    public function test_cancel_after_creating_waybill_blocks_late_pickup(): void
    {
        $v = $this->prepareProductVariant();
        $this->setupCartWithItem($v->variant_id, 1);
        $number = $this->place(['payment_method' => 'COD'])->assertCreated()->json('data.order_number');
        $url = "/api/admin/orders/$number";
        $this->actingAs($this->admin)->patchJson("$url/status", ['status' => 'Confirmed'])->assertOk();
        $this->patchJson("$url/status", ['status' => 'Processing'])->assertOk();
        $tracking = $this->postJson("$url/waybill", ['weight_g' => 330, 'length_cm' => 15, 'width_cm' => 10, 'height_cm' => 5])->assertOk()->json('data.tracking');
        $this->actingAs($this->customer)->postJson("/api/orders/$number/cancel", ['reason' => 'Thử'])->assertConflict();
        $this->actingAs($this->admin)->patchJson("$url/status", ['status' => 'Cancelled', 'reason' => 'Hủy trước bàn giao'])->assertOk();
        $this->event($number, 'picked_up', compact('tracking'))->assertConflict();
        $this->assertDatabaseHas('shipments', ['tracking' => $tracking, 'status' => 'Cancelled']);
        $this->assertDatabaseHas('inventory', ['variant_id' => $v->variant_id, 'quantity' => 10]);
    }
}
