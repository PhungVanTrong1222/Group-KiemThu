<?php

namespace App\Shared\Integrations;

use App\Shared\Exceptions\BusinessException;

final class ProviderSignature
{
    public function sign(string $operation, string $path, string $time, string $body): string
    {
        $file = config('provider.key_file');
        $key = is_readable($file) ? trim((string) file_get_contents($file)) : '';
        if (! preg_match('/^[a-f0-9]{64}$/D', $key)) {
            throw new BusinessException('PROVIDER_UNAVAILABLE', 'Chưa kết nối được dịch vụ. Vui lòng thử lại.', 503);
        }

        return hash_hmac('sha256', implode("\n", [$operation, $path, $time, $body]), $key);
    }
}
