#!/bin/bash
# V-95: pre-L5 sheets (99e33ff) vs installed sheets, on the route-only screens, back to back per setup.
set -u; S=/tmp/claude-0/s/635341507556/scratchpad/cssx; O=/srv/gate2/styles/v95; mkdir -p $O; R=r254a
eval "$(grep -m1 '^L=' /srv/gate2/round-$R/round.log | tr ' ' '\n' | grep -E '^(L|INE|UK)=company_[0-9a-f]{32}$')"
cd /srv/gate/t && set -a && . ./gate2-env.sh && . ./test-creds.env && set +a
s(){ for v in cur pre; do mysql tegh_gate2 -e "DELETE FROM login_attempts"; D=; [ $v = pre ] && D=$S/preL5
  ROUTES=$S/routes.json ROUTES_ONLY=1 CSS_DIR=$D timeout 1800 node $S/style-snapshot-routes.mjs $1 /dev/null $O/$2-$v.json.gz $3 $4 > $O/$2-$v.log 2>&1 || echo "$2 $v rc=$?"; done
  echo "== $2"; node /home/user/My-website/tegh-src/tools/styles/style-snapshot.mjs --diff $O/$2-pre.json.gz $O/$2-cur.json.gz 30 2>&1; }
echo "start $(TZ=Asia/Kolkata date +%H:%M)"
{ s $L ca-light-1440 light 1440; s $L ca-dark-1440 dark 1440; s $L ca-light-390 light 390; s $L ca-light-768 light 768; s $UK uk-light-1440 light 1440; s $INE ine-light-1440 light 1440; } > $O/diff.txt
echo "v95-pair-done $(TZ=Asia/Kolkata date +%H:%M)"
