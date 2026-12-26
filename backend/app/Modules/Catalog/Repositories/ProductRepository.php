<?php

namespace App\Modules\Catalog\Repositories;

use App\Modules\Catalog\Repositories\Concerns\EscapesLike;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class ProductRepository
{
    use EscapesLike;

    private function matchKeyword(Builder $query, string $table, string $keyword): void
    {
        $pattern = '%'.$this->escapeLike(trim($keyword)).'%';
        $collation = DB::getDriverName() === 'sqlsrv' ? 'Latin1_General_100_CI_AI' : 'utf8mb4_unicode_ci';
        $query->whereRaw("($table.name COLLATE $collation LIKE ? OR $table.brand COLLATE $collation LIKE ?)", [$pattern, $pattern]);
    }

    public function activeBrands(?string $category, ?string $keyword = null): Collection
    {
        return DB::table('products as p')
            ->join('categories as c', 'c.id', '=', 'p.category_id')
            ->join('product_variants as v', 'v.product_id', '=', 'p.id')
            ->where(['c.status' => 'Active', 'p.status' => 'Active', 'v.status' => 'Active'])
            ->when($category, fn ($q, $slug) => $q->where('c.slug', $slug))
            ->when(trim($keyword ?? '') !== '', function ($query) use ($keyword) {
                $this->matchKeyword($query, 'p', $keyword);
            })
            ->whereNotNull('p.brand')->where('p.brand', '<>', '')->distinct()->orderBy('p.brand')->pluck('p.brand');
    }

    /**
     * Tìm sản phẩm theo id
     */
    public function findById(int $id): ?object
    {
        return DB::table('products')
            ->join('categories', 'products.category_id', '=', 'categories.id')
            ->where('products.id', $id)
            ->select([
                'products.*',
                'categories.name as category_name',
                'categories.slug as category_slug',
                'categories.status as category_status',
            ])
            ->first();
    }

    /**
     * Tìm sản phẩm theo slug
     */
    public function findBySlug(string $slug): ?object
    {
        return DB::table('products')
            ->join('categories', 'products.category_id', '=', 'categories.id')
            ->where('products.slug', $slug)
            ->select([
                'products.*',
                'categories.name as category_name',
                'categories.slug as category_slug',
                'categories.status as category_status',
            ])
            ->first();
    }

    /**
     * Kiểm tra slug đã tồn tại chưa
     */
    public function existsBySlug(string $slug, ?int $excludeId = null): bool
    {
        $query = DB::table('products')->where('slug', $slug);
        if ($excludeId !== null) {
            $query->where('id', '!=', $excludeId);
        }

        return $query->exists();
    }

    /**
     * Tạo sản phẩm mới
     */
    public function create(array $data): int
    {
        $now = Carbon::now('UTC')->format('Y-m-d H:i:s.u');
        $data['created_at'] = $now;
        $data['updated_at'] = $now;

        return (int) DB::table('products')->insertGetId($data);
    }

    /**
     * Cập nhật thông tin sản phẩm
     */
    public function update(int $id, array $data): int
    {
        $data['updated_at'] = Carbon::now('UTC')->format('Y-m-d H:i:s.u');

        return DB::table('products')->where('id', $id)->update($data);
    }

    // Bỏ riêng điều kiện đang chọn để người mua vẫn đổi được sang lựa chọn khác.
    public function publicFilterOptions(array $filters): array
    {
        $categories = $this->buildPublicQuery(array_diff_key($filters, ['category' => true]))
            ->select('categories.id', 'categories.name', 'categories.slug')
            ->distinct()->orderBy('categories.id')->get();
        $brands = $this->buildPublicQuery(array_diff_key($filters, ['brand' => true]))
            ->select('products.brand')->whereNotNull('products.brand')->where('products.brand', '<>', '')
            ->distinct()->orderBy('products.brand')->pluck('products.brand');

        return ['categories' => $categories->all(), 'brands' => $brands->all()];
    }

    /**
     * Đếm tổng số sản phẩm public theo điều kiện lọc
     */
    public function countPublicProducts(array $filters = []): int
    {
        $query = $this->buildPublicQuery($filters);

        return $query->count();
    }

    /**
     * Lấy danh sách sản phẩm public có phân trang
     */
    public function getPublicProducts(array $filters, int $page, int $pageSize): Collection
    {
        $query = $this->buildPublicQuery($filters);

        // Sorting
        $sort = $filters['sort'] ?? 'newest';
        $minPriceSubquery = 'prices.list_price';
        switch ($sort) {
            case 'price_asc':
                $query->orderByRaw("{$minPriceSubquery} ASC")->orderBy('products.id', 'asc');
                break;
            case 'price_desc':
                $query->orderByRaw("{$minPriceSubquery} DESC")->orderBy('products.id', 'desc');
                break;
            case 'name_asc':
                $query->orderBy('products.name', 'asc');
                break;
            case 'newest':
            default:
                $query->orderBy('products.created_at', 'desc')->orderBy('products.id', 'desc');
                break;
        }

        $offset = ($page - 1) * $pageSize;

        return $query->offset($offset)->limit($pageSize)->get();
    }

    /**
     * Xây dựng query cơ bản cho Public products
     */
    private function buildPublicQuery(array $filters): Builder
    {
        $query = DB::table('products')
            ->join('categories', 'products.category_id', '=', 'categories.id')
            ->where('products.status', 'Active')
            ->where('categories.status', 'Active')
            // Chỉ trả product có ít nhất 1 variant Active
            ->whereExists(function ($sub) {
                $sub->select(DB::raw(1))
                    ->from('product_variants as v')
                    ->whereColumn('v.product_id', 'products.id')
                    ->where('v.status', 'Active');
            })
            ->select([
                'products.id',
                'products.name',
                'products.slug',
                'products.brand',
                'products.created_at',
                'categories.id as category_id',
                'categories.name as category_name',
                'categories.slug as category_slug',
            ]);

        // Filter category slug
        if (! empty($filters['category'])) {
            $query->where('categories.slug', $filters['category']);
        }

        // Filter brand
        if (! empty($filters['brand'])) {
            $query->where('products.brand', $filters['brand']);
        }

        if (isset($filters['q']) && trim($filters['q']) !== '') {
            $this->matchKeyword($query, 'products', $filters['q']);
        }

        // Lọc và tính giá trên cùng một tập phiên bản.
        $price = 'COALESCE(v.sale_price,v.price)';
        $prices = DB::table('product_variants as v')->leftJoin('inventory as i', 'i.variant_id', '=', 'v.id')
            ->where('v.status', 'Active')->groupBy('v.product_id')
            ->selectRaw("v.product_id, COALESCE(MIN(CASE WHEN i.quantity>0 THEN $price END), MIN($price)) as list_price");
        if (! empty($filters['in_stock'])) {
            $prices->where('i.quantity', '>', 0);
        }
        if (isset($filters['min_price'])) {
            $prices->whereRaw("$price >= ?", [$filters['min_price']]);
        }
        if (isset($filters['max_price'])) {
            $prices->whereRaw("$price <= ?", [$filters['max_price']]);
        }
        if (filter_var($filters['on_sale'] ?? false, FILTER_VALIDATE_BOOL)) {
            $prices->whereColumn('v.sale_price', '<', 'v.price');
        }
        $query->joinSub($prices, 'prices', 'prices.product_id', '=', 'products.id')->addSelect('prices.list_price');

        return $query;
    }

    /**
     * Đếm tổng số sản phẩm cho admin
     */
    public function countAdminProducts(array $filters = []): int
    {
        $query = $this->buildAdminQuery($filters);

        return $query->count();
    }

    /**
     * Lấy danh sách sản phẩm cho admin có phân trang
     */
    public function getAdminProducts(array $filters, int $page, int $pageSize): Collection
    {
        $query = $this->buildAdminQuery($filters);

        $offset = ($page - 1) * $pageSize;

        return $query->orderBy('products.created_at', 'desc')
            ->orderBy('products.id', 'desc')
            ->offset($offset)
            ->limit($pageSize)
            ->get();
    }

    /**
     * Xây dựng query cho Admin products
     */
    private function buildAdminQuery(array $filters): Builder
    {
        $query = DB::table('products')
            ->join('categories', 'products.category_id', '=', 'categories.id')
            ->select([
                'products.id',
                'products.category_id',
                'products.name',
                'products.slug',
                'products.brand',
                'products.status',
                'products.created_at',
                'products.updated_at',
                'categories.name as category_name',
                'categories.slug as category_slug',
            ]);

        if (! empty($filters['status'])) {
            $query->where('products.status', $filters['status']);
        }

        if (! empty($filters['category_id'])) {
            $query->where('products.category_id', (int) $filters['category_id']);
        } elseif (! empty($filters['category'])) {
            $query->where('categories.slug', $filters['category']);
        }

        if (! empty($filters['brand'])) {
            $query->where('products.brand', $filters['brand']);
        }

        if (! empty($filters['q'])) {
            $escaped = $this->escapeLike($filters['q']);
            $query->where(function ($search) use ($escaped) {
                $pattern = "%{$escaped}%";
                $search->where('products.name', 'like', $pattern)->orWhere('products.brand', 'like', $pattern)
                    ->orWhereExists(fn ($q) => $q->selectRaw('1')->from('product_variants as sku')
                        ->whereColumn('sku.product_id', 'products.id')->where('sku.sku', 'like', $pattern));
            });
        }

        return $query;
    }
}
