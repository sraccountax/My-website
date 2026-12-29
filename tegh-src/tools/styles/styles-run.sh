#!/bin/bash
# usage: styles-run.sh snap <tag> [cssDir]   |   styles-run.sh probe <tag> <probeCssDir>
set -u; MODE=$1; T=$2; CSS=${3:-}; O=/srv/gate2/styles/$T; mkdir -p $O
# Company ids and menus come from a gate2 round (default: the newest finished one; ROUND=r243a to pick one).
R=${ROUND:-$(ls -d /srv/gate2/round-r* | while read d; do grep -q "GATE2 ROUND DONE" $d/round.log 2>/dev/null && echo ${d##*/round-}; done | sort -V | tail -1)}
M=/srv/gate2/round-$R/crawl-par4; IDS=$(grep -m1 '^L=' /srv/gate2/round-$R/round.log) || { echo "no ids in round $R"; exit 2; }
eval "$(echo "$IDS" | tr ' ' '\n' | grep -E '^(L|INE|UK)=company_[0-9a-f]{32}$')"; echo "styles-run: round $R, L=$L"
cd /srv/gate/t && . ./gate2-env.sh && . ./test-creds.env
s(){ G=; case $3 in guided*) G=guided;; esac; if [ $MODE = snap ]; then MODE=$G CSS_DIR=$CSS timeout 1800 node style-snapshot.mjs $1 $M/$2-menu.json $O/$3.json.gz $4 $5 2>&1 | tail -1 | sed "s/^/$3: /";
     else MODE=$G timeout 2400 node style-probe.mjs $1 $M/$2-menu.json $CSS $O/$3.json $4 $5 2>&1 | tail -1 | sed "s/^/$3: /"; fi; }
s $L owner-full-side-light-1440-canada ca-light-1440 light 1440
s $L owner-full-side-dark-1440-canada ca-dark-1440 dark 1440
s $L owner-full-side-light-390-canada ca-light-390 light 390
s $L owner-full-side-light-768-canada ca-light-768 light 768
s $L owner-full-side-light-1920-canada ca-light-1920 light 1920
s $L owner-guided-side-light-1440-canada guided-light-1440 light 1440
s $L owner-guided-side-dark-390-canada guided-dark-390 dark 390
s $UK owner-full-side-light-1440-unitedkingdom uk-light-1440 light 1440
s $INE owner-full-side-light-1440-india-inedition ine-light-1440 light 1440
echo "styles-done $MODE $T $(TZ=Asia/Kolkata date +%H:%M)"
