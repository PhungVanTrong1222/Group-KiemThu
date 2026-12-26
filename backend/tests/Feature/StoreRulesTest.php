<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class StoreRulesTest extends TestCase
{
    public function test_reset_link_is_single_use_and_short_password_is_rejected(): void
    {
        $email = 'customer@example.com';
        $payload = ['email' => $email, 'token' => str_repeat('a', 64), 'password' => 'New password 12345', 'password_confirmation' => 'New password 12345'];
        DB::table('account_links')->insert(['email' => $email, 'purpose' => 'reset', 'created_at' => now('UTC'), 'digest' => hash('sha256', $payload['token'])]);
        $this->postJson('/api/auth/reset-password', ['password' => '123', 'password_confirmation' => '123'] + $payload)->assertUnprocessable();
        $this->postJson('/api/auth/reset-password', $payload)->assertOk();
        $this->postJson('/api/auth/reset-password', $payload)->assertUnprocessable();
        $this->assertTrue(Hash::check($payload['password'], DB::table('users')->where('email', $email)->value('password_hash')));
    }

    public function test_unknown_email_has_same_response_and_repeated_request_does_not_replace_token(): void
    {
        $data = ['email' => 'customer@example.com', 'purpose' => 'reset'];
        $result = $this->postJson('/api/auth/send-link', $data)->assertOk()->json();
        $first = DB::table('account_links')->value('digest');
        $this->assertNotNull($first);
        $this->postJson('/api/auth/send-link', $data)->assertExactJson($result);
        $this->assertSame($first, DB::table('account_links')->value('digest'));
        $this->postJson('/api/auth/send-link', ['email' => 'unknown@example.com'] + $data)->assertExactJson($result);
        $this->travel(61)->seconds();
        $this->postJson('/api/auth/send-link', $data)->assertOk();
        $this->assertNotSame($first, DB::table('account_links')->value('digest'));
    }

    public function test_admin_account_is_protected_and_lock_requires_reason(): void
    {
        $admin = User::where('email', 'admin@techshop.vn')->firstOrFail();
        $user = User::where('email', 'customer@example.com')->firstOrFail();
        $this->actingAs($admin);
        $url = "/api/admin/users/$user->id/status";
        $this->patchJson($url, ['status' => 'Suspended'])->assertUnprocessable();
        $this->patchJson("/api/admin/users/$admin->id/status", ['status' => 'Suspended', 'reason' => 'Test'])->assertUnprocessable();
        $this->patchJson($url, ['status' => 'Suspended', 'reason' => 'Test'])->assertOk();
        $this->patchJson($url, ['status' => 'Active'])->assertOk();
        $this->assertDatabaseCount('account_history', 2);
        $this->assertSame(2, (int) $user->fresh()->session_version);
        $this->getJson('/api/admin/users')->assertOk()->assertJsonFragment(['reason' => 'Test']);
    }

    public function test_favorites_are_distinct_per_variant_and_hidden_temporarily(): void
    {
        $this->actingAs(User::where('email', 'customer@example.com')->firstOrFail());
        $variants = DB::table('product_variants')->where('sku', 'like', 'IP15PM-%')->orderBy('id')->pluck('id');
        [$a,$b] = $variants;
        $this->postJson("/api/favorites/$a")->assertCreated();
        $this->postJson("/api/favorites/$b")->assertCreated();
        $this->postJson("/api/favorites/$a")->assertCreated();
        $this->getJson('/api/favorites')->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('data.0.variant_id', (string) $b);
        DB::table('product_variants')->where('id', $b)->update(['status' => 'Inactive']);
        $this->getJson('/api/favorites')->assertJsonCount(1, 'data');
        DB::table('product_variants')->where('id', $b)->update(['status' => 'Active']);
        $this->getJson('/api/favorites')->assertJsonPath('data.0.variant_id', (string) $b);
    }

    public function test_inventory_receipts_and_adjustments_are_audited(): void
    {
        $this->actingAs(User::where('email', 'admin@techshop.vn')->firstOrFail());
        $id = DB::table('product_variants')->where('sku', 'IP15PM-256-TN')->value('id');
        $url = "/api/admin/inventory/$id";
        $this->withHeader('Idempotency-Key', 'receipt-001');
        $this->postJson("$url/receive", ['quantity' => 3])->assertOk()->assertJsonPath('data.quantity', 23);
        $this->postJson("$url/receive", ['quantity' => 3])->assertOk()->assertJsonPath('data.quantity', 23);
        $this->postJson("$url/receive", ['quantity' => 4])->assertConflict();
        $this->withHeader('Idempotency-Key', 'adjust-001');
        $this->postJson("$url/adjust", ['delta' => -24, 'reason' => 'Kiểm kho'])->assertConflict();
        $this->postJson("$url/adjust", ['delta' => -1, 'reason' => 'Kiểm kho'])->assertOk();
        $this->getJson("$url/history")->assertJsonCount(2, 'data')->assertJsonPath('data.0.after_quantity', 22);
        $this->withHeader('Idempotency-Key', 'receipt-overflow');
        $this->postJson("$url/receive", ['quantity' => 2147483647])->assertUnprocessable();
        $this->assertDatabaseHas('inventory', ['variant_id' => $id, 'quantity' => 22]);
    }

    public function test_variant_groups_price_filter_and_catalog_visibility(): void
    {
        $this->actingAs(User::where('email', 'admin@techshop.vn')->firstOrFail());
        $first = ['sku' => 'ZZ-1', 'variant_name' => 'Đỏ', 'price' => 300, 'initial_quantity' => 2, 'options' => ['Màu' => 'Đỏ']];
        $other = ['sku' => 'ZZ-2', 'variant_name' => 'Đen', 'price' => 500, 'initial_quantity' => 2, 'options' => ['Màu' => 'Đen']];
        $product = ['name' => 'Máy tính thử', 'brand' => 'ZzTest', 'category_id' => DB::table('categories')->value('id')];
        $this->postJson('/api/admin/products', $product + ['variants' => [$first, ['sku' => 'ZZ-2'] + $first]])->assertConflict();
        $this->postJson('/api/admin/products', $product + ['variants' => [$first, $other]])->assertSuccessful();
        $this->getJson('/api/products?q=ZzTest')->assertJsonCount(0, 'data');
        $ids = DB::table('product_variants')->whereIn('sku', ['ZZ-1', 'ZZ-2'])->pluck('id');
        foreach ($ids as $id) {
            $this->patchJson("/api/admin/variants/$id", ['status' => 'Active'])->assertOk();
        }
        $this->getJson('/api/products?q=ZzTest&min_price=450')->assertOk()->assertJsonPath('data.0.min_price', 500);
        $this->getJson('/api/products?q=may%20tinh%20thu')->assertJsonPath('data.0.min_price', 300);
        $this->getJson('/api/admin/products?q=ZZ-2')->assertJsonCount(1, 'data');
    }

    public function test_email_lock_survives_ip_throttle_and_expires_after_15_minutes(): void
    {
        $this->withHeaders(['Referer' => 'http://localhost:8080', 'Origin' => 'http://localhost:8080']);
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/auth/login', ['email' => ' CUSTOMER@example.com ', 'password' => 'wrong'])->assertUnauthorized();
        }
        $credentials = ['email' => 'customer@example.com', 'password' => 'customer123'];
        $this->postJson('/api/auth/login', $credentials)->assertTooManyRequests();
        $this->travel(2)->minutes();
        $this->postJson('/api/auth/login', $credentials)->assertTooManyRequests()->assertJsonPath('error.code', 'LOGIN_LIMIT');
        $this->travel(14)->minutes();
        $this->postJson('/api/auth/login', $credentials)->assertOk();
    }

    public function test_expired_and_wrong_purpose_links_cannot_register(): void
    {
        $email = 'link-test@example.com';
        $payload = ['fullname' => 'Test', 'email' => $email, 'token' => str_repeat('a', 64), 'password' => 'New password 12345', 'password_confirmation' => 'New password 12345'];
        DB::table('account_links')->insert(['email' => $email, 'purpose' => 'reset', 'created_at' => now('UTC'), 'digest' => hash('sha256', $payload['token'])]);
        $this->postJson('/api/auth/register', $payload)->assertUnprocessable();
        DB::table('account_links')->where('email', $email)->update(['purpose' => 'register']);
        $this->travel(30)->minutes();
        $this->postJson('/api/auth/register', $payload)->assertUnprocessable();
        $this->assertDatabaseMissing('users', ['email' => $email]);
    }

    public function test_report_default_month_and_invalid_range(): void
    {
        $this->travelTo(now('UTC')->setDate(2026, 10, 31)->setTime(18, 0));
        $this->actingAs(User::where('email', 'admin@techshop.vn')->firstOrFail());
        $this->getJson('/api/admin/reports/revenue')->assertOk()->assertJsonPath('data.from_date', '2026-11-01')
            ->assertJsonPath('data.to_date', '2026-11-01')->assertJsonPath('data.total_received', 0);
        $this->getJson('/api/admin/reports/revenue?from_date=2026-09-10&to_date=2026-09-09')->assertUnprocessable();
    }

    public function test_only_the_correct_role_can_view_inventory_and_report(): void
    {
        $this->actingAs(User::where('email', 'customer@example.com')->firstOrFail());
        $this->getJson('/api/admin/inventory')->assertForbidden();
        $this->getJson('/api/admin/reports/revenue')->assertForbidden();
        $this->getJson('/api/admin/users')->assertForbidden();
    }
}
