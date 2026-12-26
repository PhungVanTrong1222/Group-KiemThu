#!/bin/sh
set -eu
cd /var/www/html
mkdir -p bootstrap/cache storage/framework/cache/data storage/framework/sessions storage/framework/views storage/logs
if [ ! -f vendor/autoload.php ]; then
    echo "Thiếu thư viện. Chạy docker compose run --rm --no-deps app composer install" >&2
    exit 1
fi
cp -R /source/app /source/config /source/database /source/lang /source/public /source/resources /source/routes /source/tests .
cp /source/artisan /source/composer.* /source/phpunit.xml .
cp /source/bootstrap/*.php bootstrap/
exec "$@"
