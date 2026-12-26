<?php

namespace App\Providers;

use App\Shared\Integrations\CommerceProvider;
use App\Shared\Integrations\SimulatorGateway;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->bind(CommerceProvider::class, SimulatorGateway::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        //
    }
}
