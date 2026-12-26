<?php

namespace App\Modules\Identity\Repositories;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class UserRepository
{
    public function orderContact(int $userId): ?object
    {
        return DB::table('users')->where('id', $userId)->first(['id', 'fullname', 'email', 'phone']);
    }

    /**
     * Escape ký tự LIKE pattern cho SQL Server.
     */
    protected function escapeLike(string $value): string
    {
        return str_replace(
            ['[', '%', '_'],
            ['[[]', '[%]', '[_]'],
            $value
        );
    }

    /**
     * Tìm người dùng theo ID bằng Query Builder.
     */
    public function findById(int $id): ?object
    {
        return DB::table('users')->where('id', $id)->first();
    }

    /**
     * Tìm người dùng kèm thông tin Role theo ID.
     */
    public function findWithRole(int $id): ?object
    {
        return DB::table('users')
            ->join('roles', 'users.role_id', '=', 'roles.id')
            ->where('users.id', $id)
            ->select([
                'users.*',
                'roles.code as role',
                'roles.name as role_name',
            ])
            ->first();
    }

    /**
     * Tìm người dùng theo email bằng Query Builder.
     */
    public function findByEmail(string $email): ?object
    {
        return DB::table('users')->where('email', $email)->first();
    }

    /**
     * Tạo mới người dùng bằng Query Builder.
     */
    public function create(array $data): int
    {
        $now = Carbon::now('UTC')->format('Y-m-d H:i:s.u');
        $data['created_at'] = $now;
        $data['updated_at'] = $now;

        return (int) DB::table('users')->insertGetId($data);
    }

    /**
     * Cập nhật mật khẩu băm cho người dùng.
     */
    public function updatePassword(int $id, string $hash): bool
    {
        DB::table('users')->where('id', $id)->update([
            'password_hash' => $hash,
            'session_version' => DB::raw('session_version + 1'),
            'updated_at' => Carbon::now('UTC')->format('Y-m-d H:i:s.u'),
        ]);

        return true;
    }

    /**
     * Cập nhật thông tin profile người dùng (fullname, phone, address).
     */
    public function updateProfile(int $id, array $data): bool
    {
        $allowed = array_intersect_key($data, array_flip(['fullname', 'phone', 'address', 'latitude', 'longitude']));
        $allowed['updated_at'] = Carbon::now('UTC')->format('Y-m-d H:i:s.u');

        DB::table('users')->where('id', $id)->update($allowed);

        return true;
    }

    /**
     * Cập nhật trạng thái người dùng (Active / Suspended).
     */
    public function updateStatus(int $id, string $status): bool
    {
        DB::table('users')->where('id', $id)->update([
            'status' => $status,
            'updated_at' => Carbon::now('UTC')->format('Y-m-d H:i:s.u'),
        ]);

        return true;
    }

    /**
     * Lấy danh sách người dùng phân trang phục vụ Admin.
     */
    public function getPaginatedUsers(array $filters, int $page, int $pageSize): array
    {
        $query = DB::table('users')
            ->join('roles', 'users.role_id', '=', 'roles.id')
            ->select([
                'users.id',
                'users.role_id',
                'roles.code as role',
                'roles.name as role_name',
                'users.fullname',
                'users.email',
                'users.phone',
                'users.address',
                'users.avatar_path',
                'users.status',
                'users.created_at',
                'users.updated_at',
            ]);

        if (! empty($filters['status'])) {
            $query->where('users.status', $filters['status']);
        }

        if (! empty($filters['role'])) {
            $query->where('roles.code', $filters['role']);
        }

        if (! empty($filters['q'])) {
            $escaped = $this->escapeLike(trim($filters['q']));
            $query->where(function ($sub) use ($escaped) {
                $sub->where('users.fullname', 'like', "%{$escaped}%")
                    ->orWhere('users.email', 'like', "%{$escaped}%")
                    ->orWhere('users.phone', 'like', "%{$escaped}%");
            });
        }

        $total = $query->count();
        $offset = ($page - 1) * $pageSize;
        $items = $query->orderBy('users.id', 'desc')
            ->offset($offset)
            ->limit($pageSize)
            ->get();

        return [
            'total' => $total,
            'items' => $items,
        ];
    }
}
