#!/bin/bash
# Review every page in all modes; one JSON + screenshots + contact sheet per page.
cd /srv/gate/t; . ./clock.env; export NODE_EXTRA_CA_CERTS=/srv/gate/pki/ca.crt NODE_OPTIONS="--import /srv/gate/t/mfa-preload.mjs"
OUT=${OUT:-/srv/gate/r207shots}; export OUT
run(){ PAGE="$1" OPEN="$2" THEN="$3" timeout 900 node r207/shoot.mjs > $OUT/$1.txt 2>&1; python3 r207/sheet.py $OUT $1 0.45 >> $OUT/$1.txt 2>&1; echo "## $1"; cat $OUT/$1.txt; }
while IFS='|' read -r name open then; do [ -z "$name" ] && continue; case "$name" in \#*) continue;; esac
  if [ -n "$ONLY" ] && ! echo ",$ONLY," | grep -q ",$name,"; then continue; fi
  run "$name" "$open" "$then"; done < r207/pages.txt
echo PAGES-DONE
