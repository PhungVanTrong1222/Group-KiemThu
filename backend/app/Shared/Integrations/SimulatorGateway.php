<?php

namespace App\Shared\Integrations;

use App\Shared\Exceptions\BusinessException;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

final class SimulatorGateway implements CommerceProvider
{
    public function __construct(private ProviderSignature $signer) {}

    // Các lệnh này trả kết quả ngay, không gọi ngược vào đơn đang bị khóa.
    private function command(string $operation, array $data): string
    {
        $path = '/internal/'.$operation;
        $body = json_encode($data, JSON_THROW_ON_ERROR);
        $time = (string) time();
        $signature = $this->signer->sign('POST', $path, $time, $body);
        $failure = new BusinessException('PROVIDER_UNAVAILABLE', 'Dịch vụ chưa phản hồi. Vui lòng thử lại.', 503);
        try {
            $response = Http::connectTimeout(1)->timeout(2)->withoutRedirecting()
                ->withHeaders(['X-Time' => $time, 'X-Signature' => $signature])
                ->withBody($body, 'application/json')->post(config('provider.url').$path);
        } catch (ConnectionException) {
            throw $failure;
        }
        $expected = $this->signer->sign('RESULT', $path, $signature, $response->body());
        if (! $response->ok() || ! hash_equals($expected, (string) $response->header('X-Signature'))
            || ! is_string($response->json('result')) || $response->json('result') === '') {
            throw $failure;
        }

        return $response->json('result');
    }

    public function ready(): bool
    {
        return $this->command('status', []) === 'ready';
    }

    public function issueQr(string $number, int $amount): string
    {
        return $this->command('qr', compact('number', 'amount'));
    }

    public function createWaybill(string $number, array $package, int $cod): string
    {
        $package = array_map('intval', array_intersect_key($package, array_flip(['weight_g', 'length_cm', 'width_cm', 'height_cm'])));
        ksort($package);

        return $this->command('waybill', compact('number', 'package', 'cod'));
    }

    public function cancelWaybill(string $number, string $tracking): void
    {
        if ($this->command('cancel', compact('number', 'tracking')) !== $tracking) {
            throw new BusinessException('WAYBILL_CONFLICT', 'Không xác nhận được mã vận đơn cần hủy.', 409);
        }
    }

    public function refund(string $number, int $amount): string
    {
        return $this->command('refund', compact('number', 'amount'));
    }
}
