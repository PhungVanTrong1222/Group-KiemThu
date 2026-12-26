<?php

namespace App\Modules\Order\Services;

use App\Shared\Exceptions\BusinessException;

/** Dùng cho cả chi tiết đơn và kiểm tra lại sau khi đã khóa đơn để ghi. */
final class OrderActionPolicy
{
    public function customer(string $status, ?string $paymentMethod): array
    {
        if (! $paymentMethod) {
            return [];
        }

        return ($status === 'Pending' && $paymentMethod === 'COD') || $status === 'Confirmed'
            ? ['CANCEL_ORDER']
            : [];
    }

    public function admin(string $status, ?string $paymentMethod, ?object $shipment): array
    {
        if (! $paymentMethod) {
            return [];
        }

        return match ($status) {
            'Pending' => $paymentMethod === 'COD' ? ['CONFIRM_ORDER', 'CANCEL_ORDER'] : [],
            'Confirmed' => ['START_PROCESSING', 'CANCEL_ORDER'],
            'Processing' => $shipment
                ? ($shipment->status === 'Created' ? ['REPORT_SHORTAGE', 'CANCEL_ORDER'] : [])
                : ['CREATE_WAYBILL', 'REPORT_SHORTAGE', 'CANCEL_ORDER'],
            'DeliveryFailed' => ['CONFIRM_RETURN'],
            default => [],
        };
    }

    public function authorize(string $action, object $order, object $payment, ?object $shipment, array $data): void
    {
        $required = match ($action) {
            'Confirmed' => 'CONFIRM_ORDER',
            'Processing' => 'START_PROCESSING',
            'waybill' => 'CREATE_WAYBILL',
            'Returned' => 'CONFIRM_RETURN',
            'Cancelled' => empty($data['shortages']) ? 'CANCEL_ORDER' : 'REPORT_SHORTAGE',
            'customer_cancelled' => 'CANCEL_ORDER',
            default => null, // Sự kiện từ dịch vụ vận chuyển, thanh toán hoặc lịch tự động.
        };
        if ($required === null) {
            return;
        }

        $allowed = $action === 'customer_cancelled'
            ? $this->customer($order->status, $payment->method)
            : $this->admin($order->status, $payment->method, $shipment);

        if (! in_array($required, $allowed, true)) {
            if ($required === 'CANCEL_ORDER') {
                throw new BusinessException('ORDER_CANNOT_BE_CANCELLED', 'Đơn hàng không còn được phép hủy.', 409);
            }

            throw new BusinessException('INVALID_ORDER_STATUS', 'Thao tác không phù hợp với trạng thái đơn hàng.', 409);
        }
    }
}
