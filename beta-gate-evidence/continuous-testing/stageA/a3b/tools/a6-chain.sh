#!/bin/bash
# A3b proof: remove the unkept candidate flags (cand4u minus setp6 keep) into cand6/, snapshot it, diff against base3r247, then Q7/Q8.
X=$(dirname $(readlink -f $0)); cd $X
node unmark3.js /home/user/My-website/tegh-src/styles $X/cand6 $X/cand4u.json /srv/gate2/styles/setp6/final.json
bash $X/a3b-run.sh snap cand6 $X/cand6
for f in /srv/gate2/styles/base3r247/*.json.gz; do n=$(basename $f .json.gz); echo "== $n"; node /srv/gate/t/style-snapshot.mjs --diff $f /srv/gate2/styles/cand6/$n.json.gz 12; done > $X/diff-base3-cand6.txt 2>&1
echo "diff written"
CAND=$X/cand6 VARIANTS="base c6" TAG=c6 bash $X/q78.sh
echo "a6-chain-done $(TZ=Asia/Kolkata date +%H:%M)"
