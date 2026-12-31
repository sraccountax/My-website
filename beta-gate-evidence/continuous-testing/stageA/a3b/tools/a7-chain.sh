#!/bin/bash
# A3b follow-up proof: remove the 6 unkept flags found by cov2 (cand7v minus setp7 keep) into cand7/, snapshot the current
# styles (base4, fresh after the container restart) and cand7, diff them, then Q7/Q8 (base = styles gate2 serves).
X=$(dirname $(readlink -f $0)); cd $X
node unmark3.js /home/user/My-website/tegh-src/styles $X/cand7 $X/cand7v.json /srv/gate2/styles/setp7/final.json
bash $X/a3b-run.sh snap base4 /home/user/My-website/tegh-src/styles
bash $X/a3b-run.sh snap cand7 $X/cand7
for f in /srv/gate2/styles/base4/*.json.gz; do n=$(basename $f .json.gz); echo "== $n"; node /srv/gate/t/style-snapshot.mjs --diff $f /srv/gate2/styles/cand7/$n.json.gz 12; done > $X/diff-base4-cand7.txt 2>&1
echo "diff written"
CAND=$X/cand7 VARIANTS="base c7" TAG=c7 bash $X/q78.sh
echo "a7-chain-done $(TZ=Asia/Kolkata date +%H:%M)"
