#!/bin/bash
# R226 G-11: re-pin the test clock at the start of every gate, so a run never crosses Toronto midnight (the pin gives about 12 hours).
[ -f /srv/gate/t/clock.env ] && bash /srv/gate/t/clock-pin.sh
[ -f /srv/gate/t/clock.env ] && . /srv/gate/t/clock.env
# Full gate on an exact ZIP: reset, paths, API suite + click-through suite, aggregate.
ZIP="$1"; TAG="$2"
/srv/gate/t/up.sh > /srv/gate/up.log 2>&1
bad=$(zipinfo "$ZIP" | awk 'NR>2 && $1 ~ /^-/ && $1 !~ /^-rw-r--r--/' | wc -l); echo "ZIP-PERMS: $bad file entries not 0644" | tee /srv/gate/zip-perms.txt
bash /srv/gate/t/reset.sh "$ZIP" "$TAG"
bash /srv/gate/t/paths.sh > /dev/null 2>&1; tail -1 /srv/gate/ev/paths.txt
cd /srv/gate/t && bash run-all.sh > /srv/gate/ev/run-all.log 2>&1
rm -f /srv/gate/ev/r144ui.json; for v in '1440 900 desk' '390 844 phone'; do NODE_EXTRA_CA_CERTS=/srv/gate/pki/ca.crt timeout 400 node journeys144.mjs $v > /dev/null 2>&1; done
grep -E "^(FAIL|BLOCKED)" /srv/gate/ev/run-all.log | head -20
python3 aggregate.py | head -2
echo GATE-RUN-DONE
