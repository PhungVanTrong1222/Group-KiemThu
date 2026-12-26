[CmdletBinding()]
param(
    [ValidateRange(1,65535)][int]$WebPort = 8000,
    [ValidateRange(1,65535)][int]$SimulatorPort = 8001,
    [ValidateRange(1,65535)][int]$SqlPort = 1433
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

function Invoke-TechShopCompose {
    & docker compose -f docker-compose.yml @args
    if ($LASTEXITCODE -ne 0) {
        throw "Docker Compose gặp lỗi ở bước '$($args[0])'. Xem thông báo phía trên rồi chạy lại setup.ps1."
    }
}

function New-TechShopSecret {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return [Convert]::ToBase64String($bytes)
}

function Get-TechShopPort([int]$Preferred, [int[]]$Reserved) {
    # Chỉ dò cổng loopback trên máy chạy Docker Desktop.
    for ($p = $Preferred; $p -lt $Preferred + 100 -and $p -le 65535; $p++) {
        if ($Reserved -contains $p) { continue }
        $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $p)
        try {
            $listener.ExclusiveAddressUse = $true
            $listener.Start()
            return $p
        } catch [Net.Sockets.SocketException] {
            continue
        } finally { $listener.Stop() }
    }
    throw "Không tìm thấy cổng trống gần $Preferred."
}

function Initialize-TechShopEnvironment {
    $envPath = Join-Path $PSScriptRoot '.env'
    $config = Invoke-TechShopCompose config --format json | ConvertFrom-Json
    $volumes = & docker volume ls --format '{{.Name}}'
    if ($LASTEXITCODE -ne 0) { throw 'Không đọc được danh sách volume.' }
    $hasData = ($volumes -contains $config.volumes.sqlserver_data.name) -or
               ($volumes -contains $config.volumes.product_images.name)

    if (Test-Path -LiteralPath $envPath -PathType Leaf) {
        $existing = [IO.File]::ReadAllText($envPath)
        if ($existing -notmatch '(?m)^APP_KEY=\s*base64:[A-Za-z0-9+/]+=*\s*$') {
            throw 'Tệp .env hiện có thiếu APP_KEY hợp lệ. Hãy kiểm tra hoặc khôi phục .env gốc. Script không ghi đè tệp này.'
        }
        Write-Host 'Giữ nguyên .env và các cổng đã cấu hình.'
        return
    }
    if ($hasData) {
        throw 'Đã có volume TechShop nhưng thiếu .env. Hãy khôi phục .env gốc để giữ khóa ứng dụng và mật khẩu SQL Server.'
    }
    $web = Get-TechShopPort $WebPort @()
    $sim = Get-TechShopPort $SimulatorPort @($web)
    $sql = Get-TechShopPort $SqlPort @($web,$sim)
    $template = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '.env.example'))
    $settings = [ordered]@{
        APP_KEY = 'base64:' + (New-TechShopSecret)
        MSSQL_SA_PASSWORD = 'Ts9!' + (New-TechShopSecret).TrimEnd('=')
        APP_URL = "http://127.0.0.1:$web"
        SANCTUM_STATEFUL_DOMAINS = "127.0.0.1:$web,localhost:$web"
        SIMULATOR_PORT = $sim
        APP_PORT = $web
        MSSQL_PORT = $sql
    }
    foreach ($key in $settings.Keys) {
        $pattern = "(?m)^$key=[^\r\n]*"
        $line = "$key=$($settings[$key])"
        if ($template -match $pattern) { $template = $template -replace $pattern, $line }
        else { $template += [Environment]::NewLine + $line }
    }
    # CreateNew không thể ghi đè khóa nếu một tiến trình khác vừa tạo .env.
    $stream = [IO.File]::Open($envPath, 'CreateNew', 'Write', 'None')
    try {
        $bytes = [Text.UTF8Encoding]::new($false).GetBytes($template)
        $stream.Write($bytes, 0, $bytes.Length)
    } finally { $stream.Dispose() }
    Write-Host "Đã tạo .env riêng. Web $web, mô phỏng $sim, SQL Server $sql."
}

Push-Location -LiteralPath $PSScriptRoot
try {
    Write-Host '[1/5] Kiểm tra Docker và cấu hình cục bộ'
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Hãy cài và mở Docker Desktop.' }
    $engine = & docker info --format '{{.OSType}}'
    if ($LASTEXITCODE -ne 0 -or $engine -ne 'linux') {
        throw 'Hãy mở Docker Desktop ở chế độ Linux containers, đợi sẵn sàng và chạy lại.'
    }
    Invoke-TechShopCompose version --short
    Initialize-TechShopEnvironment
    $config = Invoke-TechShopCompose config --format json | ConvertFrom-Json
    $webUrl = "http://127.0.0.1:$($config.services.frontend.ports[0].published)"
    $simUrl = "http://127.0.0.1:$($config.services.simulator.ports[0].published)"
    if ($config.services.app.environment.DB_DATABASE -cne 'TechShopDB') {
        throw 'Script chỉ khởi tạo TechShopDB. Kiểm tra DB_DATABASE.'
    }

    Write-Host '[2/5] Dựng ứng dụng và cài thư viện từ composer.lock'
    Invoke-TechShopCompose build app simulator frontend
    Invoke-TechShopCompose run --rm --no-deps -T app composer install --no-interaction --prefer-dist --optimize-autoloader

    Write-Host '[3/5] Chờ SQL Server, PHP và dịch vụ mô phỏng'
    Invoke-TechShopCompose up -d --wait --wait-timeout 300 sqlserver simulator app

    Write-Host '[4/5] Kiểm tra database và khởi tạo dữ liệu lần đầu'
    Invoke-TechShopCompose exec -T --user www-data app php docker/setup-database.php

    Write-Host '[5/5] Khởi động web và kiểm tra kết nối'
    Invoke-TechShopCompose up -d --wait --wait-timeout 180
    Invoke-TechShopCompose exec -T --user www-data app php artisan provider:status
    $result = Invoke-RestMethod -Uri "$webUrl/api/v1/products?page_size=1" -TimeoutSec 30
    $sim = Invoke-RestMethod -Uri "$simUrl/health" -TimeoutSec 15
    if (-not $result.success -or -not $sim.ok) { throw 'API hoặc dịch vụ mô phỏng chưa sẵn sàng.' }
    Write-Host "TechShop đã sẵn sàng. Sản phẩm đang hiển thị: $($result.meta.total)" -ForegroundColor Green
    Write-Host "Cửa hàng     $webUrl"
    Write-Host "Quản trị     $webUrl/admin"
    Write-Host "Mô phỏng     $simUrl"
} finally {
    Pop-Location
}
