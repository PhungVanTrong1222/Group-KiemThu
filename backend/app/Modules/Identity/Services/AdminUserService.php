<?php

namespace App\Modules\Identity\Services;

use App\Modules\Identity\Repositories\UserRepository;
use App\Shared\Exceptions\BusinessException;
use Illuminate\Support\Facades\DB;

class AdminUserService
{
    public function __construct(
        protected UserRepository $userRepository
    ) {}

    /**
     * Lấy danh sách người dùng phân trang cho Admin.
     */
    public function getPaginatedUsers(array $filters, int $page = 1, int $pageSize = 15): array
    {
        $result = $this->userRepository->getPaginatedUsers($filters, $page, $pageSize);

        $history = DB::table('account_history as h')->join('users as u', 'u.id', '=', 'h.actor_id')
            ->whereIn('h.user_id', collect($result['items'])->pluck('id'))
            ->orderByDesc('h.id')->get(['h.*', 'u.fullname as actor'])->groupBy('user_id');
        $items = collect($result['items'])->map(function ($user) use ($history) {
            return $this->formatUserDto($user) + ['history' => $history->get($user->id, [])];
        })->all();

        return [
            'total' => (int) $result['total'],
            'items' => $items,
        ];
    }

    /**
     * Cập nhật trạng thái người dùng (Active / Suspended).
     */
    public function updateStatus(int $currentAdminId, int $targetUserId, string $status, ?string $reason = null): array
    {
        return DB::transaction(function () use ($currentAdminId, $targetUserId, $status, $reason) {
            DB::table('users')->where('id', $targetUserId)->lockForUpdate()->first();
            $user = $this->userRepository->findWithRole($targetUserId);
            if (! $user || $user->role !== 'customer') {
                throw new BusinessException('INVALID_ACCOUNT', 'Chỉ được khóa hoặc mở khóa tài khoản khách hàng.', 422);
            }
            if ($user->status !== $status) {
                $this->userRepository->updateStatus($targetUserId, $status);
                DB::table('users')->where('id', $targetUserId)->increment('session_version');
                DB::table('account_links')->where('email', $user->email)->delete();
                DB::table('account_history')->insert([
                    'user_id' => $targetUserId, 'actor_id' => $currentAdminId, 'from_status' => $user->status,
                    'to_status' => $status, 'reason' => $reason, 'created_at' => now('UTC'),
                ]);
            }

            return $this->formatUserDto($this->userRepository->findWithRole($targetUserId));
        });
    }

    /**
     * Định dạng User DTO cho Admin.
     */
    protected function formatUserDto(object $user): array
    {
        return [
            'id' => (string) $user->id,
            'fullname' => $user->fullname,
            'email' => $user->email,
            'phone' => $user->phone,
            'address' => $user->address,
            'avatar_path' => $user->avatar_path,
            'status' => $user->status,
            'role' => $user->role ?? null,
            'created_at' => $user->created_at,
            'updated_at' => $user->updated_at,
        ];
    }
}
