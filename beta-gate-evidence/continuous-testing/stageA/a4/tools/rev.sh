#!/bin/bash
X=/tmp/claude-0/s/635341507556/scratchpad/cssx; M=/srv/gate2/round-r251a/crawl-par4; L=company_3c37af3b3a1b21fa9674e07cb5f854bd; O=/srv/gate2/styles/rev; mkdir -p $O
cd /srv/gate/t && . ./gate2-env.sh && set -a && . ./test-creds.env && set +a
mysql tegh_gate2 -e "DELETE FROM login_attempts"; CSS_DIR=$X/cand10 APP_HTML=$X/cand10-app.html timeout 1200 node $X/style-snapshot2.mjs $L $M/owner-full-side-light-1440-canada-menu.json $O/cand.json.gz light 1440 | tail -1
mysql tegh_gate2 -e "DELETE FROM login_attempts"; timeout 1200 node $X/style-snapshot2.mjs $L $M/owner-full-side-light-1440-canada-menu.json $O/base.json.gz light 1440 | tail -1
node /home/user/My-website/tegh-src/tools/styles/style-snapshot.mjs --diff $O/base.json.gz $O/cand.json.gz 12 > $X/diff-rev.txt 2>&1; head -3 $X/diff-rev.txt; grep -c "transition-property" $X/diff-rev.txt
