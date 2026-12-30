#!/bin/bash
# Stage A set probe over the 9 style setups; the kept set carries from one setup to the next. usage: setprobe-run.sh <tag> <cands.json> [startKeep.json]
set -u; T=$1; C=$2; PREV=${3:-}; O=/srv/gate2/styles/$T; mkdir -p $O; X=$(dirname $(readlink -f $0))
R=$(ls -d /srv/gate2/round-r* | while read d; do grep -q "GATE2 ROUND DONE" $d/round.log 2>/dev/null && echo ${d##*/round-}; done | sort -V | tail -1)
M=/srv/gate2/round-$R/crawl-par4; eval "$(grep -m1 '^L=' /srv/gate2/round-$R/round.log | tr ' ' '\n' | grep -E '^(L|INE|UK)=company_[0-9a-f]{32}$')"; echo "setprobe: round $R"
cd /srv/gate/t && . ./gate2-env.sh && . ./test-creds.env
s(){ G=; case $3 in guided*) G=guided;; esac; mysql tegh_gate2 -e "DELETE FROM login_attempts"
  MODE=$G CANDS=$C IN=$PREV timeout 5400 node $X/style-setprobe.mjs $1 $M/$2-menu.json $X/probe2 $O/$3.json $4 $5 2>&1 | tail -2 | sed "s/^/$3: /"; [ -s $O/$3.json ] && PREV=$O/$3.json; }
s $L owner-full-side-light-1440-canada ca-light-1440 light 1440
s $L owner-full-side-dark-1440-canada ca-dark-1440 dark 1440
s $L owner-full-side-light-390-canada ca-light-390 light 390
s $L owner-full-side-light-768-canada ca-light-768 light 768
s $L owner-full-side-light-1920-canada ca-light-1920 light 1920
s $L owner-guided-side-light-1440-canada guided-light-1440 light 1440
s $L owner-guided-side-dark-390-canada guided-dark-390 dark 390
s $UK owner-full-side-light-1440-unitedkingdom uk-light-1440 light 1440
s $INE owner-full-side-light-1440-india-inedition ine-light-1440 light 1440
cp $PREV $O/final.json; echo "setprobe-done $T $(TZ=Asia/Kolkata date +%H:%M)"
