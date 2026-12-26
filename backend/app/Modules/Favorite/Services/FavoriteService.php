<?php

namespace App\Modules\Favorite\Services;

use App\Shared\Exceptions\BusinessException;
use App\Shared\Services\CatalogImageUrlService;
use Illuminate\Support\Facades\DB;

class FavoriteService
{
    public function __construct(
        protected CatalogImageUrlService $catalogImageUrlService
    ) {}

    public function listForUser(int $userId): array
    {
        return DB::table('favorite_variants as f')
            ->join('product_variants as v', 'v.id', '=', 'f.variant_id')
            ->join('products as p', 'p.id', '=', 'v.product_id')
            ->join('categories as c', 'c.id', '=', 'p.category_id')
            ->leftJoin('inventory as i', 'i.variant_id', '=', 'v.id')
            ->leftJoin('variant_images as vi', fn ($join) => $join->on('vi.variant_id', '=', 'v.id')->where('vi.is_primary', 1))
            ->leftJoin('product_images as pi', fn ($join) => $join->on('pi.product_id', '=', 'p.id')->where('pi.is_primary', 1))
            ->where(['f.user_id' => $userId, 'p.status' => 'Active', 'v.status' => 'Active', 'c.status' => 'Active'])
            ->orderByDesc('f.created_at')->orderByDesc('f.id')
            ->get(['p.id', 'p.slug', 'p.name', 'p.brand', 'v.id as variant_id', 'v.variant_name', 'v.sku', 'v.price', 'v.sale_price',
                'i.quantity', 'vi.image_path as variant_image', 'pi.image_path', 'c.name as category_name'])
            ->map(fn ($row) => [
                'id' => (string) $row->id, 'variant_id' => (string) $row->variant_id, 'variant_name' => $row->variant_name,
                'name' => $row->name, 'brand' => $row->brand, 'slug' => $row->slug, 'sku' => $row->sku,
                'category' => ['name' => $row->category_name],
                'primary_image' => $this->catalogImageUrlService->format($row->variant_image ?? $row->image_path),
                'min_price' => (float) ($row->sale_price ?? $row->price), 'min_original_price' => (float) $row->price,
                'in_stock' => $row->quantity > 0, 'has_sale' => $row->sale_price !== null,
            ])->all();
    }

    public function add(int $userId, int $variantId): array
    {
        return DB::transaction(function () use ($userId, $variantId) {
            $variant = DB::table('product_variants as v')
                ->join('products as p', 'p.id', '=', 'v.product_id')->join('categories as c', 'c.id', '=', 'p.category_id')
                ->where(['v.id' => $variantId, 'v.status' => 'Active', 'p.status' => 'Active', 'c.status' => 'Active'])
                ->lockForUpdate()->first(['v.id']);
            if (! $variant) {
                throw new BusinessException('RESOURCE_NOT_FOUND', 'Phiên bản đã ngừng bán.', 404);
            }
            $key = ['user_id' => $userId, 'variant_id' => $variantId];
            if (! DB::table('favorite_variants')->where($key)->exists()) {
                DB::table('favorite_variants')->insert($key + ['created_at' => now('UTC')->format('Y-m-d H:i:s.u')]);
            }

            return ['variant_id' => (string) $variantId, 'is_favorite' => true];
        });
    }

    public function remove(int $userId, int $variantId): array
    {
        DB::table('favorite_variants')->where(['user_id' => $userId, 'variant_id' => $variantId])->delete();

        return ['variant_id' => (string) $variantId, 'is_favorite' => false];
    }
}
