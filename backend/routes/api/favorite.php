<?php

use App\Modules\Favorite\Controllers\FavoriteController;
use Illuminate\Support\Facades\Route;

Route::prefix('favorites')->middleware(['auth:sanctum', 'active'])->group(function () {
    Route::get('/', [FavoriteController::class, 'index']);
    Route::post('/{variantId}', [FavoriteController::class, 'store'])->whereNumber('variantId');
    Route::delete('/{variantId}', [FavoriteController::class, 'destroy'])->whereNumber('variantId');
});
