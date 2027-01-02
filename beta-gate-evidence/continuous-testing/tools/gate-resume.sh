#!/bin/bash
# Whole gate on an exact ZIP, resumable across container restarts: reset once, each API/click-through suite once
# (run-all.sh with RA_STATE), then the resumable tail (e2e, journeys, matrix, trap scan, upgrade).
ZIP="$1"; TAG="$2"; ST=/srv/gate/.gate-resume-state; touch $ST
for s in mariadb php8.3-fpm apache2; do service $s status >/dev/null 2>&1 || service $s start >/dev/null 2>&1; done
cd /srv/gate/t
if ! grep -qx reset $ST; then
  # Pin the clock afresh for each new run: the shift is computed from the current time (2026-10-01 12:00 Toronto).
  # G-43: the database is reset right after, so the pin may move back past the previous run's audit entries (as gate-run.sh does)
  PIN_ALLOW_BACK=1 bash /srv/gate/t/clock-pin.sh > /srv/gate/clock-pin.txt 2>&1
  rm -f /srv/gate/ev/tail-run.log /srv/gate/ev/.tail-state  # G-32: a new gate starts its tail steps afresh
  bad=$(zipinfo "$ZIP" | awk 'NR>2 && $1 ~ /^-/ && $1 !~ /^-rw-r--r--/' | wc -l); echo "ZIP-PERMS: $bad file entries not 0644" > /srv/gate/zip-perms.txt
  bash /srv/gate/t/reset.sh "$ZIP" "$TAG" && cp /srv/gate/zip-perms.txt /srv/gate/ev/ && bash /srv/gate/t/paths.sh > /dev/null 2>&1; echo reset >> $ST
fi
echo "=== resume $(date +%H:%M)" >> /srv/gate/ev/run-all.log
RA_STATE=$ST bash run-all.sh >> /srv/gate/ev/run-all.log 2>&1
bash /srv/gate/t/gate-tail.sh "$ZIP" > /srv/gate/ev/tail-run.log 2>&1
grep -q TAIL-DONE /srv/gate/ev/tail-run.log && echo GATE-RESUME-DONE >> /srv/gate/ev/tail-run.log
