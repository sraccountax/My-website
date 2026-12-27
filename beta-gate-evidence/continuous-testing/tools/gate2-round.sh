#!/bin/bash
# gate2 round: the crawl on the exact ZIP while the full gate runs on the first server (speed-up 3).
# Usage: gate2-round.sh <zip> <tag> <round>. Writes /srv/gate2/round-<tag>/.
ZIP=$1; TAG=$2; ROUND=$3; O=/srv/gate2/round-$TAG; mkdir -p $O; exec > $O/round.log 2>&1
cd /srv/gate/t; bash gate2-reset.sh "$ZIP" "$TAG" || exit 1; cp /srv/gate2/identity.txt $O/
. ./gate2-env.sh
for t in 01-install 02-setup 02b-invite; do echo "=== $t"; timeout 900 node $t.mjs 2>&1 | grep -v "^PASS" | tail -8; done
(cd limits && timeout 1800 node seed.mjs L1 > $O/seed-L1.log 2>&1; echo "seed L1 rc=$?")
timeout 900 node p0-setup.mjs > $O/p0-setup.log 2>&1; echo "p0-setup rc=$?"
echo "server errors after seeding: $(grep -c 'Tegh API error' /srv/gate2/apache-error.log)"; grep -o 'Tegh API error.*' /srv/gate2/apache-error.log | sed 's/incident=[^ ]* request=[^ ]* //' | sort | uniq -c
export L=$(python3 -c "import json;print(json.load(open('/srv/gate2/expected-L1.json'))['id'])")
eval "$(grep -o 'IN=[^;]*; INE=[^;]*; UK=[^;]*' $O/p0-setup.log | tr -d ' ' | tr ';' '\n' | sed 's/^/export /')"
echo "L=$L IN=$IN INE=$INE UK=$UK"
E0=$(wc -l < /srv/gate2/apache-error.log)
# Speed-up 1 proved in r228c: the sequential crawl runs only when CRAWL_SEQ=1.
[ "${CRAWL_SEQ:-0}" = 1 ] && { bash crawl-par.sh $O/crawl-seq $ROUND 1; echo "sequential crawl done $(date -u +%H:%M)"; }
bash crawl-par.sh $O/crawl-par4 $ROUND 4; echo "parallel-4 crawl done $(date -u +%H:%M)"
echo "server errors during crawls: $(tail -n +$((E0+1)) /srv/gate2/apache-error.log | grep -c 'Tegh API error')"
CYCLES=10 timeout 900 node v58-repro.mjs > $O/v58-repro.log 2>&1; echo "v58 rc=$?"; tail -1 $O/v58-repro.log
echo "GATE2 ROUND DONE"
