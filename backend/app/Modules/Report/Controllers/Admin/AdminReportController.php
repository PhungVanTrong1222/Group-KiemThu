<?php

namespace App\Modules\Report\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Modules\Report\Services\ReportService;
use App\Shared\Helpers\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Doanh thu theo ngày thực thu tại Việt Nam và chi tiết theo đơn.
 */
class AdminReportController extends Controller
{
    public function __construct(
        private ReportService $reports
    ) {}

    /**
     * GET /api/admin/reports/revenue?from_date=YYYY-MM-DD&to_date=YYYY-MM-DD
     */
    public function revenue(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'from_date' => ['nullable', 'date_format:Y-m-d'],
            'to_date' => ['nullable', 'date_format:Y-m-d', ...($request->filled('from_date') ? ['after_or_equal:from_date'] : [])],
        ]);

        return ApiResponse::success($this->reports->revenue($validated));
    }

    public function orderDetailView(string $orderNumber): JsonResponse
    {
        return ApiResponse::success($this->reports->orderDetail($orderNumber));
    }
}
