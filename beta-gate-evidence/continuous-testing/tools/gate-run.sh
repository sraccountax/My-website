#!/bin/bash
# R226 G-11: re-pin the test clock at the start of every gate, so a run never crosses Toronto midnight (the pin gives about 12 hours).
# R228 G-19: both test servers share PHP-FPM and MariaDB, so the clock. GATE_NO_PIN=1 (set by round-both.sh, which pins once while both are idle) skips the re-pin.
if [ -z "$GATE_NO_PIN" ]; then [ -f /srv/gate/t/clock.env ] && PIN_ALLOW_BACK=1 bash /srv/gate/t/clock-pin.sh; else echo "clock: not re-pinned (GATE_NO_PIN)"; fi
[ -f /srv/gate/t/clock.env ] && . /srv/gate/t/clock.env
# Full gate on an exact ZIP: reset, paths, API suite + click-through suite, aggregate.
ZIP="$1"; TAG="$2"
/srv/gate/t/up.sh > /srv/gate/up.log 2>&1
bad=$(zipinfo "$ZIP" | awk 'NR>2 && $1 ~ /^-/ && $1 !~ /^-rw-r--r--/' | wc -l); echo "ZIP-PERMS: $bad file entries not 0644" | tee /srv/gate/zip-perms.txt
bash /srv/gate/t/reset.sh "$ZIP" "$TAG"
# R226: keep a slow-query log with plans for every gate (statements over 5 s), copied to the evidence at the end.
: > /var/lib/mysql/vm-slow.log; chown mysql:mysql /var/lib/mysql/vm-slow.log; mysql -e "SET GLOBAL log_output='FILE'; SET GLOBAL long_query_time=5; SET GLOBAL log_slow_verbosity='query_plan,explain'; SET GLOBAL slow_query_log=1"
bash /srv/gate/t/paths.sh > /dev/null 2>&1; tail -1 /srv/gate/ev/paths.txt
cd /srv/gate/t && bash run-all.sh > /srv/gate/ev/run-all.log 2>&1
# R227 G-13: the R144 journeys need the MFA helper like every other suite (the owner has MFA after 34-mfa); their output
# is kept, and a missing result file is a failure instead of 22 checks silently left out of the tally.
rm -f /srv/gate/ev/r144ui.json; for v in '1440 900 desk' '390 844 phone'; do NODE_EXTRA_CA_CERTS=/srv/gate/pki/ca.crt NODE_OPTIONS="--import /srv/gate/t/mfa-preload.mjs" timeout 400 node journeys144.mjs $v >> /srv/gate/ev/journeys144.log 2>&1 || echo "FAIL     R144UI-$v journeys144.mjs exited with an error (see ev/journeys144.log)" >> /srv/gate/ev/run-all.log; done
[ -s /srv/gate/ev/r144ui.json ] || echo "FAIL     R144UI     journeys144.mjs wrote no results" >> /srv/gate/ev/run-all.log
grep -E "^(FAIL|BLOCKED)" /srv/gate/ev/run-all.log | head -20
python3 aggregate.py | head -2
cp /var/lib/mysql/vm-slow.log /srv/gate/ev/slow-queries.log 2>/dev/null; echo "SLOW-QUERIES: $(grep -c Query_time /var/lib/mysql/vm-slow.log 2>/dev/null)"
# The gate tail: UI matrix, swipe-trap scan and the R118 -> package upgrade (UPG). run-all.sh and the lines above already ran
# the e2e suites and the R144 journeys, so those tail steps are marked done.
printf 'e2e\njourneys\n' > /srv/gate/ev/.tail-state; bash /srv/gate/t/gate-tail.sh "$ZIP" > /srv/gate/ev/tail-run.log 2>&1; tail -3 /srv/gate/ev/tail-run.log
echo GATE-RUN-DONE
