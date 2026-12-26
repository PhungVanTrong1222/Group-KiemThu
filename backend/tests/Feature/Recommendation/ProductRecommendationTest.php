<?php

namespace Tests\Feature\Recommendation;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class ProductRecommendationTest extends TestCase
{
    public function test_search_matches_in_stock_models_by_name_or_brand(): void
    {
        $now = Carbon::now('UTC')->format('Y-m-d H:i:s.u');
        $categoryId = DB::table('categories')->where('slug', 'laptop')->value('id');

        if (! $categoryId) {
            $categoryId = DB::table('categories')->insertGetId([
                'name' => 'Laptop',
                'slug' => 'laptop',
                'status' => 'Active',
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }

        $slug = 'ai-gaming-laptop-'.uniqid();
        $productId = DB::table('products')->insertGetId([
            'category_id' => $categoryId,
            'name' => 'Laptop Gaming AI '.uniqid(),
            'slug' => $slug,
            'brand' => 'ASUS',
            'status' => 'Active',
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        $variantId = DB::table('product_variants')->insertGetId([
            'product_id' => $productId,
            'sku' => 'AI-GAME-'.strtoupper(uniqid()),
            'variant_name' => 'RTX 4060',
            'price' => 25000000,
            'sale_price' => 22000000,
            'status' => 'Active',
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        DB::table('inventory')->insert([
            'variant_id' => $variantId,
            'quantity' => 5,
            'updated_at' => $now,
        ]);

        $response = $this->getJson('/api/recommendations/products?q='.urlencode('laptop gaming ai'));

        $response->assertOk()
            ->assertJsonFragment(['slug' => $slug]);
        $this->assertLessThanOrEqual(4, count($response->json('data.items')));
        $this->getJson('/api/recommendations/products?q=asus')->assertOk()->assertJsonFragment(['slug' => $slug]);
        DB::table('inventory')->where('variant_id', $variantId)->update(['quantity' => 0]);
        $this->getJson('/api/recommendations/products?q=asus')->assertOk()->assertJsonMissing(['slug' => $slug]);
    }
}
