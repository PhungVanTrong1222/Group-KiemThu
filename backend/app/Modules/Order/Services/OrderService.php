<?php

namespace App\Modules\Order\Services;

use App\Modules\Identity\Repositories\UserRepository;
use App\Modules\Order\Repositories\OrderRepository;
use App\Modules\Order\Repositories\OrderStatusHistoryRepository;
use App\Modules\Payment\Repositories\PaymentRepository;
use App\Modules\Payment\Services\VietQrService;
use App\Modules\Shipping\Services\ShipmentService;
use App\Shared\Exceptions\BusinessException;
use Illuminate\Support\Carbon;

class OrderService
{
    public function __construct(
        private OrderRepository $orders,
        private PaymentRepository $payments,
        private OrderStatusHistoryRepository $history,
        private VietQrService $vietQr,
        private OrderWorkflow $workflow,
        private OrderActionPolicy $actions,
        private ShipmentService $shipments,
        private UserRepository $users,
    ) {}

    public function listUserOrders(int $userId, array $filters): array
    {
        [$page, $size] = $this->pagination($filters, 10);
        $total = $this->orders->countUserOrders($userId, $filters);
        $items = $this->orders->listUserOrders($userId, $filters, $page, $size)
            ->map(fn ($row) => $this->formatRow($row, ['id']))->all();

        return ['items' => $items, 'page' => $page, 'page_size' => $size, 'total' => $total];
    }

    public function getUserOrderDetail(int $userId, string $orderNumber): array
    {
        $order = $this->orders->findUserOrderByNumber($userId, $orderNumber);
        if (! $order) {
            throw new BusinessException('RESOURCE_NOT_FOUND', 'Không tìm thấy đơn hàng', 404);
        }

        $detail = $this->detail($order, withProductLink: true);
        $payment = $detail['payment'];
        $detail['allowed_actions'] = $this->actions->customer($order->status, $payment['method'] ?? null);
        $showQr = $order->status === 'Pending' && $detail['seconds_left'] > 0
            && $payment && $payment['method'] === 'VietQR' && $payment['status'] === 'Pending'
            && $this->vietQr->isConfigured();

        $detail['payment_instructions'] = $showQr
            ? $this->vietQr->buildInstructions($order->order_number, $payment['amount'])
            : null;
        if ($order->status === 'Cancelled') {
            // Chỉ công khai nguồn hủy, không đưa ghi chú nội bộ vào trang của khách.
            $detail['cancelled_by'] = match ($this->history->cancellationAction($order->id)) {
                'expired' => 'timeout',
                'customer_cancelled' => 'customer',
                'admin_status_updated' => 'store',
                default => null,
            };
        }
        $detail['cancelled_for_timeout'] = ($detail['cancelled_by'] ?? null) === 'timeout'
            && $order->payment_method === 'VietQR';

        return $detail;
    }

    public function cancelUserOrder(int $userId, string $orderNumber, ?string $reason = null): array
    {
        return $this->workflow->apply($orderNumber, 'customer_cancelled', ['reason' => $reason], $userId);
    }

    public function workCounts(): array
    {
        return $this->orders->workCounts();
    }

    public function listAdminOrders(array $filters): array
    {
        [$page, $size] = $this->pagination($filters, 15);
        $total = $this->orders->countAdminOrders($filters);
        $items = $this->orders->listAdminOrders($filters, $page, $size)
            ->map(fn ($row) => $this->formatRow($row, ['id', 'user_id']))->all();

        return ['items' => $items, 'page' => $page, 'page_size' => $size, 'total' => $total];
    }

    public function getAdminOrderDetail(string $orderNumber): array
    {
        $order = $this->orders->findOrderByNumber($orderNumber);
        if (! $order) {
            throw new BusinessException('RESOURCE_NOT_FOUND', 'Không tìm thấy đơn hàng', 404);
        }

        $detail = $this->detail($order);
        $detail['allowed_actions'] = $this->actions->admin($order->status, $detail['payment']['method'] ?? null, $detail['shipment']);
        $user = $order->user_id !== null ? $this->users->orderContact($order->user_id) : null;
        $detail['user'] = $user ? $this->formatRow($user, ['id']) : null;
        $detail['status_history'] = $this->statusHistory($order->id);
        if ($detail['payment']) {
            $detail['payment']['attempts'] = $this->payments->getAttemptsByPaymentId((int) $detail['payment']['id'])
                ->map(fn ($row) => $this->formatRow($row, ['id', 'payment_id']))->all();
        }

        return $detail;
    }

