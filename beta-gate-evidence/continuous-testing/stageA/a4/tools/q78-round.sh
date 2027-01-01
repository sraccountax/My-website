#!/bin/bash
# Q7 screenshots and Q8 axe on the installed sheets of a round (OUT), screenshots diffed against a reference run (REF).
set -u; S=$(dirname $(readlink -f $0)); C=${CAND:-}; O=${OUT:?}; mkdir -p $O
R=${ROUND:-r248a}; M=/srv/gate2/round-$R/crawl-par4; eval "$(grep -m1 '^L=' /srv/gate2/round-$R/round.log | tr ' ' '\n' | grep -E '^L=company_[0-9a-f]{32}$')"
cd /srv/gate/t && . ./gate2-env.sh && . ./test-creds.env
for v in ${VARIANTS:-base cand}; do X=; A=; [ $v != base ] && { X=$C; A=${APP:-}; }
  for st in "light 1440" "dark 1440" "light 390" "light 768" "light 1920"; do set -- $st; c=$2; [ $1 = dark ] && cf=owner-full-side-dark-1440-canada || cf=owner-full-side-light-$2-canada
    mysql tegh_gate2 -e "DELETE FROM login_attempts"; CSS_DIR=$X APP_HTML=$A timeout 2400 node q7-shots.mjs $L $M/$cf-menu.json $O/q7-$v-$1-$2 $1 $2 2>&1 | tail -1 | sed "s/^/q7 $v $1-$2: /"; done
  for sc in light dark; do mysql tegh_gate2 -e "DELETE FROM login_attempts"; [ $sc = dark ] && cf=owner-full-side-dark-1440-canada || cf=owner-full-side-light-1440-canada
    CSS_DIR=$X APP_HTML=$A SCHEME=$sc timeout 2400 node q8-axe.mjs $L $M/$cf-menu.json $O/q8-$v-$sc.json 2>&1 | tail -1 | sed "s/^/q8 $v $sc: /"; done
done
for st in light-1440 dark-1440 light-390 light-768 light-1920; do node q7-diff.mjs ${REF:?}/q7-base-$st $O/q7-base-$st $O/q7diff-vsref-$st 2>&1 | tail -2 | sed "s/^/q7diff $st: /"; done
echo "q78-done $(TZ=Asia/Kolkata date +%H:%M)"
