#!/bin/bash
# R229: like round-both.sh, but the first-server gate runs with gate-resume.sh, so it can be resumed after a container restart
# (bash gate-resume.sh <zip> <tag> again, without clearing /srv/gate/.gate-resume-state). Usage: round-both-resume.sh <zip> <tag> <round>
ZIP=$1; TAG=$2; ROUND=$3
pgrep -f "^(/bin/)?bash (/srv/gate/t/)?(gate-run|gate-resume|gate2-round|run-all|crawl-par)\.sh" >/dev/null && { echo "refused: a gate or gate2 round is still running"; exit 2; }
rm -f /srv/gate/.gate-resume-state
nohup bash /srv/gate/t/gate-resume.sh "$ZIP" "$TAG" > /srv/gate/gate-$TAG.log 2>&1 &
for i in $(seq 1 120); do [ -s /srv/gate/ev/identity.txt ] && grep -q "tag: $TAG" /srv/gate/ev/identity.txt && grep -qx reset /srv/gate/.gate-resume-state 2>/dev/null && break; sleep 5; done
grep -q "tag: $TAG" /srv/gate/ev/identity.txt || { echo "gate reset did not finish; gate2 round not started"; exit 1; }
nohup bash /srv/gate/t/gate2-round.sh "$ZIP" "$TAG" "$ROUND" > /dev/null 2>&1 &
echo "started gate $TAG (resumable) and gate2 round $ROUND on $(sha256sum "$ZIP" | cut -c1-8)"
