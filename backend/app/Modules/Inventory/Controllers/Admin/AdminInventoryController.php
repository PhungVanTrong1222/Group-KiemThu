<?php

namespace App\Modules\Inventory\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Modules\Inventory\Requests\AdminInventoryAdjustRequest;
use App\Modules\Inventory\Services\InventoryService;
use App\Shared\Helpers\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AdminInventoryController extends Controller
{
    public function __construct(
        protected InventoryService $inventoryService
    ) {}

    /**
     * GET /api/admin/inventory
     * Danh sách tồn kho theo variant (hỗ trợ filter low_stock=1, q, phân trang)
     */
    public function index(Request $request): JsonResponse
    {
        $result = $this->inventoryService->getInventoryList($request->all());

        return ApiResponse::paginated(
            $result['items'],
            $result['page'],
            $result['pageSize'],
            $result['total']
        );
    }

    /**
     * POST /api/admin/inventory/{variantId}/receive
     * Ghi nhận hàng nhập thêm
     */
    public function receive(int $variantId, Request $request): JsonResponse
    {
        $data = $request->validate(['quantity' => 'required|integer|between:1,2147483647']);

        return ApiResponse::success($this->inventoryService->adjustInventory($variantId, (int) $data['quantity'], 'Nhập thêm hàng', (int) $request->user()->id));
    }

    public function history(int $variantId): JsonResponse
    {
        return ApiResponse::success($this->inventoryService->history($variantId));
    }

    public function adjust(int $variantId, AdminInventoryAdjustRequest $request): JsonResponse
    {
        $delta = (int) $request->input('delta');
        $reason = (string) $request->input('reason');
        $userId = $request->user()?->id;

        $inventory = $this->inventoryService->adjustInventory($variantId, $delta, $reason, $userId);

        return ApiResponse::success($inventory);
    }
}
