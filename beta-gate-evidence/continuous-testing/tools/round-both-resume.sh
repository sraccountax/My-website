#!/bin/bash
# R229: like round-both.sh, but the first-server gate runs with gate-resume.sh, so it can be resumed after a container restart
# (bash gate-resume.sh <zip> <tag> again, without clearing /srv/gate/.gate-resume-state). Usage: round-both-resume.sh <zip> <tag> <round>
ZIP=$1; TAG=$2; ROUND=$3
pgrep -f "q7-shots|q8-axe|q9-speed|q11-fuzz|v67-browser" >/dev/null && { echo "refused: a gate2 browser check is running; the gate reset restarts the shared PHP-FPM (G-37)"; exit 2; }
pgrep -f "^(/bin/)?bash (/srv/gate/t/)?(gate-run|gate-resume|gate-tail|gate2-round|run-all|crawl-par|e2e/run-e2e)\.sh" >/dev/null && { echo "refused: a gate or gate2 round is still running"; exit 2; }
# G-31: a restored container can come back without the gate.test hosts entry or the mail helpers; check before starting.
grep -q gate.test /etc/hosts || echo "127.0.0.1 gate.test" >> /etc/hosts
getent hosts gate.test >/dev/null || { echo "refused: gate.test does not resolve"; exit 3; }
pgrep -f "smtptls.py /srv/gate/mail" >/dev/null && pgrep -f smtptls2.py >/dev/null || { echo "refused: a mail helper (smtptls.py or gate2-mail.sh) is not running"; exit 3; }
for u in https://gate.test/app.html https://gate.test:8445/app.html; do [ "$(curl -s --noproxy '*' -k -o /dev/null -w '%{http_code}' $u)" = 200 ] || { echo "refused: $u does not answer 200"; exit 3; }; done
rm -f /srv/gate/.gate-resume-state
nohup bash /srv/gate/t/gate-resume.sh "$ZIP" "$TAG" > /srv/gate/gate-$TAG.log 2>&1 &
for i in $(seq 1 120); do [ -s /srv/gate/ev/identity.txt ] && grep -q "tag: $TAG" /srv/gate/ev/identity.txt && grep -qx reset /srv/gate/.gate-resume-state 2>/dev/null && break; sleep 5; done
grep -q "tag: $TAG" /srv/gate/ev/identity.txt || { echo "gate reset did not finish; gate2 round not started"; exit 1; }
nohup bash /srv/gate/t/gate2-round.sh "$ZIP" "$TAG" "$ROUND" > /dev/null 2>&1 &
echo "started gate $TAG (resumable) and gate2 round $ROUND on $(sha256sum "$ZIP" | cut -c1-8)"
