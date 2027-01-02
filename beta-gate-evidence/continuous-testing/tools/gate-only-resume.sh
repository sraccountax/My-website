#!/bin/bash
# G-32: rerun only the first-server gate (fresh), with the same preflight as round-both-resume.sh. Usage: gate-only-resume.sh <zip> <tag>
ZIP=$1; TAG=$2
pgrep -f "^(/bin/)?bash (/srv/gate/t/)?(gate-run|gate-resume|gate-tail|gate2-round|run-all|crawl-par|e2e/run-e2e)\.sh" >/dev/null && { echo "refused: a gate or gate2 round is still running"; exit 2; }
pgrep -f "q7-shots|q8-axe|q9-speed|q11-fuzz|v67-browser" >/dev/null && { echo "refused: a gate2 browser check is running; the gate reset restarts the shared PHP-FPM (G-37)"; exit 2; }
grep -q gate.test /etc/hosts || echo "127.0.0.1 gate.test" >> /etc/hosts
getent hosts gate.test >/dev/null || { echo "refused: gate.test does not resolve"; exit 3; }
pgrep -f "smtptls.py /srv/gate/mail" >/dev/null || { echo "refused: smtptls.py is not running"; exit 3; }
[ "$(curl -s --noproxy '*' -k -o /dev/null -w '%{http_code}' https://gate.test/app.html)" = 200 ] || { echo "refused: first server does not answer 200"; exit 3; }
rm -f /srv/gate/.gate-resume-state /srv/gate/ev/.tail-state
nohup bash /srv/gate/t/gate-resume.sh "$ZIP" "$TAG" > /srv/gate/gate-$TAG.log 2>&1 &
echo "started gate $TAG (resumable) on $(sha256sum "$ZIP" | cut -c1-8)"
