<?php

namespace App\Shared\Middleware;

use App\Shared\Exceptions\BusinessException;
use App\Shared\Integrations\ProviderSignature;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class VerifyProvider
{
    public function __construct(private ProviderSignature $signer) {}

    public function handle(Request $request, Closure $next): Response
    {
        $time = (string) $request->header('X-Time');
        $path = $request->getRequestUri();
        $signature = (string) $request->header('X-Signature');
        if (! app()->environment('local', 'testing') || ! ctype_digit($time) || abs(time() - (int) $time) > 60
            || ! hash_equals($this->signer->sign($request->method(), $path, $time, $request->getContent()), $signature)) {
            throw new BusinessException('INVALID_PROVIDER_SIGNATURE', 'Không xác thực được dịch vụ gửi yêu cầu.', 403);
        }

        $response = $next($request);
        $response->headers->set('Cache-Control', 'no-store');
        $response->headers->set('X-Signature', $this->signer->sign('RESULT', $path, $signature, $response->getContent()));

        return $response;
    }
}
