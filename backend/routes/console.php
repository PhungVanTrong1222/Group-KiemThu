<?php

use App\Modules\Catalog\Services\CatalogImportService;
use App\Modules\Order\Services\OrderWorkflow;
use App\Shared\Integrations\SimulatorGateway;
use App\Shared\Services\XlsxReader;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schedule;
use Illuminate\Support\Str;

Artisan::command('catalog:inspect-spreadsheets', function (XlsxReader $reader) {
    $basePath = base_path('resources/catalog/import-source/2026-11-04');

    foreach (glob($basePath.'/*.xlsx') ?: [] as $spreadsheet) {
        $rows = $reader->readAssociativeRows($spreadsheet);
        $this->newLine();
        $this->info(basename($spreadsheet).': '.count($rows).' dòng dữ liệu');
        $this->table(
            array_keys($rows[0] ?? []),
            array_slice(array_map(static fn (array $row) => array_values($row), $rows), 0, 5)
        );
    }
})->purpose('Kiểm tra dữ liệu Excel nguồn của catalog trước khi import');

Artisan::command('catalog:import {--dry-run : Chỉ kiểm tra, không ghi database hoặc storage}', function (CatalogImportService $importer) {
    $plan = $importer->buildPlan();

    if ($plan['errors'] !== []) {
        $this->error('Import catalog chưa hợp lệ:');
        foreach ($plan['errors'] as $error) {
            $this->line('- '.$error);
        }

        return self::FAILURE;
    }

    $this->table(
        ['Thao tác', 'Tên sản phẩm', 'Danh mục', 'Ảnh'],
        array_map(static fn (array $operation) => [
            $operation['mode'],
            $operation['database_name'],
            $operation['category_name'] ?: 'Giữ nguyên',
            count($operation['images']),
        ], $plan['operations'])
    );
    $this->info(sprintf(
        'Kế hoạch: tạo %d, cập nhật %d, xử lý %d ảnh.',
        $plan['summary']['create'],
        $plan['summary']['update'],
        $plan['summary']['images']
    ));

    if ($this->option('dry-run')) {
        $this->comment('Dry-run hoàn tất; database và storage chưa bị thay đổi.');

        return self::SUCCESS;
    }

    $summary = $importer->import();
    $this->info(sprintf(
        'Import hoàn tất: tạo %d, cập nhật %d, xử lý %d ảnh.',
        $summary['create'],
        $summary['update'],
        $summary['images']
    ));

    return self::SUCCESS;
})->purpose('Import sản phẩm và gallery ảnh từ manifest catalog nội bộ');

Artisan::command('orders:expire', function (OrderWorkflow $workflow) {
    $workflow->expirePending();
})->purpose('Kiểm tra đơn VietQR hết hạn');

// Dùng chung tiến trình cho các lượt kiểm tra trong cùng một phút.
Schedule::call(fn (OrderWorkflow $workflow) => $workflow->expirePending())
    ->name('orders:expire')
    ->everyTenSeconds();

Artisan::command('provider:status', function (SimulatorGateway $provider) {
    if (! $provider->ready()) {
        return self::FAILURE;
    }

    $this->info('Đã xác thực phản hồi từ simulator.');
    return self::SUCCESS;
})->purpose('Kiểm tra chữ ký kết nối, không gửi giao dịch');

Artisan::command('shop:simulate {order} {event} {--reference=} {--amount=}', function (OrderWorkflow $workflow) {
    if (! app()->environment('local', 'testing')) {
        return self::FAILURE;
    }
    $event = $this->argument('event');
    if (! in_array($event, ['vietqr', 'cod', 'picked_up', 'delivered', 'refused'], true)) {
        $this->error('Dùng vietqr, picked_up, delivered, refused hoặc cod.');

        return self::FAILURE;
    }
    $number = $this->argument('order');
    $order = DB::table('orders')->where('order_number', $number)->first();
    if (! $order) {
        return self::FAILURE;
    }
    $result = $workflow->apply($number, $event, [
        'reference' => $this->option('reference') ?? 'SIM-'.Str::uuid(),
        'amount' => $this->option('amount') ?? $order->total_amount,
        'tracking' => DB::table('shipments')->where('order_id', $order->id)->value('tracking'),
        'transferred_at' => now('UTC')->toISOString(),
    ]);
    $this->info(json_encode($result, JSON_UNESCAPED_UNICODE));
})->purpose('Gửi thông báo mô phỏng cho TechShop trên máy phát triển');
