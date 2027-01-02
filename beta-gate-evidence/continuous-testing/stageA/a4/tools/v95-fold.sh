#!/bin/bash
# V-95: the L5 fold probe on the route-only screens. Pre-L5 sheets, marked; start from the units still in overrides today.
set -u; S=/tmp/claude-0/s/635341507556/scratchpad/cssx; O=/srv/gate2/styles/v95f; mkdir -p $O; R=r254a; PREV=$S/v95-keep0.json
eval "$(grep -m1 '^L=' /srv/gate2/round-$R/round.log | tr ' ' '\n' | grep -E '^(L|INE|UK)=company_[0-9a-f]{32}$')"
cd /srv/gate/t && set -a && . ./gate2-env.sh && . ./test-creds.env && set +a
s(){ mysql tegh_gate2 -e "DELETE FROM login_attempts"
  ROUTES=$S/routes.json ROUTES_ONLY=1 IN=$PREV timeout 3600 node $S/fold-probe-routes.mjs $1 /dev/null $S/v95mark $O/$2.json $3 $4 > $O/$2.log 2>&1; rc=$?
  [ -s $O/$2.json ] && PREV=$O/$2.json; echo "$2: rc=$rc $(tail -1 $O/$2.log)"; }
echo "start $(TZ=Asia/Kolkata date +%H:%M)"
s $L ca-light-1440 light 1440; s $L ca-dark-1440 dark 1440; s $L ca-light-390 light 390; s $L ca-dark-390 dark 390; s $L ca-light-768 light 768; s $L ca-light-1920 light 1920; s $UK uk-light-1440 light 1440; s $INE ine-light-1440 light 1440
cp $PREV $O/final.json; echo "v95-fold-done $(TZ=Asia/Kolkata date +%H:%M)"
