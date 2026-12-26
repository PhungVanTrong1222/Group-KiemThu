<?php

namespace App\Modules\Inventory\Repositories;

use App\Modules\Catalog\Repositories\Concerns\EscapesLike;
use App\Shared\Exceptions\BusinessException;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class InventoryRepository
{
    use EscapesLike;

    private const LOW_STOCK_LIMIT = 5;

    public function stockStatus(int $quantity): string
    {
        return match (true) {
            $quantity === 0 => 'empty',
            $quantity <= self::LOW_STOCK_LIMIT => 'low',
            default => 'normal',
        };
    }

    public function history(int $variantId): Collection
    {
        return DB::table('inventory_history as h')
            ->leftJoin('users as u', 'u.id', '=', 'h.actor_id')
            ->leftJoin('orders as o', 'o.id', '=', 'h.order_id')
            ->where('h.variant_id', $variantId)
            ->orderByDesc('h.id')
            ->get(['h.*', 'o.order_number', 'u.fullname as actor']);
    }

    public function move(int $variantId, int $delta, string $reason, ?int $actorId = null, ?int $orderId = null): void
    {
        DB::transaction(function () use ($variantId, $delta, $reason, $actorId, $orderId) {
            $row = DB::table('inventory')->where('variant_id', $variantId)->lockForUpdate()->first();
            if (! $row || $row->quantity + $delta < 0) {
                throw new BusinessException('INSUFFICIENT_STOCK', 'Số lượng hiện còn '.($row->quantity ?? 0).'.', 409);
            }
            if ($row->quantity + $delta > 2147483647) {
                throw new BusinessException('INVENTORY_LIMIT', 'Số lượng sau khi nhập vượt giới hạn lưu trữ.', 422);
            }
            if ($this->adjust($variantId, $delta) !== 1) {
                throw new BusinessException('INVENTORY_CONFLICT', 'Không thể cập nhật số lượng tồn kho.', 409);
            }
            DB::table('inventory_history')->insert([
                'variant_id' => $variantId, 'before_quantity' => $row->quantity, 'after_quantity' => $row->quantity + $delta,
                'reason' => $reason, 'actor_id' => $actorId, 'order_id' => $orderId, 'created_at' => now('UTC')->format('Y-m-d H:i:s.u'),
            ]);
        });
    }

    /**
     * Tìm bản ghi tồn kho theo variant_id
     */
    public function findByVariantId(int $variantId): ?object
    {
        return DB::table('inventory')
            ->where('variant_id', $variantId)
            ->first();
    }

    /**
     * Tạo bản ghi tồn kho ban đầu cho variant
     */
    public function create(int $variantId, int $quantity): void
    {
        $now = Carbon::now('UTC')->format('Y-m-d H:i:s.u');

        DB::table('inventory')->insert([
            'variant_id' => $variantId,
            'quantity' => $quantity,
            'updated_at' => $now,
        ]);
        DB::table('inventory_history')->insert([
            'variant_id' => $variantId, 'before_quantity' => 0, 'after_quantity' => $quantity,
            'reason' => 'Số lượng ban đầu', 'actor_id' => auth()->id(), 'created_at' => $now,
        ]);
    }

    /**
     * Điều chỉnh số lượng tồn kho theo delta (nguyên tử bằng T-SQL)
     * Trả về số dòng affected (0 hoặc 1)
     */
    public function adjust(int $variantId, int $delta): int
    {
        $now = Carbon::now('UTC')->format('Y-m-d H:i:s.u');

        return DB::affectingStatement(
            'UPDATE inventory
             SET quantity = quantity + ?, updated_at = ?
             WHERE variant_id = ? AND quantity + ? >= 0',
            [$delta, $now, $variantId, $delta]
        );
    }

    /**
     * Giảm tồn kho nguyên tử (dành cho Order module)
     */
    public function decrement(int $variantId, int $qty): bool
    {
        $now = Carbon::now('UTC')->format('Y-m-d H:i:s.u');

        $affected = DB::affectingStatement(
            'UPDATE inventory
             SET quantity = quantity - ?, updated_at = ?
             WHERE variant_id = ? AND quantity >= ?',
            [$qty, $now, $variantId, $qty]
        );

        return $affected === 1;
    }

    /**
     * Tăng tồn kho nguyên tử (dành cho hoàn trả / hủy đơn trong Order module)
     */
    public function increment(int $variantId, int $qty): void
    {
        $now = Carbon::now('UTC')->format('Y-m-d H:i:s.u');

        DB::affectingStatement(
            'UPDATE inventory
             SET quantity = quantity + ?, updated_at = ?
             WHERE variant_id = ?',
            [$qty, $now, $variantId]
        );
    }

    private function filteredInventory(array $filters): Builder
    {
        $query = DB::table('inventory')
            ->join('product_variants', 'inventory.variant_id', '=', 'product_variants.id')
            ->join('products', 'product_variants.product_id', '=', 'products.id');

        if (($filters['stock'] ?? '') === 'empty') {
            $query->where('inventory.quantity', 0);
        } elseif (($filters['stock'] ?? '') === 'low') {
            $query->whereBetween('inventory.quantity', [1, self::LOW_STOCK_LIMIT]);
        } elseif (($filters['stock'] ?? '') === 'both' || ! empty($filters['low_stock'])) {
            $query->where('inventory.quantity', '<=', self::LOW_STOCK_LIMIT);
        }

        if (! empty($filters['q'])) {
            $escaped = $this->escapeLike($filters['q']);
            $query->where(function ($q) use ($escaped) {
                $q->where('product_variants.variant_name', 'like', "%{$escaped}%")
                    ->orWhere('product_variants.sku', 'like', "%{$escaped}%")
                    ->orWhere('products.name', 'like', "%{$escaped}%");
            });
        }

        return $query;
    }

    public function countInventory(array $filters = []): int
    {
        return $this->filteredInventory($filters)->count();
    }

    public function getInventoryList(array $filters, int $page, int $pageSize): Collection
    {
        return $this->filteredInventory($filters)
            ->select([
                'product_variants.id as variant_id',
                'product_variants.product_id',
                'products.name as product_name',
                'product_variants.sku',
                'product_variants.variant_name',
                'product_variants.price',
                'product_variants.sale_price',
                'product_variants.status as variant_status',
                'inventory.quantity',
                'inventory.updated_at',
            ])
            ->orderBy('product_variants.id')
            ->forPage($page, $pageSize)
            ->get();
    }
}
