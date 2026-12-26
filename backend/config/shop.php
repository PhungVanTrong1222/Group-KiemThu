<?php

return [
    'frontend_url' => rtrim(env('FRONTEND_URL') ?: env('APP_URL', 'http://127.0.0.1:8000'), '/'),
    'account_path' => env('FRONTEND_ACCOUNT_PATH', '/register'),
    'login_path' => env('FRONTEND_LOGIN_PATH', '/login'),
    'max_order_items' => (int) env('MAX_ORDER_ITEMS', 20),
    'max_cart_quantity' => (int) env('MAX_CART_QUANTITY', 99),
    'vietqr_minutes' => (int) env('VIETQR_MINUTES', 5),
    'max_image_mb' => (int) env('MAX_IMAGE_MB', 10),
];
