<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Foundation\Testing\RefreshDatabase;

abstract class TestCase extends BaseTestCase
{
    use RefreshDatabase;

    /**
     * Seed dữ liệu danh mục/tài khoản mẫu cho từng test độc lập.
     */
    protected $seed = true;

    protected function beforeRefreshingDatabase(): void
    {
        $db = $this->app['db']->connection();
        if (! $this->app->environment('testing')
            || $db->getDriverName() !== 'sqlsrv'
            || $db->getConfig('host') !== 'sqlserver-test'
            || $db->getDatabaseName() !== 'TechShopTest'
            || $db->scalar('SELECT DB_NAME()') !== 'TechShopTest') {
            throw new \RuntimeException('Chỉ được chạy RefreshDatabase trên TechShopTest trong Docker.');
        }
    }
}
