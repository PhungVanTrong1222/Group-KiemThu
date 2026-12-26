<?php

namespace App\Shared\Middleware;

use App\Shared\Helpers\ApiResponse;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

class EnsureUserActive
{
    /**
     * Handle an incoming request.
     *
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user && $request->hasSession()) {
            $session = $request->session();
            $limit = DB::table('roles')->where('id', $user->role_id)->value('code') === 'admin' ? 1800 : 7200;
            if ((int) $session->get('account_version', 0) !== (int) $user->session_version
                || time() - $session->get('last_activity', time()) >= $limit) {
                Auth::guard('web')->logout();
                $session->invalidate();
                $session->regenerateToken();

                return $request->is('api/*')
                    ? ApiResponse::error('SESSION_EXPIRED', 'Phiên đăng nhập đã hết hạn.', 401)
                    : redirect()->away(config('shop.frontend_url').config('shop.login_path'));
            }
            if (! $request->isMethod('GET') || ! $request->is('api/orders/*', 'api/v1/orders/*')) {
                $session->put('last_activity', time());
            }
        }
        if ($user && $user->status !== 'Active') {
            Auth::guard('web')->logout();

            if ($request->hasSession()) {
                $request->session()->invalidate();
                $request->session()->regenerateToken();
            }

            return ApiResponse::error('ACCOUNT_SUSPENDED', 'Tài khoản của bạn đã bị khóa', 403);
        }

        return $next($request);
    }
}
