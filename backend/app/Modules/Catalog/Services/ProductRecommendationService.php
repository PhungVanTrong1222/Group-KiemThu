<?php

namespace App\Modules\Catalog\Services;

use App\Modules\Catalog\Services\ProductService;

class ProductRecommendationService
{
    public function __construct(
        protected ProductService $productService
    ) {}

    public function recommend(string $query): array
    {
        $result = $this->productService->getPublicProducts([
            'q' => trim($query), 'in_stock' => true, 'page_size' => 4, 'sort' => 'newest',
        ]);

        return ['items' => $result['items'], 'summary' => 'Sản phẩm còn hàng'];
    }
}
