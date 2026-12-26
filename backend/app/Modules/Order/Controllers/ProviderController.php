<?php

namespace App\Modules\Order\Controllers;

use App\Modules\Order\Repositories\ProviderTaskRepository;
use App\Modules\Order\Services\ProviderEventService;
use App\Modules\Payment\Services\VietQrService;
use App\Shared\Helpers\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class ProviderController
{
    public function tasks(Request $request, ProviderTaskRepository $tasks, VietQrService $vietQr): JsonResponse
    {
        $query = Validator::make($request->query(), [
            'group' => 'required|in:vietqr,shipping,cod,returns,refunds',
            'page' => 'integer|between:1,1000000',
            'number' => 'nullable|string|max:50',
        ])->validate();

        $page = (int) ($query['page'] ?? 1);
        $result = $query['group'] === 'vietqr' && ! $vietQr->isConfigured()
            ? ['items' => [], 'total' => 0]
            : $tasks->listTasks($query['group'], $query['number'] ?? null, $page);

        return ApiResponse::paginated($result['items'], $page, ProviderTaskRepository::PAGE_SIZE, $result['total']);
    }

    public function events(Request $request, ProviderEventService $events): JsonResponse
    {
        $data = Validator::make($request->json()->all(), [
            'id' => 'required|uuid',
            'event' => 'required|in:vietqr,picked_up,delivered,refused,return_arrived,cod',
            'lines' => 'required|array|list|min:1|max:25',
            'lines.*' => 'required|array:number,amount,tracking',
            'lines.*.number' => 'required|distinct|regex:/^ORD-[0-9]{1,18}$/D',
            'lines.*.amount' => 'required_if:event,vietqr,cod|integer|min:1',
            'lines.*.tracking' => 'required_unless:event,vietqr|string|max:60',
            'transferred_at' => 'required_if:event,cod|date_format:Y-m-d\TH:i:sP',
        ])->validate();

        return ApiResponse::success($events->receive($data, $request->getContent()));
    }
}
