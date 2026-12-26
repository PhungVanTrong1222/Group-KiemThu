<?php

namespace App\Shared\Integrations;

interface CommerceProvider
{
    public function issueQr(string $number, int $amount): string;

    public function createWaybill(string $number, array $package, int $cod): string;

    public function cancelWaybill(string $number, string $tracking): void;

    public function refund(string $number, int $amount): string;
}
