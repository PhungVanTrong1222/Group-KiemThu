<?php

namespace App\Modules\Order\Services;

use App\Modules\Order\Repositories\OrderRepository;
use App\Shared\Exceptions\BusinessException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

final class ProviderEventService
{
    public function __construct(private OrderRepository $orders, private OrderWorkflow $workflow) {}

    public function receive(array $data, string $rawBody): array
    {
        if ($data['event'] !== 'cod' && count($data['lines']) !== 1) {
            throw new BusinessException('INVALID_EVENT', 'Chỉ đối soát COD được gửi theo đợt.', 422);
        }
        $key = hash('sha256', 'provider:'.$data['id']);
        $digest = hash('sha256', $rawBody);

        // Cùng thứ tự khóa với các tác vụ trên đơn. Một đợt COD thành công hoặc hủy toàn bộ.
        return DB::transaction(function () use ($data, $key, $digest) {
            $lines = collect($data['lines'])->sortBy('number');
            $this->orders->findOrderByNumberForUpdate($lines->first()['number']);
            $previous = DB::table('request_receipts')->where('request_key', $key)->first();
            if ($previous) {
                if (! hash_equals($previous->digest, $digest)) {
                    throw new BusinessException('EVENT_CONFLICT', 'Mã sự kiện đã dùng cho nội dung khác.', 409);
                }

                return json_decode(Crypt::decryptString($previous->response), true, flags: JSON_THROW_ON_ERROR);
            }
            $result = [];
            foreach ($lines as $line) {
                $number = $line['number'];
                $line['reference'] = $data['id'].'-'.$number;
                $line['transferred_at'] = $data['transferred_at'] ?? null;
                $result[] = $this->workflow->apply($number, $data['event'], $line);
            }
            DB::table('request_receipts')->insert([
                'request_key' => $key, 'digest' => $digest, 'status' => 200, 'created_at' => now('UTC'),
                'response' => Crypt::encryptString(json_encode($result, JSON_THROW_ON_ERROR)),
            ]);

            return $result;
        }, 3);
    }
}
