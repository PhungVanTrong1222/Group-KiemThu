<?php

namespace App\Modules\Order\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Order\Requests\CancelOrderRequest;
use App\Modules\Order\Requests\CheckoutRequest;
use App\Modules\Order\Services\CheckoutService;
use App\Modules\Order\Services\OrderService;
use App\Modules\Order\Services\OrderWorkflow;
use App\Shared\Helpers\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class OrderController extends Controller
{
    public function __construct(
        protected CheckoutService $checkoutService,
        protected OrderService $orderService,
        private OrderWorkflow $workflow,
    ) {}

    public function simulate(Request $request, string $orderNumber): JsonResponse
    {
        $token = config('techshop.simulation_token');
        abort_unless(app()->environment('local', 'testing') && is_string($token) && strlen($token) >= 32
            && hash_equals($token, (string) $request->bearerToken()), 403);
        $data = $request->validate([
            'event' => 'required|in:vietqr,cod,picked_up,delivered,refused',
            'reference' => 'required_if:event,vietqr,cod|string|max:100',
            'amount' => 'required_if:event,vietqr,cod|integer|min:1',
            'tracking' => 'required_unless:event,vietqr|string|max:60',
            'transferred_at' => 'required_if:event,cod|date_format:Y-m-d\TH:i:sP',
        ]);

        return ApiResponse::success($this->workflow->apply($orderNumber, $data['event'], $data));
    }

    public function preview(Request $request): JsonResponse
    {
        $data = $request->validate([
            'variant_id' => 'required_with:quantity|integer|min:1',
            'quantity' => 'required_with:variant_id|integer|between:1,'.config('shop.max_order_items'),
            'voucher_code' => 'nullable|string|max:50',
        ]);

        return ApiResponse::success($this->checkoutService->preview((int) $request->user()->id, $data));
    }

    /**
     * POST /api/orders/checkout
     * Tiến hành đặt hàng từ giỏ hàng hiện tại
     */
    public function checkout(CheckoutRequest $request): JsonResponse
    {
        $userId = (int) $request->user()->id;
        $result = $this->checkoutService->checkout($userId, $request->validated());

        return ApiResponse::success($result, 201);
    }

    /**
     * GET /api/orders
     * Lấy danh sách đơn hàng của người dùng hiện tại
     */
    public function index(Request $request): JsonResponse
    {
        $userId = (int) $request->user()->id;
        $filters = $request->only(['status', 'page', 'page_size']);

        $result = $this->orderService->listUserOrders($userId, $filters);

        return ApiResponse::paginated(
            $result['items'],
            $result['page'],
            $result['page_size'],
            $result['total']
        );
    }

    /**
     * GET /api/orders/{orderNumber}
     * Lấy chi tiết một đơn hàng của người dùng hiện tại
     */
    public function show(Request $request, string $orderNumber): JsonResponse
    {
        $userId = (int) $request->user()->id;
        $result = $this->orderService->getUserOrderDetail($userId, $orderNumber);

        return ApiResponse::success($result);
    }

    /**
     * POST /api/orders/{orderNumber}/cancel
     * Khách yêu cầu hủy trước khi chủ cửa hàng soạn hàng
     */
    public function cancel(CancelOrderRequest $request, string $orderNumber): JsonResponse
    {
        $userId = (int) $request->user()->id;
        $reason = $request->input('reason');

        $result = $this->orderService->cancelUserOrder($userId, $orderNumber, $reason);

        return ApiResponse::success($result);
    }
}
