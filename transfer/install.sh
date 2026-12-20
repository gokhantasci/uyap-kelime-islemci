#!/bin/bash
# First installation only. Run from the staged transfer directory.
set -eu
app=/opt/657-udf-transfer
unit=/etc/systemd/system/657-udf-transfer.service
conf=/home/kickadmin/conf/web/657.com.tr/nginx.ssl.conf_657-udf-transfer
for file in "$app" "$unit" "$conf"; do
    if test -e "$file"; then echo "Already installed: $file"; exit 1; fi
done
/usr/local/bin/node --check server.cjs
nginx -t
systemctl is-active --quiet 657-oneri
install -d -m 755 "$app"
install -m 644 server.cjs "$app/server.cjs"
install -m 644 657-udf-transfer.service "$unit"
systemctl daemon-reload
systemctl enable --now 657-udf-transfer.service
curl --retry 5 --retry-connrefused --retry-delay 1 -fsS http://127.0.0.1:4349/health
install -m 644 nginx.conf "$conf"
if ! nginx -t || ! systemctl reload nginx; then
    mv "$conf" "$app/failed.conf"
    systemctl disable --now 657-udf-transfer.service
    exit 1
fi
systemctl is-active nginx 657-udf-transfer 657-oneri
