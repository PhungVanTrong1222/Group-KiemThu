<?php

namespace App\Modules\Order\Services;

use App\Modules\Inventory\Repositories\InventoryRepository;
use App\Modules\Order\Repositories\OrderRepository;
use App\Modules\Order\Repositories\OrderStatusHistoryRepository;
use App\Modules\Payment\Repositories\PaymentRepository;
use App\Modules\Payment\Services\PaymentSettlementService;
use App\Modules\Payment\Services\VietQrService;
use App\Modules\Voucher\Services\VoucherService;
use App\Modules\Shipping\Services\ShipmentService;
use App\Shared\Exceptions\BusinessException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

class OrderWorkflow
{
    public function __construct(
        private OrderRepository $orders,
        private PaymentRepository $payments,
        private PaymentSettlementService $settlement,
        private VietQrService $vietQr,
        private VoucherService $vouchers,
        private OrderActionPolicy $actions,
        private InventoryRepository $stock,
        private ShipmentService $shipments,
        private OrderStatusHistoryRepository $history
    ) {}

    // Khóa theo cùng thứ tự cho thao tác khách, chủ cửa hàng và thông báo dịch vụ.
    public function apply(string $number, string $action, array $data = [], ?int $actor = null): array
    {
        try {
            return DB::transaction(function () use ($number, $action, $data, $actor) {
                $order = $this->orders->findOrderByNumberForUpdate($number);
                if (! $order || ($action === 'customer_cancelled' && (int) $order->user_id !== $actor)) {
                    throw new BusinessException('RESOURCE_NOT_FOUND', 'Không tìm thấy đơn hàng.', 404);
                }
                $payment = $this->payments->findPaymentByOrderIdForUpdate($order->id);
                if (! $payment) {
                    throw new BusinessException('PAYMENT_NOT_FOUND', 'Chưa có thông tin thanh toán.', 409);
                }
                $shipment = $this->shipments->lockForOrder($order->id);
                $now = now('UTC');
                $old = $next = $order->status;
                $cod = $payment->method === 'COD';
                $reason = $data['reason'] ?? null;
                $result = ['order_number' => $number, 'previous_status' => $old, 'status' => $old];
                $invalid = new BusinessException('INVALID_ORDER_STATUS', 'Thao tác không phù hợp với trạng thái đơn hàng.', 409);

                // Gửi lại cùng thông tin kiện hàng chỉ trả về vận đơn đã tạo.
                if ($action === 'waybill' && $shipment) {
                    if ($old !== 'Processing' || ! $this->shipments->matchesPackage($shipment, $data)) {
                        throw $invalid;
                    }

                    return $result + ['tracking' => $shipment->tracking];
                }
                $this->actions->authorize($action, $order, $payment, $shipment, $data);

                switch ($action) {
                    case 'Confirmed':
                    case 'Processing':
                        $next = $action;
                        $action = 'admin_status_updated';
                        break;
                    case 'waybill':
                        $tracking = $this->shipments->createWaybill($order->id, $number, $data, $cod ? $payment->amount : 0, $now);
                        $result['tracking'] = $tracking;
                        $reason = $tracking;
                        break;
                    case 'return_arrived':
                        if ($old !== 'DeliveryFailed' || ! $shipment || $shipment->tracking !== $data['tracking']) {
                            throw $invalid;
                        }
                        if ($shipment->status === 'AwaitingReceipt') {
                            return $result;
                        }
                        // Hãng báo đã trả kiện. Chỉ Admin xác nhận nhận đủ mới nhập lại kho.
                        $this->shipments->updateStatus($order->id, 'AwaitingReceipt', $now);
                        $reason = $shipment->tracking;
                        break;
                    case 'picked_up':
                    case 'delivered':
                    case 'refused':
                        if (! $shipment || $shipment->tracking !== $data['tracking']) {
                            throw $invalid;
                        }
                        [$required,$next] = match ($action) {
                            'picked_up' => ['Processing', 'Shipped'],
                            'delivered' => ['Shipped', 'Delivered'],
                            'refused' => ['Shipped', 'DeliveryFailed'],
                        };
                        if ($old === $next) {
                            return $result;
                        }
                        if ($old !== $required || $shipment->status === 'Cancelled') {
                            throw $invalid;
                        }
                        if ($action === 'refused' && $cod && DB::table('payment_events')
                            ->where(['order_id' => $order->id, 'kind' => 'cod'])->exists()) {
                            throw new BusinessException('COD_ALREADY_RECEIVED', 'Đơn đã có giao dịch COD, cần kiểm tra kết quả giao hàng.', 409);
                        }
                        $this->shipments->updateStatus($order->id, $next, $now);
                        $reason = $shipment->tracking;
                        if ($next === 'Delivered' && $cod) {
                            $this->settlement->confirmCodDelivery($payment);
                        }
                        break;
                    case 'cod':
                    case 'vietqr':
                        if (! $this->settlement->receive($order, $payment, $shipment, $action, $data, $now)) {
                            return $result;
                        }
                        if (! $cod) {
                            $next = 'Confirmed';
                        }
                        $reason = $data['reference'];
                        break;
                    case 'Returned':
                        $next = 'Returned';
                        $this->shipments->updateStatus($order->id, 'Returned', $now);
                        $reason = 'Đã nhận đủ kiện hàng khách từ chối nhận';
                        $this->restore($order, $payment, $actor, true, [], $reason);
                        break;
                    case 'expired':
                    case 'Cancelled':
                    case 'customer_cancelled':
                        if ($action === 'expired') {
                            if (! $this->settlement->canExpire($order, $payment, $now)) {
                                return $result;
                            }
                            $reason = 'Hết hạn thanh toán VietQR';
                        }
                        if ($shipment) {
                            if (! $this->shipments->cancelBeforePickup($shipment, $number, $now)) {
                                throw $invalid;
                            }
                        }
                        $next = 'Cancelled';
                        $this->restore($order, $payment, $actor, false, $data['shortages'] ?? [], $reason);
                        $result['cancelled_at'] = $now->toISOString();
                        if ($action === 'Cancelled') {
                            $action = 'admin_status_updated';
                        }
                        break;
                    default:
                        throw $invalid;
                }

                if ($next !== $old) {
                    $this->orders->updateOrderStatus($order->id, $next);
                }
                $this->history->create(['order_id' => $order->id, 'actor_user_id' => $actor, 'from_status' => $old,
                    'to_status' => $next, 'action' => $action, 'reason' => $reason]);
                $result['status'] = $next;

                return $result + ['reason' => $reason, 'updated_at' => $now->toISOString()];
            }, 3);
        } catch (UniqueConstraintViolationException $e) {
            throw new BusinessException('DUPLICATE_EVENT', 'Giao dịch đã được ghi nhận.', 409);
        }
    }

