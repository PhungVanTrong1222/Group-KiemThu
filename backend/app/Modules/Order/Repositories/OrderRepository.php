<?php

namespace App\Modules\Order\Repositories;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class OrderRepository
{
    /**
     * Escape ký tự đặc biệt trong LIKE.
     */
    protected function escapeLike(string $value): string
    {
        return str_replace(
            ['[', '%', '_'],
            ['[[]', '[%]', '[_]'],
            $value
        );
    }

    /**
     * Thêm mới đơn hàng
     */
    public function createOrder(array $data): int
    {
        $now = Carbon::now('UTC')->format('Y-m-d H:i:s.u');

        DB::table('orders')->insert([
            'order_number' => $data['order_number'],
            'user_id' => $data['user_id'],
            'status' => $data['status'] ?? 'Pending',
            'subtotal' => $data['subtotal'],
            'voucher_code' => $data['voucher_code'] ?? null,
            'discount_amount' => $data['discount_amount'] ?? 0,
            'shipping_fee' => $data['shipping_fee'] ?? 0,
            'total_amount' => $data['total_amount'],
            'shipping_address_snapshot' => $data['shipping_address_snapshot'],
            'payment_method' => $data['payment_method'],
            'payment_expires_at' => $data['payment_expires_at'] ?? null,
            'note' => $data['note'] ?? null,
            'created_at' => $data['created_at'] ?? $now,
            'updated_at' => $data['updated_at'] ?? $now,
        ]);

        // Trigger cũng sinh ID cho lịch sử. Tra theo mã tạm duy nhất trong cùng giao dịch.
        return (int) DB::table('orders')->useWritePdo()
            ->where('order_number', $data['order_number'])->soleValue('id');
    }

    /**
     * Cập nhật mã đơn hàng chính thức
     */
    public function updateOrderNumber(int $orderId, string $orderNumber): void
    {
        DB::table('orders')->where('id', $orderId)->update([
            'order_number' => $orderNumber,
        ]);
    }

    /**
     * Thêm danh sách mặt hàng của đơn hàng
     */
    public function createOrderItems(array $items): void
    {
        $now = Carbon::now('UTC')->format('Y-m-d H:i:s.u');
        $records = [];

        foreach ($items as $item) {
            $records[] = [
                'order_id' => $item['order_id'],
                'variant_id' => $item['variant_id'] ?? null,
                'product_name' => $item['product_name'],
                'variant_name' => $item['variant_name'],
                'sku' => $item['sku'],
                'unit_price' => $item['unit_price'],
                'quantity' => $item['quantity'],
                'subtotal' => $item['subtotal'],
                'created_at' => $item['created_at'] ?? $now,
            ];
        }

        DB::table('order_items')->insert($records);
    }

    /**
     * Tìm đơn hàng theo ID
     */
    public function findOrderById(int $id): ?object
    {
        return DB::table('orders')->where('id', $id)->first();
    }

    /**
     * Tìm đơn hàng theo ID kèm khóa dòng
     */
    public function findOrderByIdForUpdate(int $id): ?object
    {
        return DB::table('orders')->where('id', $id)->lockForUpdate()->first();
    }

    /**
     * Tìm đơn hàng theo mã đơn
     */
    public function findOrderByNumber(string $orderNumber): ?object
    {
        return DB::table('orders')->where('order_number', $orderNumber)->first();
    }

    /**
     * Tìm đơn hàng theo mã đơn kèm khóa dòng chống race condition
     */
    public function findOrderByNumberForUpdate(string $orderNumber): ?object
    {
        return DB::table('orders')->where('order_number', $orderNumber)->lockForUpdate()->first();
    }

    /**
     * Tìm đơn hàng của một người dùng theo mã đơn
     */
    public function findUserOrderByNumber(int $userId, string $orderNumber): ?object
    {
        return DB::table('orders')
            ->where('order_number', $orderNumber)
            ->where('user_id', $userId)
            ->first();
    }

    /**
     * Tìm đơn hàng của user và khóa dòng
     */
    public function findUserOrderByNumberForUpdate(int $userId, string $orderNumber): ?object
    {
        return DB::table('orders')
            ->where('order_number', $orderNumber)
            ->where('user_id', $userId)
            ->lockForUpdate()
            ->first();
    }

    /**
     * Lấy các items trong đơn hàng
     */
    public function getOrderItems(int $orderId, bool $withProductLink = false): Collection
    {
        $items = DB::table('order_items')
            ->where('order_id', $orderId)
            ->orderBy('id', 'asc');
        if ($withProductLink) {
            // Giữ nguyên thông tin lúc đặt. Chỉ thêm liên kết khi đúng phiên bản vẫn được bán.
            $items->select('order_items.*')->selectSub(
                DB::table('product_variants as v')
                    ->join('products as p', 'p.id', '=', 'v.product_id')
                    ->join('categories as c', 'c.id', '=', 'p.category_id')
                    ->whereColumn('v.id', 'order_items.variant_id')
                    ->where(['v.status' => 'Active', 'p.status' => 'Active', 'c.status' => 'Active'])
                    ->select('p.slug'),
                'product_slug'
            );
        }

        return $items->get();
    }

