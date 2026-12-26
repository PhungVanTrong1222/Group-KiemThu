<?php

namespace App\Modules\Payment\Services;

use App\Shared\Exceptions\BusinessException;
use App\Shared\Integrations\CommerceProvider;

/** QR nội bộ phục vụ mô phỏng. Không chứa thông tin tài khoản ngân hàng. */
class VietQrService
{
    public function __construct(private CommerceProvider $provider) {}

    public function issue(string $orderNumber, float $amount): array
    {
        $instructions = $this->buildInstructions($orderNumber, $amount);
        $instructions['payload'] = $this->provider->issueQr($orderNumber, (int) $amount);

        return $instructions;
    }

    public function isConfigured(): bool
    {
        return (bool) config('techshop.payment_available');
    }

    // Đọc lại mã theo giao thức cố định, không cấp lại khi trang kiểm tra trạng thái.
    public function buildInstructions(string $orderNumber, float $amount): array
    {
        if (! $this->isConfigured()) {
            throw new BusinessException('VIETQR_UNAVAILABLE', 'Dịch vụ VietQR đang gián đoạn.', 503);
        }

        return [
            'simulated' => true, 'amount' => $amount, 'transfer_content' => $orderNumber,
            'payload' => 'TECHSHOP-SIM|'.$orderNumber.'|'.(int) $amount,
        ];
    }
}