    private function restore(object $order, object $payment, ?int $actor, bool $returned, array $shortages, ?string $reason): void
    {
        $items = $this->orders->getOrderItems($order->id)->sortBy('variant_id');
        foreach ($items as $item) {
            $this->stock->move($item->variant_id, $item->quantity, $returned ? 'Nhận lại hàng' : 'Hủy đơn', $actor, $order->id);
        }
        foreach ($shortages as $line) {
            $item = $items->firstWhere('variant_id', $line['variant_id']);
            if (! $item || $line['quantity'] > $item->quantity) {
                throw new BusinessException('INVALID_SHORTAGE', 'Số lượng thiếu hoặc hỏng không phù hợp với đơn hàng.', 422);
            }
            $this->stock->move($item->variant_id, -$line['quantity'], 'Thiếu hoặc hỏng khi soạn hàng', $actor, $order->id);
        }
        if (! $returned && $order->voucher_code) {
            $this->vouchers->releaseForCancelledOrder($order->id, $order->voucher_code);
        }
        $this->settlement->cancelOrRefund($payment, $order->order_number, $reason);
    }

    public function expirePending(): void
    {
        if (! $this->vietQr->isConfigured()) {
            return;
        }

        $firstFailure = null;
        foreach ($this->orders->expiredVietQrOrders()->lazyById(100) as $order) {
            try {
                $this->apply($order->order_number, 'expired');
            } catch (BusinessException $e) {
                // Một đơn bất thường không được chặn các đơn khác trong cùng lượt.
                $firstFailure ??= $e;
            }
        }

        if ($firstFailure) {
            throw $firstFailure;
        }
    }
}
