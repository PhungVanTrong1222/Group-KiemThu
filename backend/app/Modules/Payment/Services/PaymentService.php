<?php

namespace App\Modules\Payment\Services;

use App\Modules\Payment\Repositories\PaymentRepository;

class PaymentService
{
    public function __construct(protected PaymentRepository $paymentRepository) {}

    public function listAdminPayments(array $filters): array
    {
        $page = max(1, (int) ($filters['page'] ?? 1));
        $pageSize = min(100, max(1, (int) ($filters['page_size'] ?? 15)));
        $total = $this->paymentRepository->countAdminPayments($filters);
        $items = $this->paymentRepository->listAdminPayments($filters, $page, $pageSize)
            ->map(fn ($item) => $this->formatPayment((array) $item))
            ->all();

        return [
            'items' => $items,
            'page' => $page,
            'page_size' => $pageSize,
            'total' => $total,
        ];
    }

    /** @param array<string, mixed> $payment */
    private function formatPayment(array $payment): array
    {
        foreach (['id', 'order_id', 'user_id'] as $field) {
            if (isset($payment[$field]) && $payment[$field] !== null) {
                $payment[$field] = (string) $payment[$field];
            }
        }

        return $payment;
    }
}
