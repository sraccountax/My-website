#!/bin/bash
# Finish gate 6 after the container restart: suite 91 again (it was interrupted), then e2e, R144 journeys, tally.
. /srv/gate/t/clock.env; cd /srv/gate/t; export NODE_EXTRA_CA_CERTS=/srv/gate/pki/ca.crt NODE_OPTIONS="--import /srv/gate/t/mfa-preload.mjs" GATE_SETUP_KEY_FILE=/srv/gate/t/.setup-key
echo "=== resume after container restart $(date -u +%H:%M) (91-r203-ui rerun)" >> /srv/gate/ev/run-all.log
mysql tegh_gate -e "DELETE FROM invitation_attempts; DELETE FROM login_attempts"
timeout 900 node 91-r203-ui.mjs 2>&1 | grep -v "^PASS" | tail -40 >> /srv/gate/ev/run-all.log
echo "=== e2e" >> /srv/gate/ev/run-all.log; bash /srv/gate/t/e2e/run-e2e.sh >> /srv/gate/ev/run-all.log 2>&1
rm -f /srv/gate/ev/r144ui.json; for v in '1440 900 desk' '390 844 phone'; do timeout 400 node journeys144.mjs $v > /dev/null 2>&1; done
grep -E "^(FAIL|BLOCKED)" /srv/gate/ev/run-all.log | head -20
python3 aggregate.py | head -2
cp /var/lib/mysql/vm-slow.log /srv/gate/ev/slow-queries.log 2>/dev/null; echo "SLOW-QUERIES: $(grep -c Query_time /var/lib/mysql/vm-slow.log 2>/dev/null)"
echo GATE-RUN-DONE
