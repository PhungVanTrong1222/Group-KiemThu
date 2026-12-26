<?php

namespace App\Modules\Identity\Services;

use App\Shared\Exceptions\BusinessException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class AccountLinkService
{
    public function send(string $email, string $purpose): void
    {
        $email = strtolower(trim($email));
        $key = 'account-link:'.hash('sha256', $purpose.$email);
        if (! RateLimiter::attempt($key, 1, fn () => true, 60)) {
            return;
        }
        $user = DB::table('users')->where('email', $email)->first();
        if ($purpose === 'reset' && (! $user || $user->status !== 'Active' || ! $user->password_hash)) {
            return;
        }
        if ($purpose === 'register' && $user) {
            throw new BusinessException('EMAIL_TAKEN', 'Email này đã được sử dụng.', 409);
        }

        $token = Str::random(64);
        $identity = ['email' => $email, 'purpose' => $purpose];
        DB::table('account_links')->updateOrInsert($identity, [
            'digest' => hash('sha256', $token), 'created_at' => now('UTC'),
        ]);
        // Fragment không xuất hiện trong nhật ký HTTP của máy chủ.
        $url = config('shop.frontend_url').config('shop.account_path')."?mode={$purpose}#{$token}";
        $title = $purpose === 'reset' ? 'Đặt lại mật khẩu TechShop' : 'Xác minh email TechShop';
        $body = "{$title}\nMở liên kết sau trong 30 phút để tiếp tục.\n{$url}";
        if (config('mail.default') === 'log') {
            if (! app()->environment('local')) {
                throw new BusinessException('MAIL_UNAVAILABLE', 'Dịch vụ gửi thư chưa sẵn sàng.', 503);
            }
            if (! Storage::disk('local')->put("mailbox/{$purpose}-".hash('sha256', $email).'.txt', $email."\n".$body)) {
                throw new BusinessException('MAIL_UNAVAILABLE', 'Chưa thể gửi thư. Vui lòng thử lại sau.', 503);
            }

            return;
        }
        Mail::raw($body, fn ($message) => $message->to($email)->subject($title));
    }

    public function consume(string $email, string $purpose, string $token): void
    {
        $deleted = DB::table('account_links')->where('email', strtolower(trim($email)))
            ->where('purpose', $purpose)->where('digest', hash('sha256', $token))
            ->where('created_at', '>', now('UTC')->subMinutes(30))->delete();
        if (! $deleted) {
            throw new BusinessException('INVALID_LINK', 'Liên kết không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu gửi lại.', 422);
        }
    }

    public function reset(array $data): void
    {
        DB::transaction(function () use ($data) {
            $email = strtolower(trim($data['email']));
            $this->consume($email, 'reset', $data['token']);
            $user = DB::table('users')->where('email', $email)->lockForUpdate()->first();
            if (! $user || $user->status !== 'Active' || ! $user->password_hash) {
                throw new BusinessException('INVALID_LINK', 'Liên kết không còn hiệu lực.', 422);
            }
            if (Hash::check($data['password'], $user->password_hash)) {
                throw new BusinessException('PASSWORD_REUSED', 'Vui lòng chọn mật khẩu khác mật khẩu hiện tại.', 422);
            }
            DB::table('users')->where('id', $user->id)->update([
                'password_hash' => Hash::make($data['password']),
                'session_version' => DB::raw('session_version + 1'), 'updated_at' => now('UTC'),
            ]);
        });
    }
}
