#!/bin/bash
# Reset gate2 to a given exact ZIP with a fresh database, storage and mailbox. Does not touch the first server.
set -e; ZIP="$1"; TAG="$2"; D=/srv/gate2
rm -rf $D/www && mkdir -p $D/www && cd $D/www && unzip -q "$ZIP"
chown -R root:root $D/www; find $D/www -type d -exec chmod 755 {} +; find $D/www -type f -exec chmod 644 {} +
sed -e "s#'base_url' => 'https://gate.test'#'base_url' => 'https://gate.test:8445'#" -e "s#dbname=tegh_gate;#dbname=tegh_gate2;#" \
    -e "s#'session_cookie' => 'tegh_session'#'session_cookie' => 'tegh_g2_session'#" -e "s#'smtp_port' => 2587#'smtp_port' => 2588#" \
    /srv/gate/sr-accountax-private/config.php > $D/sr-accountax-private/config.php
grep -q "gate.test:8445" $D/sr-accountax-private/config.php && grep -q "dbname=tegh_gate2;" $D/sr-accountax-private/config.php && grep -q "'smtp_port' => 2588" $D/sr-accountax-private/config.php || { echo "gate2 config not rewritten"; exit 1; }
rm -rf $D/sr-accountax-private/storage/*; rm -f $D/sr-accountax-private/deletion-register.ndjson; : > $D/sr-accountax-private/system-incidents.ndjson
chown -R www-data:www-data $D/sr-accountax-private; chmod 750 $D/sr-accountax-private
mysql -e "DROP DATABASE IF EXISTS tegh_gate2; CREATE DATABASE tegh_gate2 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; GRANT ALL PRIVILEGES ON tegh_gate2.* TO 'tegh_gate'@'localhost'; FLUSH PRIVILEGES;"
rm -f $D/mail/*; : > $D/apache-error.log; : > $D/apache-access.log
{ echo "zip: $ZIP"; sha256sum "$ZIP"; echo "tag: $TAG"; cd $D/www && sha256sum -c --quiet FILE-MANIFEST.sha256 && echo "FILE-MANIFEST: all $(wc -l < FILE-MANIFEST.sha256) entries OK"; } > $D/identity.txt
cat $D/identity.txt
