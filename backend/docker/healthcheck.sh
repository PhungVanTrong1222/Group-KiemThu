#!/bin/sh
set -eu

# Probe Laravel through the pool before Nginx starts.
response=$(env -i SCRIPT_FILENAME=/var/www/html/public/index.php \
    SCRIPT_NAME=/index.php REQUEST_URI=/up REQUEST_METHOD=GET \
    SERVER_PROTOCOL=HTTP/1.1 HTTP_HOST=localhost HTTP_ACCEPT=application/json \
    /usr/bin/cgi-fcgi -bind -connect 127.0.0.1:9000)
printf '%s\n' "$response" | grep -Fxq '{"status":"up"}'
