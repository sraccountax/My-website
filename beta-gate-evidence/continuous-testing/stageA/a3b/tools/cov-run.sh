#!/bin/bash
# A3b: rule-usage coverage over 10 setups on gate2, one at a time.
set -u; exec 9>/srv/gate2/styles/cov-run.lock; flock -n 9 || { echo "cov-run already running"; exit 1; }  # one browser job at a time
X=$(dirname $(readlink -f $0)); O=${COV_OUT:-/srv/gate2/styles/cov}; mkdir -p $O; R=${ROUND:-r248a}; M=/srv/gate2/round-$R/crawl-par4
eval "$(grep -m1 '^L=' /srv/gate2/round-$R/round.log | tr ' ' '\n' | grep -E '^(L|INE|UK)=company_[0-9a-f]{32}$')"
cd /srv/gate/t && . ./gate2-env.sh && . ./test-creds.env
S=${FROM:-}  # FROM=<setup name> skips the setups before it
c(){ if [ -n "$S" ]; then [ "$3" = "$S" ] || return 0; S=; fi; G=; case $3 in guided*) G=guided;; esac; mysql tegh_gate2 -e "DELETE FROM login_attempts"
  MODE=$G CSS_DIR=/home/user/My-website/tegh-src/styles DBG=1 timeout 7200 node $X/coverage.mjs $1 $M/$2-menu.json $O/$3.json $4 $5 > $O/$3.log 2>&1; echo "$3: rc=$? $(grep -v "^state" $O/$3.log | tail -1)"; }
c $L owner-full-side-light-1440-canada light-1440 light 1440
c $L owner-full-side-dark-1440-canada dark-1440 dark 1440
c $L owner-full-side-light-390-canada light-390 light 390
c $L owner-full-side-light-390-canada dark-390 dark 390
c $L owner-full-side-light-768-canada light-768 light 768
c $L owner-full-side-light-1920-canada light-1920 light 1920
c $L owner-guided-side-light-1440-canada guided-light-1440 light 1440
c $L owner-guided-side-dark-390-canada guided-dark-390 dark 390
c $UK owner-full-side-light-1440-unitedkingdom uk-light-1440 light 1440
c $INE owner-full-side-light-1440-india-inedition ine-light-1440 light 1440
echo "cov-done $(TZ=Asia/Kolkata date +%H:%M)"
