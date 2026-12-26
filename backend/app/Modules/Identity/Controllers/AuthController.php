<?php

namespace App\Modules\Identity\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Identity\Requests\ChangePasswordRequest;
use App\Modules\Identity\Requests\LoginRequest;
use App\Modules\Identity\Requests\RegisterRequest;
use App\Modules\Identity\Services\AccountLinkService;
use App\Modules\Identity\Services\AuthService;
use App\Shared\Helpers\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AuthController extends Controller
{
    public function __construct(
        protected AuthService $authService
    ) {}

    public function sendLink(Request $request, AccountLinkService $links): JsonResponse
    {
        $data = $request->validate(['email' => 'required|email|max:320', 'purpose' => 'required|in:register,reset']);
        $links->send($data['email'], $data['purpose']);

        return ApiResponse::success(['message' => 'Nếu email đủ điều kiện, bạn sẽ nhận được liên kết có hiệu lực trong 30 phút.']);
    }

    public function resetPassword(Request $request, AccountLinkService $links): JsonResponse
    {
        $links->reset($request->validate([
            'email' => 'required|email|max:320', 'token' => 'required|string|size:64',
            'password' => 'required|string|min:15|max:64|confirmed',
        ]));

        return ApiResponse::success(['message' => 'Đã đặt lại mật khẩu.']);
    }

    /**
     * Đăng ký người dùng mới.
     */
    public function register(RegisterRequest $request, AccountLinkService $links): JsonResponse
    {
        $data = $request->validated();
        $userDto = DB::transaction(function () use ($data, $links) {
            $links->consume($data['email'], 'register', $data['token']);

            return $this->authService->register($data);
        });

        return ApiResponse::success($userDto, 201);
    }

    /**
     * Đăng nhập người dùng vào hệ thống.
     */
    public function login(LoginRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $userDto = $this->authService->login($validated['email'], $validated['password'], $request);

        return ApiResponse::success($userDto, 200);
    }

    /**
     * Đăng xuất người dùng.
     */
    public function logout(Request $request): JsonResponse
    {
        $this->authService->logout($request);

        return ApiResponse::success(['message' => 'Đăng xuất thành công.'], 200);
    }

    /**
     * Lấy thông tin người dùng hiện tại (kèm roles, permissions).
     */
    public function me(Request $request): JsonResponse
    {
        $userDto = $this->authService->me((int) $request->user()->id);

        return ApiResponse::success($userDto, 200);
    }

    /**
     * Đổi mật khẩu người dùng.
     */
    public function changePassword(ChangePasswordRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $this->authService->changePassword(
            (int) $request->user()->id,
            $validated['current_password'],
            $validated['new_password']
        );

        return ApiResponse::success(['message' => 'Đổi mật khẩu thành công.'], 200);
    }
}
