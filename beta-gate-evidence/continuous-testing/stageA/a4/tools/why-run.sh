#!/bin/bash
# Stage A L5 why probe over the 10 setups (from a3b-run.sh), one browser job at a time on gate2.
# usage: a3b-run.sh snap <tag> [cssDir]   |   a3b-run.sh probe <tag> <cands.json>   (probe serves the marked copy probe3/)
set -u; MODE=$1; T=$2; ARG=${3:-}; O=/srv/gate2/styles/$T; mkdir -p $O; X=$(dirname $(readlink -f $0)); R=${ROUND:-r248a}; M=/srv/gate2/round-$R/crawl-par4
eval "$(grep -m1 '^L=' /srv/gate2/round-$R/round.log | tr ' ' '\n' | grep -E '^(L|INE|UK)=company_[0-9a-f]{32}$')"; PREV=${START:-}
cd /srv/gate/t && . ./gate2-env.sh && . ./test-creds.env
s(){ G=; case $3 in guided*) G=guided;; esac; mysql tegh_gate2 -e "DELETE FROM login_attempts"
  if [ $MODE = snap ]; then MODE=$G CSS_DIR=$ARG APP_HTML=${APP:-} INLINE_TRACE=${TRACE_DIR:+$TRACE_DIR/$3.json} timeout 2400 node $X/style-snapshot2.mjs $1 $M/$2-menu.json $O/$3.json.gz $4 $5 > $O/$3.log 2>&1; rc=$?
  else MODE=$G KEEP=${KEEP:?} IN=$PREV timeout 9000 node $X/why-probe.mjs $1 $M/$2-menu.json $ARG $O/$3.json $4 $5 > $O/$3.log 2>&1; rc=$?; [ -s $O/$3.json ] && PREV=$O/$3.json; fi
  echo "$3: rc=$rc $(tail -1 $O/$3.log)"; }
s $L owner-full-side-light-1440-canada ca-light-1440 light 1440
s $L owner-full-side-dark-1440-canada ca-dark-1440 dark 1440
s $L owner-full-side-light-390-canada ca-light-390 light 390
s $L owner-full-side-light-390-canada ca-dark-390 dark 390
s $L owner-full-side-light-768-canada ca-light-768 light 768
s $L owner-full-side-light-1920-canada ca-light-1920 light 1920
s $L owner-guided-side-light-1440-canada guided-light-1440 light 1440
s $L owner-guided-side-dark-390-canada guided-dark-390 dark 390
s $UK owner-full-side-light-1440-unitedkingdom uk-light-1440 light 1440
s $INE owner-full-side-light-1440-india-inedition ine-light-1440 light 1440
[ $MODE = probe ] && cp $PREV $O/final.json
echo "a3b-done $MODE $T $(TZ=Asia/Kolkata date +%H:%M)"
