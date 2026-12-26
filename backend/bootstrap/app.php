<?php

use App\Shared\Exceptions\BusinessException;
use App\Shared\Helpers\ApiResponse;
use App\Shared\Middleware\CheckPermission;
use App\Shared\Middleware\EnsureUserActive;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->statefulApi();
        $middleware->redirectGuestsTo(fn () => config('shop.frontend_url').config('shop.login_path'));
        $middleware->trimStrings(except: ['new_password', 'new_password_confirmation']);
        $middleware->web(append: [EnsureUserActive::class]);

        $middleware->encryptCookies(except: [
            'guest_cart_token',
        ]);

        $middleware->api(append: [
            EnsureUserActive::class,
            AddQueuedCookiesToResponse::class,
        ]);

        $middleware->alias([
            'permission' => CheckPermission::class,
            'active' => EnsureUserActive::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );

        $exceptions->render(function (BusinessException $e, Request $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return ApiResponse::error(
                    $e->getErrorCode(),
                    $e->getMessage(),
                    $e->getHttpStatus(),
                    $e->getDetails()
                );
            }
        });

        $exceptions->render(function (HttpException $e, Request $request) {
            if ($e->getStatusCode() === 419 && ($request->is('api/*') || $request->expectsJson())) {
                return ApiResponse::error(
                    'CSRF_TOKEN_MISMATCH',
                    'Phiên bảo mật đã hết hạn. Vui lòng thử lại.',
                    419
                );
            }
        });

        $exceptions->render(function (ValidationException $e, Request $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return ApiResponse::error(
                    'VALIDATION_ERROR',
                    'Vui lòng kiểm tra lại thông tin đã nhập.',
                    422,
                    $e->errors()
                );
            }
        });

        $exceptions->render(function (AuthenticationException $e, Request $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return ApiResponse::error(
                    'UNAUTHENTICATED',
                    'Vui lòng đăng nhập để tiếp tục.',
                    401
                );
            }
        });

        $exceptions->render(function (AuthorizationException $e, Request $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return ApiResponse::error(
                    'PERMISSION_DENIED',
                    'Bạn không có quyền thực hiện thao tác này.',
                    403
                );
            }
        });

        $exceptions->render(function (AccessDeniedHttpException $e, Request $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return ApiResponse::error(
                    'PERMISSION_DENIED',
                    'Bạn không có quyền thực hiện thao tác này.',
                    403
                );
            }
        });

        $exceptions->render(function (NotFoundHttpException $e, Request $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return ApiResponse::error(
                    'RESOURCE_NOT_FOUND',
                    'Không tìm thấy dữ liệu yêu cầu.',
                    404
                );
            }
        });

        $exceptions->render(function (ModelNotFoundException $e, Request $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return ApiResponse::error(
                    'RESOURCE_NOT_FOUND',
                    'Không tìm thấy dữ liệu yêu cầu.',
                    404
                );
            }
        });

        $exceptions->render(function (Throwable $e, Request $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                if ($e instanceof HttpExceptionInterface) {
                    $status = $e->getStatusCode();
                    $message = match ($status) {
                        403 => 'Bạn không có quyền thực hiện thao tác này.',
                        413 => 'Dữ liệu gửi lên vượt dung lượng cho phép.',
                        429 => 'Quá nhiều yêu cầu. Vui lòng thử lại sau.',
                        default => 'Không thể xử lý yêu cầu.',
                    };

                    return ApiResponse::error('HTTP_'.$status, $message, $status)->withHeaders($e->getHeaders());
                }
                $reference = (string) Str::uuid();
                Log::error('Lỗi xử lý API', [
                    'reference' => $reference, 'exception_class' => $e::class,
                    'route' => $request->route()?->uri(), 'method' => $request->method(),
                    'file' => basename($e->getFile()), 'line' => $e->getLine(),
                ]);

                return ApiResponse::error('INTERNAL_ERROR', "Máy chủ gặp lỗi. Vui lòng thử lại. Mã tra cứu {$reference}", 500);
            }
        });
    })->create();
