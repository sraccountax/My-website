#!/bin/bash
# Second test server (gate2): https://gate.test:8445, database tegh_gate2, its own storage and mail sink
# (port 2588, /srv/gate2/mail). Synthetic data only. It lets a crawl run on the exact ZIP while the full gate runs
# on the first server, without sharing a database, storage, mailbox or sign-in codes. One-time set-up.
set -e; D=/srv/gate2
mkdir -p $D/www $D/sr-accountax-private/storage $D/mail $D/inventory
grep -q "Listen 8445" /etc/apache2/ports.conf || echo "Listen 8445" >> /etc/apache2/ports.conf
# Built from the upgrade-test site (gate-host-setup.sh); the demo site it was first copied from may not exist.
sed -e 's#8443#8445#' -e 's#/srv/upg/www#/srv/gate2/www#g' -e 's#/srv/gate/apache-error.log#/srv/gate2/apache-error.log#' -e 's#/srv/gate/apache-access.log#/srv/gate2/apache-access.log#' \
  /etc/apache2/sites-available/tegh-upg.conf > /etc/apache2/sites-available/tegh-gate2.conf
a2ensite -q tegh-gate2 >/dev/null 2>&1; service apache2 reload >/dev/null
bash /srv/gate/t/gate2-mail.sh
echo "gate2 host ready"