    // Chỉ chứa các trường dùng chung sau khi đã kiểm tra quyền xem đơn.
    private function detail(object $order, bool $withProductLink = false): array
    {
        $id = (int) $order->id;
        $expires = $order->payment_expires_at ? Carbon::parse($order->payment_expires_at, 'UTC') : null;
        $payment = $this->payments->findPaymentByOrderId($id);

        return [
            'id' => (string) $order->id,
            'order_number' => $order->order_number,
            'status' => $order->status,
            'subtotal' => (float) $order->subtotal,
            'voucher_code' => $order->voucher_code,
            'discount_amount' => (float) $order->discount_amount,
            'shipping_fee' => (float) $order->shipping_fee,
            'total_amount' => (float) $order->total_amount,
            'shipping_address' => json_decode($order->shipping_address_snapshot, true),
            'payment_method' => $order->payment_method,
            'payment_expires_at' => $expires?->toISOString(),
            'seconds_left' => $expires ? max(0, (int) ceil(now('UTC')->diffInSeconds($expires, false))) : null,
            'shipment' => $this->shipment($id),
            'transactions' => $this->payments->eventsForOrder($id)
                ->map(fn ($event) => $this->formatRow($event))->all(),
            'note' => $order->note,
            'created_at' => $this->iso($order->created_at),
            'updated_at' => $this->iso($order->updated_at),
            'items' => $this->orders->getOrderItems($id, $withProductLink)
                ->map(fn ($row) => $this->formatRow($row, ['id', 'order_id', 'variant_id']))->all(),
            'payment' => $payment ? [
                'id' => (string) $payment->id,
                'order_id' => (string) $payment->order_id,
                'method' => $payment->method,
                'status' => $payment->status,
                'amount' => (float) $payment->amount,
                'paid_at' => $this->iso($payment->paid_at),
            ] : null,
        ];
    }

    private function statusHistory(int $orderId): array
    {
        return $this->history
            ->getByOrderId($orderId)
            ->map(function ($event) {
                return [
                    'id' => (string) $event->id,
                    'order_id' => (string) $event->order_id,
                    'from_status' => $event->from_status,
                    'to_status' => $event->to_status,
                    'action' => $event->action,
                    'reason' => $event->reason,
                    'created_at' => $this->iso($event->created_at),
                    'actor' => $event->actor_user_id !== null ? [
                        'id' => (string) $event->actor_user_id,
                        'fullname' => $event->actor_fullname,
                        'email' => $event->actor_email,
                    ] : null,
                ];
            })
            ->all();
    }

    private function pagination(array $filters, int $defaultSize): array
    {
        return [
            max(1, (int) ($filters['page'] ?? 1)),
            min(100, max(1, (int) ($filters['page_size'] ?? $defaultSize))),
        ];
    }

    private function shipment(int $orderId): ?object
    {
        $shipment = $this->shipments->findForOrder($orderId);

        return $shipment ? (object) $this->formatRow($shipment) : null;
    }

    private function iso(?string $value): ?string
    {
        return $value === null ? null : Carbon::parse($value, 'UTC')->toISOString();
    }

    private function formatRow(object $row, array $fields = []): array
    {
        $data = (array) $row;
        foreach ($fields as $field) {
            if (isset($data[$field])) {
                $data[$field] = (string) $data[$field];
            }
        }

        foreach (['created_at', 'updated_at', 'payment_expires_at', 'paid_at', 'occurred_at'] as $field) {
            if (isset($data[$field])) {
                $data[$field] = $this->iso($data[$field]);
            }
        }

        return $data;
    }
}
