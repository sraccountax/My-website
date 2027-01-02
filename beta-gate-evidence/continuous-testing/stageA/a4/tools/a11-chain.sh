#!/bin/bash
# A4 L3 proof, round 2: cand10 sheets + the bug-fix scripts (JS_DIR) against base10 (served R251). transition-* is compared
# separately: the snapshot's own unlayered freeze rule (transition:none!important) loses to layered flags in base only.
X=$(dirname $(readlink -f $0)); cd $X; export ROUND=r251a JS_DIR=/tmp/claude-0/s/635341507556/scratchpad/v92/js
echo "start $(TZ=Asia/Kolkata date +%H:%M)"
APP=$X/cand10-app.html bash $X/a3b-run.sh snap cand10j $X/cand10
for f in /srv/gate2/styles/base10/*.json.gz; do n=$(basename $f .json.gz); echo "== $n"; node /home/user/My-website/tegh-src/tools/styles/style-snapshot.mjs --diff $f /srv/gate2/styles/cand10j/$n.json.gz 12; done > $X/diff-base10-cand10j.txt 2>&1
echo "diff written"
CAND=$X/cand10 APP=$X/cand10-app.html VARIANTS="c10j" TAG=c10j bash $X/q78.sh
echo "a11-chain-done $(TZ=Asia/Kolkata date +%H:%M)"
