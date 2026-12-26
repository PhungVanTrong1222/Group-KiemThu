<?php

use App\Modules\Order\Controllers\ProviderController;
use App\Shared\Middleware\VerifyProvider;
use Illuminate\Support\Facades\Route;

// Both prefixes share controllers, authorization and rate limits.
$routes = static function (): void {
    require __DIR__.'/api/auth.php';
    require __DIR__.'/api/catalog.php';
    require __DIR__.'/api/cart.php';
    require __DIR__.'/api/favorite.php';
    require __DIR__.'/api/voucher.php';
    require __DIR__.'/api/order.php';
    require __DIR__.'/api/admin.php';
};

Route::prefix('v1/provider')->middleware([VerifyProvider::class, 'throttle:120,1'])->group(function () {
    Route::get('/tasks', [ProviderController::class, 'tasks']);
    Route::post('/events', [ProviderController::class, 'events']);
});

Route::prefix('v1')->group($routes);
$routes(); // Compatibility with existing /api clients.
