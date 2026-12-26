#!/bin/sh
set -eu

# Publish a verified copy once. A later restart must never restore deleted images.
if [ ! -d /srv/images/public ]; then
    mkdir -p /srv/images/.initial
    cp -a storage/app/public/. /srv/images/.initial/
    diff -qr storage/app/public /srv/images/.initial
    mv -T /srv/images/.initial /srv/images/public
fi

# Allow the unprivileged pool to manage uploads in the existing Docker volume.
find /srv/images/public -type d ! -user www-data -exec chown www-data {} +

# Previous CLI containers created runtime files as root. Preserve their contents
# and restrict the ownership change to Laravel's writable directories.
for path in storage/logs storage/framework/cache storage/framework/sessions storage/framework/views storage/app/private; do
    mkdir -p "$path"
    find "$path" -user root ! -name .gitignore \( -type d -o -type f \) -exec chown www-data {} +
done

# Rebuild in tmpfs. Only the master and the PHP workers need to read this cache.
if [ "${APP_CONFIG_CACHE:-}" = /run/techshop/config.php ]; then
    (umask 077 && php artisan config:cache)
    chgrp www-data /run/techshop "$APP_CONFIG_CACHE"
    chmod 0750 /run/techshop
    chmod 0640 "$APP_CONFIG_CACHE"
fi

exec php-fpm -F
