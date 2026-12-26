<?php

namespace App\Modules\Payment\Services;

use App\Modules\Payment\Repositories\PaymentRepository;
use App\Shared\Exceptions\BusinessException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use App\Shared\Integrations\CommerceProvider;

/** Các thao tác nhận và hoàn tiền chạy trong giao dịch đã khóa đơn, thanh toán và vận đơn. */
final class PaymentSettlementService
{
    public function __construct(
        private PaymentRepository $payments,
        private VietQrService $vietQr,
        private CommerceProvider $provider,
    ) {}

    public function canExpire(object $order, object $payment, Carbon $now): bool
    {
        return $payment->method === 'VietQR'
            && $order->status === 'Pending'
            && $payment->status === 'Pending'
            && $order->payment_expires_at
            && $now->gte(Carbon::parse($order->payment_expires_at, 'UTC'))
            && $this->vietQr->isConfigured()
            && ! DB::table('payment_events')->where(['order_id' => $order->id, 'kind' => 'vietqr'])->exists();
    }

    // Có thể nhận thông báo chuyển tiền COD trước thông báo giao hàng.
    public function confirmCodDelivery(object $payment): void
    {
        $receipt = DB::table('payment_events')->where(['order_id' => $payment->order_id, 'kind' => 'cod'])->first();
        $this->payments->updatePayment($payment->id, [
            'status' => $receipt ? 'Paid' : 'Processing',
            'paid_at' => $receipt?->occurred_at,
        ]);
    }

    /** Trả về false nếu đã ghi nhận đúng giao dịch này. */
    public function receive(object $order, object $payment, ?object $shipment, string $action, array $data, Carbon $now): bool
    {
        if ($action === 'vietqr' && ! $this->vietQr->isConfigured()) {
            throw new BusinessException('VIETQR_UNAVAILABLE', 'Dịch vụ thanh toán tạm gián đoạn.', 503);
        }

        $invalid = new BusinessException('INVALID_ORDER_STATUS', 'Giao dịch không phù hợp với trạng thái đơn hàng.', 409);
        $cod = $payment->method === 'COD';
        $old = $order->status;
        if (($action === 'cod') !== $cod || (float) $data['amount'] !== (float) $payment->amount) {
            throw new BusinessException('PAYMENT_MISMATCH', 'Phương thức hoặc số tiền không khớp.', 409);
        }
        if ($cod && (! $shipment || $shipment->tracking !== $data['tracking'])) {
            throw $invalid;
        }
        $existing = DB::table('payment_events')->where('reference', $data['reference'])->first();
        if ($existing) {
            if ((int) $existing->order_id !== (int) $order->id || $existing->kind !== $action) {
                throw $invalid;
            }
            if ($cod && ! Carbon::parse($existing->occurred_at, 'UTC')->equalTo(Carbon::parse($data['transferred_at']))) {
                throw $invalid;
            }

            return false;
        }
        if ($payment->status === 'Paid') {
            throw $invalid;
        }
        if ($cod) {
            if (! in_array($old, ['Shipped', 'Delivered'], true)) {
                throw $invalid;
            }
            $occurred = Carbon::parse($data['transferred_at'])->utc();
            if ($occurred->gt($now) || $occurred->lt(Carbon::parse($order->created_at, 'UTC')->startOfSecond())) {
                throw $invalid;
            }
        } else {
            if ($old !== 'Pending' || ! $order->payment_expires_at
                || $now->gte(Carbon::parse($order->payment_expires_at, 'UTC'))) {
                throw $invalid;
            }
            $occurred = $now;
        }
        $timestamp = $occurred->format('Y-m-d H:i:s.u');
        DB::table('payment_events')->insert([
            'order_id' => $order->id,
            'kind' => $action,
            'reference' => $data['reference'],
            'amount' => $payment->amount,
            'occurred_at' => $timestamp,
        ]);
        if (! $cod || $old === 'Delivered') {
            $this->payments->updatePayment($payment->id, ['status' => 'Paid', 'paid_at' => $timestamp]);
        }

        return true;
    }

    public function cancelOrRefund(object $payment, string $number, ?string $reason): void
    {
        $refund = $payment->method === 'VietQR' && $payment->status === 'Paid';
        if ($refund) {
            DB::table('payment_events')->insert([
                'order_id' => $payment->order_id,
                'kind' => 'refund',
                'reason' => $reason,
                'reference' => $this->provider->refund($number, (int) $payment->amount),
                'amount' => $payment->amount,
                'occurred_at' => now('UTC'),
            ]);
        }
        $this->payments->updatePayment($payment->id, ['status' => $refund ? 'Refunded' : 'Cancelled']);
        $this->payments->cancelPendingAttempts($payment->id);
    }
}
