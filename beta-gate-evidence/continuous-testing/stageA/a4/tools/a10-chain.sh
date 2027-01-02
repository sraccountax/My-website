#!/bin/bash
# A4 L3 proof: cand10 (all 2,154 flags in tegh-overrides, from R251 styles) against base (what gate2 serves, R251).
X=$(dirname $(readlink -f $0)); cd $X; export ROUND=r251a
while pgrep -f 'q8r251/run.sh' >/dev/null; do sleep 30; done
echo "start $(TZ=Asia/Kolkata date +%H:%M)"
CONFLICTS=$X/cand10-report.json bash $X/a3b-run.sh snap base10
APP=$X/cand10-app.html CONFLICTS=$X/cand10-report.json bash $X/a3b-run.sh snap cand10 $X/cand10
for f in /srv/gate2/styles/base10/*.json.gz; do n=$(basename $f .json.gz); echo "== $n"; node /home/user/My-website/tegh-src/tools/styles/style-snapshot.mjs --diff $f /srv/gate2/styles/cand10/$n.json.gz 12; done > $X/diff-base10-cand10.txt 2>&1
echo "diff written"
CAND=$X/cand10 APP=$X/cand10-app.html VARIANTS="base c10" TAG=c10 bash $X/q78.sh
echo "a10-chain-done $(TZ=Asia/Kolkata date +%H:%M)"
