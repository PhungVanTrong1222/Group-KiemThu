<?php

namespace Tests\Feature\Identity;

use App\Models\User;
use Tests\TestCase;

class AdminPageAccessTest extends TestCase
{
    public function test_guest_cannot_access_admin_area(): void
    {
        $this->getJson('/api/v1/admin/access')
            ->assertUnauthorized();
    }

    public function test_guest_cannot_access_admin_products(): void
    {
        $this->getJson('/api/v1/admin/products')
            ->assertUnauthorized();
    }

    public function test_customer_cannot_open_admin_area(): void
    {
        $customer = User::where('email', 'customer@example.com')->firstOrFail();

        $this->actingAs($customer)
            ->getJson('/api/v1/admin/access')
            ->assertForbidden();
    }

    public function test_customer_cannot_open_admin_products(): void
    {
        $customer = User::where('email', 'customer@example.com')->firstOrFail();

        $this->actingAs($customer)
            ->getJson('/api/v1/admin/products')
            ->assertForbidden();
    }

    public function test_active_admin_can_open_admin_area(): void
    {
        $admin = User::where('email', 'admin@techshop.vn')->firstOrFail();

        $this->actingAs($admin)
            ->getJson('/api/v1/admin/access')
            ->assertNoContent();
    }

    public function test_active_admin_can_open_admin_products(): void
    {
        $admin = User::where('email', 'admin@techshop.vn')->firstOrFail();

        $this->actingAs($admin)
            ->getJson('/api/v1/admin/products')
            ->assertOk();
    }
}
