<?php

namespace App\Modules\Catalog\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Catalog\Requests\ProductRecommendationRequest;
use App\Modules\Catalog\Services\ProductRecommendationService;
use App\Shared\Helpers\ApiResponse;
use Illuminate\Http\JsonResponse;

class ProductRecommendationController extends Controller
{
    public function __construct(
        protected ProductRecommendationService $recommendationService
    ) {}

    public function index(ProductRecommendationRequest $request): JsonResponse
    {
        return ApiResponse::success(
            $this->recommendationService->recommend($request->validated('q'))
        );
    }
}
