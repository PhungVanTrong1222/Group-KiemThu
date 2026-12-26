<?php

use App\Modules\Catalog\Controllers\CatalogImageController;
use Illuminate\Support\Facades\Route;

Route::get('/api/v1/admin/provider-access', function () {
    abort_unless(app()->environment('local', 'testing'), 403);

    return response()->noContent();
})->middleware(['permission:admin.orders', 'permission:admin.payments']);

// Nginx checks the session cookie before returning static admin HTML.
Route::get('/api/v1/admin/access', fn () => response()->noContent())
    ->middleware('permission:admin.dashboard');

// Ảnh catalog trên S3 private được Laravel xác thực và stream về cùng domain.
Route::get('/media/catalog/{encodedPath}', [CatalogImageController::class, 'show'])
    ->where('encodedPath', '[A-Za-z0-9_-]+')
    ->name('catalog.images.show');
