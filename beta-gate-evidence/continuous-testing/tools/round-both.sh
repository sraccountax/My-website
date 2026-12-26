#!/bin/bash
# R228 G-19: run the full gate (first server) and the gate2 round (crawl) together on one ZIP without one breaking the other's clock.
# Pins the shared clock once while both servers are idle, then starts the gate with GATE_NO_PIN=1, and gate2-round once the gate's reset is done.
# Usage: round-both.sh <zip> <tag> <round>
ZIP=$1; TAG=$2; ROUND=$3
pgrep -f "gate-run.sh|gate2-round.sh|run-all.sh|crawl-par.sh" >/dev/null && { echo "refused: a gate or gate2 round is still running"; exit 2; }
PIN_ALLOW_BACK=1 bash /srv/gate/t/clock-pin.sh || exit 1
GATE_NO_PIN=1 nohup bash /srv/gate/t/gate-run.sh "$ZIP" "$TAG" > /srv/gate/gate-$TAG.log 2>&1 &
for i in $(seq 1 120); do [ -s /srv/gate/ev/identity.txt ] && grep -q "tag: $TAG" /srv/gate/ev/identity.txt && break; sleep 5; done
grep -q "tag: $TAG" /srv/gate/ev/identity.txt || { echo "gate reset did not finish; gate2 round not started"; exit 1; }
nohup bash /srv/gate/t/gate2-round.sh "$ZIP" "$TAG" "$ROUND" > /dev/null 2>&1 &
echo "started gate $TAG and gate2 round $TAG on $(sha256sum "$ZIP" | cut -c1-8)"
