[CmdletBinding()]
param(
    [ValidateSet('Backup','Verify','RestoreCopy')][string]$Action = 'Backup',
    [ValidatePattern('^[0-9]{8}-[0-9]{6}-[a-f0-9]{8}$')][string]$Snapshot,
    [ValidatePattern('^TechShopRestore_[A-Za-z0-9_]{1,32}$')][string]$Target
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
function Invoke-TechShopDocker {
    & docker @args
    if ($LASTEXITCODE -ne 0) { throw 'Docker command failed.' }
}
function Invoke-TechShopSql([string]$Query) {
    $Query | docker compose exec -T sqlserver bash -c '/opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -P "$MSSQL_SA_PASSWORD" -C -d master -b -r1 -h -1 -W'
    if ($LASTEXITCODE -ne 0) { throw 'SQL Server command failed.' }
}
Push-Location (Join-Path $PSScriptRoot '..')
$nonce = [guid]::NewGuid().ToString('N')
$bak = "/tmp/techshop-$nonce.bak"
$tar = "/tmp/techshop-$nonce.tar.gz"
$copiedSql = $false
$copiedImages = $false
try {
    if ($Action -eq 'Backup') {
        $Snapshot = (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + $nonce.Substring(0,8)
    } elseif (!$Snapshot) { throw 'Specify -Snapshot.' }
    $directory = Join-Path 'backups' $Snapshot
    $database = Join-Path $directory 'TechShopDB.bak'
    $images = Join-Path $directory 'images.tar.gz'
    $manifest = Join-Path $directory 'checksums.json'
    if ($Action -eq 'Backup') {
        $current = Invoke-TechShopDocker compose exec -T app printenv DB_DATABASE
        if ($current.Trim() -cne 'TechShopDB') { throw 'Expected TechShopDB.' }
        New-Item -ItemType Directory -Path $directory | Out-Null
        # Only immutable image paths are referenced by the catalog. Run when uploads are idle.
        Invoke-TechShopSql "BACKUP DATABASE [TechShopDB] TO DISK = N'$bak' WITH COPY_ONLY, CHECKSUM;"
        $copiedSql = $true
        Invoke-TechShopDocker compose exec -T app tar -czf $tar -C /srv/images public
        $copiedImages = $true
        Invoke-TechShopDocker compose cp "sqlserver:$bak" $database
        Invoke-TechShopDocker compose cp "app:$tar" $images
        $hashes = @{
            database=(Get-FileHash -LiteralPath $database -Algorithm SHA256).Hash
            images=(Get-FileHash -LiteralPath $images -Algorithm SHA256).Hash
        }
        $hashes | ConvertTo-Json | Set-Content -LiteralPath $manifest -Encoding ASCII
    } else {
        $hashes = Get-Content -Raw -LiteralPath $manifest | ConvertFrom-Json
        if ((Get-FileHash -LiteralPath $database -Algorithm SHA256).Hash -ne $hashes.database -or
            (Get-FileHash -LiteralPath $images -Algorithm SHA256).Hash -ne $hashes.images) {
            throw 'Snapshot checksum mismatch.'
        }
        Invoke-TechShopDocker compose cp $database "sqlserver:$bak"
        $copiedSql = $true
        Invoke-TechShopDocker compose cp $images "app:$tar"
        $copiedImages = $true
    }
    Invoke-TechShopSql "RESTORE VERIFYONLY FROM DISK=N'$bak' WITH CHECKSUM;"
    $paths = @(Invoke-TechShopDocker compose exec -T app tar -tzf $tar)
    if ($paths.Count -eq 0 -or ($paths | Where-Object { $_ -notmatch '^public/' -or $_ -match '(^|/)\.\.(/|$)' })) {
        throw 'Invalid image archive.'
    }
    Write-Output "Verified snapshot $Snapshot in $directory"
    if ($Action -eq 'RestoreCopy') {
        if (!$Target) { throw 'Specify a new -Target TechShopRestore_name.' }
        $volume = 'techshop_restore_images_' + $nonce
        Invoke-TechShopSql "IF DB_ID(N'$Target') IS NOT NULL THROW 51001, 'Target already exists', 1;
RESTORE DATABASE [$Target] FROM DISK=N'$bak' WITH CHECKSUM,
MOVE N'TechShopDB' TO N'/var/opt/mssql/data/$Target.mdf',
MOVE N'TechShopDB_log' TO N'/var/opt/mssql/data/$Target.ldf';"
        $source = (Resolve-Path -LiteralPath $images).Path
        Invoke-TechShopDocker run --rm --network none --mount "type=bind,source=$source,target=/images.tar.gz,readonly" --mount "type=volume,source=$volume,target=/restore" techshop-app:local tar -xzf /images.tar.gz --no-same-owner -C /restore
        Write-Output "Restored copy: $Target, images: $volume. The live application is unchanged."
    }
} finally {
    if ($copiedSql) { docker compose exec -T -u root sqlserver unlink $bak | Out-Null }
    if ($copiedImages) { docker compose exec -T app unlink $tar | Out-Null }
    Pop-Location
}
