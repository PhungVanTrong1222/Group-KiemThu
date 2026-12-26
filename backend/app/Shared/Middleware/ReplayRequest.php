<?php

namespace App\Shared\Middleware;

use App\Shared\Exceptions\BusinessException;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

class ReplayRequest
{
    public function handle(Request $request, Closure $next): Response
    {
        $key = $request->header('Idempotency-Key');
        if ($key === null) {
            return $next($request);
        }
        if (! preg_match('/^[a-zA-Z0-9_-]{8,100}$/D', $key)) {
            throw new BusinessException('INVALID_KEY', 'Mã yêu cầu không hợp lệ.', 422);
        }
        $variant = $request->route('variantId');
        $scope = $variant ? 'stock:'.$variant : 'user:'.$request->user()->id;
        $id = hash('sha256', $scope.':'.$key);
        $payload = $request->all();
        ksort($payload);
        $path = preg_replace('#^api/v1/#', 'api/', $request->path());
        $digest = hash('sha256', json_encode([$path, $request->user()->id, $payload], JSON_THROW_ON_ERROR));

        return DB::transaction(function () use ($id, $digest, $variant, $request, $next) {
            if ($variant) {
                DB::table('inventory')->where('variant_id', $variant)->lockForUpdate()->first();
            } else {
                DB::table('users')->where('id', $request->user()->id)->lockForUpdate()->first();
            }
            $prior = DB::table('request_receipts')->where('request_key', $id)->first();
            if ($prior) {
                if (! hash_equals($prior->digest, $digest)) {
                    throw new BusinessException('IDEMPOTENCY_CONFLICT', 'Mã yêu cầu đã dùng cho nội dung khác.', 409);
                }

                return response(Crypt::decryptString($prior->response), $prior->status, ['Content-Type' => 'application/json']);
            }
            $response = $next($request);
            if ($response->isSuccessful()) {
                DB::table('request_receipts')->insert([
                    'request_key' => $id, 'digest' => $digest, 'response' => Crypt::encryptString($response->getContent()),
                    'status' => $response->getStatusCode(), 'created_at' => now('UTC'),
                ]);
            }

            return $response;
        });
    }
}
