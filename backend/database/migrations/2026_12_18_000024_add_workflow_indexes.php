<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    // Chỉ bổ sung chỉ mục còn thiếu. Một số máy đã chạy tệp 02_indexes.sql thủ công.
    private const INDEXES = [
        'idx_shop_expiry' => ['orders', 'status, payment_method, payment_expires_at', 'order_number'],
        'idx_shop_order_history' => ['orders', 'user_id, id', 'status, payment_method, total_amount, created_at'],
        'idx_shop_order_lines' => ['order_items', 'order_id', 'variant_id, quantity'],
        'idx_shop_variants' => ['product_variants', 'product_id, status', 'price, sale_price'],
        'idx_shop_catalog' => ['products', 'category_id, status, brand', 'created_at'],
        'idx_shop_receipts' => ['payments', 'status, paid_at', 'order_id, amount'],
    ];

    public function up(): void
    {
        if (DB::getDriverName() !== 'sqlsrv') {
            return;
        }
        foreach (self::INDEXES as $name => [$table, $keys, $included]) {
            if (! Schema::hasIndex($table, explode(', ', $keys)) && ! Schema::hasIndex($table, $name)) {
                DB::statement("CREATE INDEX [$name] ON [$table] ($keys) INCLUDE ($included)");
            }
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() !== 'sqlsrv') {
            return;
        }
        foreach (self::INDEXES as $name => [$table]) {
            if (Schema::hasIndex($table, $name)) {
                DB::statement("DROP INDEX [$name] ON [$table]");
            }
        }
    }
};
