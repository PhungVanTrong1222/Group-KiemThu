<?php

namespace App\Modules\Order\Repositories;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final class ProviderTaskRepository
{
    public const PAGE_SIZE = 25;

    // Chỉ cung cấp dữ liệu phục vụ đối soát, không gửi thông tin người nhận.
    public function listTasks(string $group, ?string $number, int $page): array
    {
        $orders = DB::table('orders as o')->join('payments as p', 'p.order_id', '=', 'o.id')
            ->leftJoin('shipments as s', 's.order_id', '=', 'o.id')
            ->select('o.order_number as number', 'o.status', 'o.payment_expires_at as expires',
                'p.method', 'p.amount', 's.tracking', 's.status as shipment');
        if ($number !== null && $number !== '') {
            $orders->where('o.order_number', $number);
        }
        switch ($group) {
            case 'vietqr':
                $orders->where(['o.status' => 'Pending', 'p.status' => 'Pending', 'p.method' => 'VietQR'])
                    ->where('o.payment_expires_at', '>', now('UTC')->format('Y-m-d H:i:s.u'));
                break;
            case 'shipping':
                $orders->whereIn('s.status', ['Created', 'Shipped'])->whereIn('o.status', ['Processing', 'Shipped']);
                break;
            case 'returns':
                $orders->where('o.status', 'DeliveryFailed')->whereIn('s.status', ['DeliveryFailed', 'AwaitingReceipt']);
                break;
            case 'cod':
                $orders->where(['p.method' => 'COD', 'p.status' => 'Processing', 'o.status' => 'Delivered', 's.status' => 'Delivered']);
                break;
            case 'refunds':
                $orders->join('payment_events as e', 'e.order_id', '=', 'o.id')
                    ->where(['p.status' => 'Refunded', 'e.kind' => 'refund'])->addSelect('e.reference');
                break;
        }
        $total = (clone $orders)->count();
        $rows = $orders->orderByDesc('o.id')->forPage($page, self::PAGE_SIZE)->get();
        foreach ($rows as $row) {
            $row->amount = (int) $row->amount;
            $row->expires = $row->expires ? Carbon::parse($row->expires, 'UTC')->toISOString() : null;
        }

        return ['items' => $rows->all(), 'total' => $total];
    }
}