    /**
     * Cập nhật trạng thái đơn hàng
     */
    public function updateOrderStatus(int $orderId, string $status, ?string $note = null): void
    {
        $now = Carbon::now('UTC')->format('Y-m-d H:i:s.u');
        $data = [
            'status' => $status,
            'updated_at' => $now,
        ];

        if ($note !== null) {
            $data['note'] = $note;
        }

        DB::table('orders')->where('id', $orderId)->update($data);
    }

    public function expiredVietQrOrders(): Builder
    {
        return DB::table('orders')
            ->select(['id', 'order_number'])
            ->where('status', 'Pending')
            ->where('payment_method', 'VietQR')
            ->where('payment_expires_at', '<=', now('UTC')->format('Y-m-d H:i:s.u'));
    }

    private function userOrders(int $userId, array $filters): Builder
    {
        $query = DB::table('orders')->where('orders.user_id', $userId);
        if (! empty($filters['status'])) {
            $query->where('orders.status', $filters['status']);
        }

        return $query;
    }

    public function countUserOrders(int $userId, array $filters = []): int
    {
        return $this->userOrders($userId, $filters)->count();
    }

    public function listUserOrders(int $userId, array $filters, int $page, int $pageSize): Collection
    {
        return $this->userOrders($userId, $filters)
            ->leftJoin('payments', 'orders.id', '=', 'payments.order_id')
            ->select([
                'orders.id',
                'orders.order_number',
                DB::raw($this->recipientName().' as receiver_name'),
                'orders.status as order_status',
                'orders.subtotal',
                'orders.voucher_code',
                'orders.discount_amount',
                'orders.shipping_fee',
                'orders.total_amount',
                'orders.payment_method',
                'orders.payment_expires_at',
                'orders.created_at',
                'payments.status as payment_status',
            ])
            ->orderByDesc('orders.id')
            ->forPage($page, $pageSize)
            ->get();
    }

    private function recipientName(): string
    {
        return DB::getDriverName() === 'sqlsrv'
            ? "JSON_VALUE(orders.shipping_address_snapshot,'$.fullname')"
            : "JSON_UNQUOTE(JSON_EXTRACT(orders.shipping_address_snapshot,'$.fullname'))";
    }

    /** Chỉ tính đơn mà cửa hàng có thể bắt đầu xử lý ngay. */
    public function workCounts(): array
    {
        $counts = DB::table('orders')
            ->whereIn('status', ['Pending', 'Confirmed', 'DeliveryFailed'])
            ->where(fn ($q) => $q->where('status', '<>', 'Pending')->orWhere('payment_method', 'COD'))
            ->groupBy('status')->selectRaw('status, COUNT(*) AS quantity')
            ->pluck('quantity', 'status');

        return [
            'Pending' => (int) $counts->get('Pending', 0),
            'Confirmed' => (int) $counts->get('Confirmed', 0),
            'DeliveryFailed' => (int) $counts->get('DeliveryFailed', 0),
        ];
    }

    private function adminOrders(array $filters): Builder
    {
        $query = DB::table('orders')
            ->leftJoin('users', 'orders.user_id', '=', 'users.id');

        if (! empty($filters['status'])) {
            $query->where('orders.status', $filters['status']);
        }

        if (! empty($filters['payment_method'])) {
            $query->where('orders.payment_method', $filters['payment_method']);
        }

        if (! empty($filters['q'])) {
            $escaped = $this->escapeLike($filters['q']);
            $query->where(function ($q) use ($escaped) {
                $q->where('orders.order_number', 'like', "%{$escaped}%")
                    ->orWhere('users.email', 'like', "%{$escaped}%")
                    ->orWhereRaw($this->recipientName().' LIKE ?', ["%{$escaped}%"]);
            });
        }

        return $query;
    }

    public function countAdminOrders(array $filters = []): int
    {
        return $this->adminOrders($filters)->count();
    }

    public function listAdminOrders(array $filters, int $page, int $pageSize): Collection
    {
        return $this->adminOrders($filters)
            ->leftJoin('payments', 'orders.id', '=', 'payments.order_id')
            ->select([
                'orders.id',
                'orders.order_number',
                'orders.user_id',
                DB::raw($this->recipientName().' as user_fullname'),
                'users.email as user_email',
                'orders.status as order_status',
                'orders.subtotal',
                'orders.voucher_code',
                'orders.discount_amount',
                'orders.shipping_fee',
                'orders.total_amount',
                'orders.payment_method',
                'orders.payment_expires_at',
                'orders.created_at',
                'orders.updated_at',
                'payments.status as payment_status',
            ])
            ->orderByDesc('orders.id')
            ->forPage($page, $pageSize)
            ->get();
    }
}
