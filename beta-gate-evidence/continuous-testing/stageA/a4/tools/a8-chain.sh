#!/bin/bash
# A4 L1 proof: the layered sheets and app.html (cand8) against the current styles (the cand7 snapshot taken 31 Dec,
# identical to tegh-src/styles after 0ceade3), then Q7/Q8 (base = what gate2 serves).
X=$(dirname $(readlink -f $0)); cd $X
APP=$X/cand8-app.html bash $X/a3b-run.sh snap cand8 $X/cand8
for f in /srv/gate2/styles/cand7/*.json.gz; do n=$(basename $f .json.gz); echo "== $n"; node /srv/gate/t/style-snapshot.mjs --diff $f /srv/gate2/styles/cand8/$n.json.gz 12; done > $X/diff-cand7-cand8.txt 2>&1
echo "diff written"
CAND=$X/cand8 APP=$X/cand8-app.html VARIANTS="base c8" TAG=c8 bash $X/q78.sh
echo "a8-chain-done $(TZ=Asia/Kolkata date +%H:%M)"
