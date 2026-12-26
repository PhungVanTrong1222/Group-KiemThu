<?php

// Chỉ dùng trong container app khi chạy setup.ps1.
use App\Modules\Catalog\Services\CatalogImportService;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

require __DIR__.'/../vendor/autoload.php';
$app = require __DIR__.'/../bootstrap/app.php';
$kernel = $app->make(Kernel::class);
$kernel->bootstrap();

$sql = config('database.connections.sqlsrv');
if (!$app->environment('local') || config('database.default') !== 'sqlsrv'
    || $sql['database'] !== 'TechShopDB' || $sql['host'] !== 'sqlserver'
    || !empty($sql['url']) || config('catalog.disk') !== 'public') {
    throw new RuntimeException('Chỉ hỗ trợ TechShopDB trên SQL Server cục bộ và kho ảnh public.');
}

config(['database.connections.setup_master' => array_replace($sql, ['database' => 'master'])]);
$master = DB::connection('setup_master');
$created = $master->selectOne("SELECT DB_ID(N'TechShopDB') AS db_id")->db_id === null;
if ($created) {
    $master->unprepared('CREATE DATABASE [TechShopDB]');
    // Cho phép tiếp tục nếu quá trình cài đặt mới bị ngắt trước khi nạp xong dữ liệu.
    DB::unprepared("EXEC sys.sp_addextendedproperty @name=N'TechShopSetupPending', @value=1");
}
DB::disconnect('setup_master');

$pending = DB::selectOne("SELECT 1 AS pending FROM sys.extended_properties
    WHERE class = 0 AND name = N'TechShopSetupPending'");
if (!$pending) {
    echo "TechShopDB đã tồn tại. Giữ nguyên cấu trúc, tài khoản, đơn hàng, tồn kho và hình ảnh.\n";
    exit(0);
}

if ($kernel->call('migrate', ['--no-interaction' => true]) !== 0) {
    throw new RuntimeException($kernel->output());
}
echo $kernel->output();

DB::transaction(function () use ($kernel) {
    // Không cho phép seeder cập nhật tài khoản, voucher hay tồn kho đã tồn tại.
    foreach (['users', 'products', 'orders', 'inventory', 'vouchers'] as $table) {
        if (DB::table($table)->exists()) {
            throw new RuntimeException("Bảng {$table} đã có dữ liệu. Dừng khởi tạo để tránh ghi đè.");
        }
    }
    if ($kernel->call('db:seed', ['--no-interaction' => true]) !== 0) {
        throw new RuntimeException($kernel->output());
    }
    echo $kernel->output();
    app(CatalogImportService::class)->import();

    $disk = Storage::disk('public');
    $paths = DB::table('product_images')->pluck('image_path');
    foreach ($paths as $path) {
        if (!$disk->exists($path)) {
            throw new RuntimeException("Không tìm thấy tệp ảnh {$path}.");
        }
    }
    DB::unprepared("EXEC sys.sp_dropextendedproperty @name=N'TechShopSetupPending'");
    echo 'Đã tạo '.DB::table('products')->count().' sản phẩm và '.$paths->count()." ảnh.\n";
});
echo "Tài khoản mẫu cục bộ được liệt kê trong README.md.\n";
