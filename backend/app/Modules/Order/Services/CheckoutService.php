<?php

namespace App\Modules\Order\Services;

use App\Modules\Cart\Repositories\CartRepository;
use App\Modules\Catalog\Repositories\ProductImageRepository;
use App\Shared\Services\CatalogImageUrlService;
use App\Modules\Inventory\Repositories\InventoryRepository;
use App\Modules\Order\Repositories\OrderRepository;
use App\Modules\Order\Repositories\OrderStatusHistoryRepository;
use App\Modules\Payment\Repositories\PaymentRepository;
use App\Modules\Payment\Services\VietQrService;
use App\Modules\Voucher\Services\VoucherService;
use App\Shared\Database\SqlServerRetry;
use App\Shared\Exceptions\BusinessException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class CheckoutService
{
    private const COD_LIMIT = 50_000_000;

    public function __construct(
        protected OrderRepository $orderRepository,
        protected CartRepository $cartRepository,
        protected InventoryRepository $inventoryRepository,
        protected PaymentRepository $paymentRepository,
        protected OrderStatusHistoryRepository $orderStatusHistoryRepository,
        protected VietQrService $vietQrService,
        protected VoucherService $voucherService,
        private ProductImageRepository $images,
        private CatalogImageUrlService $imageUrls,
    ) {}

    public function preview(int $userId, array $data, bool $lock = false): array
    {
        $userQuery = DB::table('users')->where('id', $userId);
        $user = ($lock ? $userQuery->lockForUpdate() : $userQuery)->first();
        $address = array_intersect_key((array) $user, array_flip(['fullname', 'phone', 'address', 'latitude', 'longitude']));
        $cartId = null;
        if (isset($data['variant_id'])) {
            $items = [(int) $data['variant_id'] => (int) $data['quantity']];
        } else {
            $cart = $this->cartRepository->findActiveByUserId($userId);
            $cartId = $cart?->id;
            $lines = DB::table('cart_items')->where('cart_id', $cartId)->orderBy('variant_id');
            $items = ($lock ? $lines->lockForUpdate() : $lines)->pluck('quantity', 'variant_id')->all();
        }
        if (! $items) {
            throw new BusinessException('EMPTY_CART', 'Giỏ hàng đang trống.', 422);
        }
        $limit = config('shop.max_order_items');
        if (array_sum($items) > $limit || min($items) < 1) {
            throw new BusinessException('ORDER_QUANTITY', "Mỗi đơn chỉ được mua từ 1 đến {$limit} sản phẩm.", 422);
        }
        $query = DB::table('product_variants as v')->join('products as p', 'v.product_id', '=', 'p.id')
            ->join('categories as c', 'p.category_id', '=', 'c.id')->join('inventory as i', 'i.variant_id', '=', 'v.id')
            ->whereIn('v.id', array_keys($items))->where(['p.status' => 'Active', 'c.status' => 'Active', 'v.status' => 'Active'])
            ->orderBy('v.id');
        $variants = ($lock ? $query->lockForUpdate() : $query)->get(['v.id', 'v.sku', 'v.variant_name', 'p.name', 'v.price', 'v.sale_price', 'i.quantity']);
        if ($variants->count() !== count($items)) {
            throw new BusinessException('ITEM_UNAVAILABLE', 'Phiên bản đã ngừng bán.', 409);
        }
        $calculated = [];
        foreach ($variants as $variant) {
            $qty = (int) $items[$variant->id];
            if ($qty > $variant->quantity) {
                throw new BusinessException('INSUFFICIENT_STOCK', "{$variant->name} không còn đủ hàng.", 409);
            }
            $price = (int) round($variant->sale_price ?? $variant->price);
            $calculated[] = ['variant_id' => $variant->id, 'sku' => $variant->sku, 'product_name' => $variant->name,
                'variant_name' => $variant->variant_name, 'unit_price' => $price, 'quantity' => $qty, 'subtotal' => $price * $qty];
        }
        $subtotal = array_sum(array_column($calculated, 'subtotal'));
        $voucher = $this->voucherService->resolve($userId, $data['voucher_code'] ?? null, $subtotal, $lock);
        $quote = ['items' => $calculated, 'cart_id' => $cartId, 'total_quantity' => array_sum($items), 'subtotal' => $subtotal,
            'voucher' => $voucher, 'total_amount' => $voucher['total_amount'], 'shipping_address' => $address];
        $quote['quote_hash'] = hash('sha256', json_encode([$userId, $quote], JSON_THROW_ON_ERROR));
        $quote['available_payment_methods'] = [];
        if ($quote['total_amount'] <= self::COD_LIMIT) {
            $quote['available_payment_methods'][] = 'COD';
        }
        if ($this->vietQrService->isConfigured()) {
            $quote['available_payment_methods'][] = 'VietQR';
        }
        if (! $lock) {
            // Ảnh chỉ để hiển thị, không tham gia tính mã báo giá.
            $images = $this->images->checkoutImages(array_keys($items));
            foreach ($calculated as $index => $line) {
                $quote['items'][$index]['image_url'] = $this->imageUrls->format($images->get($line['variant_id']));
            }
            $quote['available_vouchers'] = $this->voucherService->available($userId, $subtotal);
        }

        return $quote;
    }

    public function checkout(int $userId, array $data): array
    {
        return SqlServerRetry::run(fn () => DB::transaction(function () use ($userId, $data) {
            $quote = $this->preview($userId, $data, true);
            $address = $quote['shipping_address'];
            if (empty($address['phone']) || empty($address['address']) || empty($address['fullname'])) {
                throw new BusinessException('PROFILE_REQUIRED', 'Vui lòng lưu đầy đủ thông tin nhận hàng trước khi đặt hàng.', 422);
            }
            if (! hash_equals($quote['quote_hash'], $data['quote_hash'] ?? '')
                || array_intersect_key($data, array_flip(['fullname', 'phone', 'address'])) != array_intersect_key($address, array_flip(['fullname', 'phone', 'address']))) {
                throw new BusinessException('QUOTE_CHANGED', 'Thông tin đơn đã thay đổi. Vui lòng xem lại và xác nhận.', 409);
            }
            $calculatedItems = $quote['items'];
            $subtotal = $quote['subtotal'];
            $voucher = $quote['voucher'];
            $discountAmount = $voucher['discount_amount'];
            $totalAmount = $quote['total_amount'];
            $shippingFee = 0;
            $paymentMethod = $data['payment_method'];
            if (! in_array($paymentMethod, $quote['available_payment_methods'], true)) {
                if ($paymentMethod === 'VietQR') {
                    throw new BusinessException('VIETQR_UNAVAILABLE', 'Dịch vụ VietQR đang gián đoạn.', 503);
                }

                throw new BusinessException('COD_LIMIT', 'COD chỉ áp dụng cho đơn tối đa 50.000.000 đồng.', 422);
            }
            $now = Carbon::now('UTC');
            $nowFormatted = $now->format('Y-m-d H:i:s.u');
            $paymentExpiresAt = $paymentMethod === 'VietQR' ? $now->copy()->addMinutes(config('shop.vietqr_minutes')) : null;
            $shippingAddressSnapshot = json_encode($address, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
            // Chuẩn bị orders: sinh order_number tạm thời không trùng
            $tempOrderNumber = 'TMP'.substr(str_replace('-', '', (string) Str::uuid()), 0, 17);

            $orderId = $this->orderRepository->createOrder([
                'order_number' => $tempOrderNumber,
                'user_id' => $userId,
                'status' => 'Pending',
                'subtotal' => $subtotal,
                'voucher_code' => $voucher['code'],
                'discount_amount' => $discountAmount,
                'shipping_fee' => $shippingFee,
                'total_amount' => $totalAmount,
                'shipping_address_snapshot' => $shippingAddressSnapshot,
                'payment_method' => $paymentMethod,
                'payment_expires_at' => $paymentExpiresAt?->format('Y-m-d H:i:s.u'),
                'note' => ! empty($data['note']) ? trim($data['note']) : null,
                'created_at' => $nowFormatted,
                'updated_at' => $nowFormatted,
            ]);

            $orderNumber = 'ORD-'.str_pad((string) $orderId, 8, '0', STR_PAD_LEFT);
            $this->orderRepository->updateOrderNumber($orderId, $orderNumber);
            $this->voucherService->redeem($voucher, $userId, $orderId, $nowFormatted);

            // Thêm order_items
            foreach ($calculatedItems as &$cItem) {
                $cItem['order_id'] = $orderId;
                $cItem['created_at'] = $nowFormatted;
            }
            unset($cItem);

            $this->orderRepository->createOrderItems($calculatedItems);

            // Tạo bản ghi payments
            $paymentId = $this->paymentRepository->createPayment([
                'order_id' => $orderId,
                'method' => $paymentMethod,
                'status' => 'Pending',
                'amount' => $totalAmount,
                'paid_at' => null,
                'created_at' => $nowFormatted,
                'updated_at' => $nowFormatted,
            ]);

            $this->orderStatusHistoryRepository->create([
                'order_id' => $orderId,
                'actor_user_id' => $userId,
                'from_status' => null,
                'to_status' => 'Pending',
                'action' => 'checkout_created',
                'created_at' => $nowFormatted,
            ]);

            $paymentInstructions = $paymentMethod === 'VietQR'
                ? $this->vietQrService->issue($orderNumber, $totalAmount)
                : null;

            foreach ($calculatedItems as $item) {
                $this->inventoryRepository->move($item['variant_id'], -$item['quantity'], 'Đặt hàng', $userId, $orderId);
            }
            if ($quote['cart_id'] !== null) {
                DB::table('cart_items')->where('cart_id', $quote['cart_id'])
                    ->whereIn('variant_id', array_column($calculatedItems, 'variant_id'))->delete();
            }

            // Trả về kết quả với các trường ID được ép kiểu (string) theo chuẩn DTO
            $formattedItems = array_map(function ($cItem) {
                return [
                    'order_id' => (string) $cItem['order_id'],
                    'variant_id' => $cItem['variant_id'] !== null ? (string) $cItem['variant_id'] : null,
                    'product_name' => $cItem['product_name'],
                    'variant_name' => $cItem['variant_name'],
                    'sku' => $cItem['sku'],
                    'unit_price' => $cItem['unit_price'],
                    'quantity' => $cItem['quantity'],
                    'subtotal' => $cItem['subtotal'],
                ];
            }, $calculatedItems);

            return [
                'order_id' => (string) $orderId,
                'order_number' => $orderNumber,
                'status' => 'Pending',
                'subtotal' => $subtotal,
                'voucher_code' => $voucher['code'],
                'discount_amount' => $discountAmount,
                'shipping_fee' => $shippingFee,
                'total_amount' => $totalAmount,
                'payment_method' => $paymentMethod,
                'payment_expires_at' => $paymentExpiresAt?->toISOString(),
                'shipping_address' => json_decode($shippingAddressSnapshot, true),
                'items' => $formattedItems,
                'payment' => [
                    'id' => (string) $paymentId,
                    'order_id' => (string) $orderId,
                    'method' => $paymentMethod,
                    'status' => 'Pending',
                    'amount' => $totalAmount,
                    'paid_at' => null,
                ],
                'payment_url' => null,
                'payment_instructions' => $paymentInstructions,
            ];
        }));
    }
}
