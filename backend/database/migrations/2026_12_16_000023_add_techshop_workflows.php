<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private function statuses(bool $expand): void
    {
        $drop = DB::getDriverName() === 'mysql' && ! DB::connection()->isMaria() ? 'CHECK' : 'CONSTRAINT';
        $orders = "'Pending','Confirmed','Processing','Shipped','Delivered','Cancelled'";
        $payments = "'Pending','Processing','Paid','Failed','Cancelled'";
        if ($expand) {
            $orders .= ",'DeliveryFailed','Returned'";
            $payments .= ",'Refunded'";
        }
        foreach (['orders' => $orders, 'payments' => $payments] as $table => $values) {
            DB::statement("ALTER TABLE {$table} DROP {$drop} chk_{$table}_status");
            DB::statement("ALTER TABLE {$table} ADD CONSTRAINT chk_{$table}_status CHECK (status IN ({$values}))");
        }
    }

    public function up(): void
    {
        $this->statuses(true);
        Schema::create('request_receipts', function (Blueprint $t) {
            $t->char('request_key', 64)->primary();
            $t->char('digest', 64);
            $t->integer('status');
            $t->text('response');
            $t->dateTime('created_at');
        });
        Schema::table('product_variants', fn (Blueprint $t) => $t->text('options_json')->nullable());
        Schema::table('users', function (Blueprint $t) {
            $t->integer('session_version')->default(0);
            $t->decimal('latitude', 10, 7)->nullable();
            $t->decimal('longitude', 10, 7)->nullable();
        });
        Schema::create('account_links', function (Blueprint $t) {
            $t->id();
            $t->string('email', 320);
            $t->string('purpose', 16);
            $t->char('digest', 64);
            $t->dateTime('created_at');
            $t->unique(['email', 'purpose']);
        });
        Schema::create('account_history', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained();
            $t->foreignId('actor_id')->constrained('users');
            $t->string('from_status', 30);
            $t->string('to_status', 30);
            $t->string('reason')->nullable();
            $t->dateTime('created_at');
        });
        Schema::create('inventory_history', function (Blueprint $t) {
            $t->id();
            $t->foreignId('variant_id')->constrained('product_variants');
            $t->foreignId('actor_id')->nullable()->constrained('users');
            $t->foreignId('order_id')->nullable()->constrained('orders');
            $t->integer('before_quantity');
            $t->integer('after_quantity');
            $t->string('reason', 500);
            $t->dateTime('created_at', 6);
            $t->index(['variant_id', 'id']);
        });
        Schema::create('shipments', function (Blueprint $t) {
            $t->id();
            $t->foreignId('order_id')->unique()->constrained();
            $t->string('tracking', 60)->unique();
            $t->string('status', 30);
            $t->integer('weight_g');
            $t->integer('length_cm');
            $t->integer('width_cm');
            $t->integer('height_cm');
            $t->decimal('cod_amount', 18, 2);
            $t->timestamps();
        });
        Schema::create('payment_events', function (Blueprint $t) {
            $t->id();
            $t->foreignId('order_id')->constrained();
            $t->string('kind', 16);
            $t->string('reason', 500)->nullable();
            $t->string('reference', 100)->unique();
            $t->decimal('amount', 18, 2);
            $t->dateTime('occurred_at', 6);
            $t->unique(['order_id', 'kind']);
        });
        Schema::create('favorite_variants', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained();
            $t->foreignId('variant_id')->constrained('product_variants');
            $t->dateTime('created_at', 6);
            $t->unique(['user_id', 'variant_id']);
        });
        // Dữ liệu cũ chỉ có mã mẫu. Giữ thời điểm lưu và chọn phiên bản còn hàng rẻ nhất.
        DB::table('favorites')->orderBy('id')->chunkById(200, function ($rows) {
            foreach ($rows as $row) {
                $variant = DB::table('product_variants as v')->leftJoin('inventory as i', 'i.variant_id', '=', 'v.id')
                    ->where('v.product_id', $row->product_id)
                    ->orderByRaw("CASE WHEN v.status <> 'Active' THEN 2 WHEN i.quantity > 0 THEN 0 ELSE 1 END")
                    ->orderByRaw('COALESCE(v.sale_price,v.price), v.id')->value('v.id');
                if ($variant) {
                    DB::table('favorite_variants')->insert(['user_id' => $row->user_id, 'variant_id' => $variant, 'created_at' => $row->created_at ?? now('UTC')]);
                }
            }
        });
    }

    public function down(): void
    {
        if (DB::table('orders')->whereIn('status', ['DeliveryFailed', 'Returned'])->exists()
            || DB::table('payments')->where('status', 'Refunded')->exists()) {
            throw new RuntimeException('Không thể hạ phiên bản khi đã có đơn trả về hoặc giao dịch hoàn tiền.');
        }
        $this->statuses(false);
        Schema::table('product_variants', fn (Blueprint $t) => $t->dropColumn('options_json'));
        foreach (['request_receipts', 'favorite_variants', 'payment_events', 'shipments', 'inventory_history', 'account_history', 'account_links'] as $name) {
            Schema::dropIfExists($name);
        }
        Schema::table('users', fn (Blueprint $t) => $t->dropColumn(['session_version', 'latitude', 'longitude']));
    }
};
