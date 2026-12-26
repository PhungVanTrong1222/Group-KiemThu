<?php

use App\Modules\Order\Controllers\OrderController;
use App\Shared\Middleware\ReplayRequest;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Order Routes
| Module: Order
|--------------------------------------------------------------------------
*/

Route::prefix('orders')->middleware(['auth:sanctum', 'active'])->group(function () {
    Route::post('/preview', [OrderController::class, 'preview']);
    Route::post('/checkout', [OrderController::class, 'checkout'])->middleware(ReplayRequest::class);
    Route::get('/', [OrderController::class, 'index']);
    Route::get('/{orderNumber}', [OrderController::class, 'show']);
    Route::post('/{orderNumber}/cancel', [OrderController::class, 'cancel'])->middleware(ReplayRequest::class);
});

Route::post('/simulation/{orderNumber}', [OrderController::class, 'simulate'])->middleware('throttle:60,1');
