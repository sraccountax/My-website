#!/bin/bash
# Stage A L5: for each of the 10 setups, snapshot the installed sheets (base) and then the candidate (CSS_DIR), back to back,
# so content that changes with time cannot show up as a style difference. One browser job at a time on gate2.
# usage: pair.sh <tag> <candCssDir>
set -u; T=$1; C=$2; O=/srv/gate2/styles/l5-$T; mkdir -p $O; S=/tmp/claude-0/s/635341507556/scratchpad/cssx; R=${ROUND:-r252a}; M=/srv/gate2/round-$R/crawl-par4
eval "$(grep -m1 '^L=' /srv/gate2/round-$R/round.log | tr ' ' '\n' | grep -E '^(L|INE|UK)=company_[0-9a-f]{32}$')"
cd /srv/gate/t && . ./gate2-env.sh && . ./test-creds.env
echo "start $T $(TZ=Asia/Kolkata date +%H:%M)"
s(){ G=; case $3 in guided*) G=guided;; esac
  for v in base cand; do mysql tegh_gate2 -e "DELETE FROM login_attempts"; D=; [ $v = cand ] && D=$C
    MODE=$G CSS_DIR=$D timeout 2400 node $S/style-snapshot2.mjs $1 $M/$2-menu.json $O/$3-$v.json.gz $4 $5 > $O/$3-$v.log 2>&1 || echo "$3 $v rc=$?"; done
  echo "== $3"; node /home/user/My-website/tegh-src/tools/styles/style-snapshot.mjs --diff $O/$3-base.json.gz $O/$3-cand.json.gz 12 2>&1; }
{ s $L owner-full-side-light-1440-canada ca-light-1440 light 1440
s $L owner-full-side-dark-1440-canada ca-dark-1440 dark 1440
s $L owner-full-side-light-390-canada ca-light-390 light 390
s $L owner-full-side-light-390-canada ca-dark-390 dark 390
s $L owner-full-side-light-768-canada ca-light-768 light 768
s $L owner-full-side-light-1920-canada ca-light-1920 light 1920
s $L owner-guided-side-light-1440-canada guided-light-1440 light 1440
s $L owner-guided-side-dark-390-canada guided-dark-390 dark 390
s $UK owner-full-side-light-1440-unitedkingdom uk-light-1440 light 1440
s $INE owner-full-side-light-1440-india-inedition ine-light-1440 light 1440; } > $O/diff.txt
grep -E "^== |^\{" $O/diff.txt | paste - - ; echo "pair-done $T $(TZ=Asia/Kolkata date +%H:%M)"
