<?php

namespace App\Modules\Shipping\Services;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use App\Shared\Integrations\CommerceProvider;

final class ShipmentService
{
    public function __construct(private CommerceProvider $provider) {}

    public function findForOrder(int $orderId): ?object
    {
        return DB::table('shipments')->where('order_id', $orderId)->first();
    }

    // Khi thay đổi đơn, luôn khóa vận đơn sau đơn hàng và thanh toán.
    public function lockForOrder(int $orderId): ?object
    {
        return DB::table('shipments')->where('order_id', $orderId)->lockForUpdate()->first();
    }

    public function matchesPackage(object $shipment, array $package): bool
    {
        foreach (['weight_g', 'length_cm', 'width_cm', 'height_cm'] as $field) {
            if ((int) $shipment->$field !== (int) $package[$field]) {
                return false;
            }
        }

        return true;
    }

    public function createWaybill(int $orderId, string $number, array $package, int $codAmount, Carbon $now): string
    {
        $tracking = $this->provider->createWaybill($number, $package, $codAmount);
        DB::table('shipments')->insert([
            'order_id' => $orderId,
            'tracking' => $tracking,
            'status' => 'Created',
            'cod_amount' => $codAmount,
            'weight_g' => $package['weight_g'],
            'width_cm' => $package['width_cm'],
            'height_cm' => $package['height_cm'],
            'length_cm' => $package['length_cm'],
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        return $tracking;
    }

    public function updateStatus(int $orderId, string $status, Carbon $now): void
    {
        DB::table('shipments')->where('order_id', $orderId)
            ->update(['status' => $status, 'updated_at' => $now]);
    }

    public function cancelBeforePickup(object $shipment, string $number, Carbon $now): bool
    {
        if ($shipment->status !== 'Created') {
            return false;
        }
        $this->provider->cancelWaybill($number, $shipment->tracking);

        return DB::table('shipments')->where('id', $shipment->id)->where('status', 'Created')
            ->update(['status' => 'Cancelled', 'updated_at' => $now]) === 1;
    }
}
