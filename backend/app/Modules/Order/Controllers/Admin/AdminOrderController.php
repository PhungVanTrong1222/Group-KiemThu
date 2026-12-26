<?php

namespace App\Modules\Order\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Modules\Order\Requests\AdminOrderStatusRequest;
use App\Modules\Order\Services\OrderService;
use App\Modules\Order\Services\OrderWorkflow;
use App\Shared\Helpers\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AdminOrderController extends Controller
{
    public function __construct(
        protected OrderService $orderService,
        private OrderWorkflow $workflow,
    ) {}

    /**
     * GET /api/admin/orders
     * Lấy danh sách tất cả đơn hàng cho Admin phân trang
     */
    public function index(Request $request): JsonResponse
    {
        $filters = $request->only(['status', 'payment_method', 'q', 'page', 'page_size']);
        $result = $this->orderService->listAdminOrders($filters);

        return ApiResponse::paginated(
            $result['items'],
            $result['page'],
            $result['page_size'],
            $result['total'],
            $request->boolean('include_work_counts') ? ['work_counts' => $this->orderService->workCounts()] : []
        );
    }

    /**
     * GET /api/admin/orders/{orderNumber}
     * Xem chi tiết đầy đủ đơn hàng dành cho Admin
     */
    public function show(string $orderNumber): JsonResponse
    {
        $result = $this->orderService->getAdminOrderDetail($orderNumber);

        return ApiResponse::success($result);
    }

    public function waybill(Request $request, string $orderNumber): JsonResponse
    {
        $data = $request->validate(array_fill_keys(['weight_g', 'length_cm', 'width_cm', 'height_cm'], 'required|integer|between:1,2147483647'));

        return ApiResponse::success($this->workflow->apply($orderNumber, 'waybill', $data, (int) $request->user()->id));
    }

    public function updateStatus(AdminOrderStatusRequest $request, string $orderNumber): JsonResponse
    {
        $result = $this->workflow->apply(
            $orderNumber, $request->validated('status'), $request->validated(), (int) $request->user()->id
        );

        return ApiResponse::success($result);
    }
}
