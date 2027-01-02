#!/bin/bash
# Sign-off checks on gate2 with R241 (round r241a data): Q7 R235 vs R241 front end, Q8 axe in 6 setups, Q9 speed vs baseline.
set -u
S=/tmp/claude-0/-home-user-My-website/834fb1bf-17e8-5e8f-899f-8d592ddf4b34/scratchpad; W=/srv/gate2/www; Q=/srv/gate2/q7; O=/srv/gate2/signoff; mkdir -p $Q $O
M=/srv/gate2/round-r241a/crawl-par4; L=company_d139071a05f7380ab82132d247f8b759; IN=company_c6ea8ee80c4f2c40aab04c4c7d56b547; INE=company_ede24c8b089c1f34d77ff41c10512d3e; UK=company_bcffb083d21d217a7e7cb4c89c14bc6f
cd /srv/gate/t && . ./gate2-env.sh && . ./test-creds.env
shots(){ tag=$1; rm -rf $Q/$tag-*
  timeout 1500 node q7-shots.mjs $L $M/owner-full-side-light-1440-canada-menu.json $Q/$tag-ca >/dev/null
  timeout 1500 node q7-shots.mjs $L $M/owner-full-side-dark-1440-canada-menu.json $Q/$tag-ca-dark dark >/dev/null
  timeout 1500 node q7-shots.mjs $L $M/owner-full-side-light-390-canada-menu.json $Q/$tag-ca-390 light 390 >/dev/null
  timeout 1500 node q7-shots.mjs $UK $M/owner-full-side-light-1440-unitedkingdom-menu.json $Q/$tag-uk >/dev/null
  timeout 1500 node q7-shots.mjs $INE $M/owner-full-side-light-1440-india-inedition-menu.json $Q/$tag-ine >/dev/null
  timeout 1500 node q7-shots.mjs $IN $M/owner-full-side-light-1440-india-menu.json $Q/$tag-in >/dev/null
  echo "$tag shots done $(TZ=Asia/Kolkata date +%H:%M)"; }
echo "start $(TZ=Asia/Kolkata date +%H:%M)"
# Q8 + Q9 on R241 first (front end untouched)
run8(){ timeout 1500 env WIDTH=${3:-1440} SCHEME=${4:-light} node q8-axe.mjs $1 $M/$2-menu.json $O/axe-$5.json > $O/axe-$5.log 2>&1; echo "q8 $5 rc=$? $(tail -1 $O/axe-$5.log)"; }
run8 $L owner-full-side-light-1440-canada 1440 light canada-light-1440
run8 $L owner-full-side-dark-1440-canada 1440 dark canada-dark-1440
run8 $L owner-full-side-light-390-canada 390 light canada-light-390
run8 $UK owner-full-side-light-1440-unitedkingdom 1440 light uk-light-1440
run8 $IN owner-full-side-light-1440-india 1440 light india-light-1440
run8 $INE owner-full-side-light-1440-india-inedition 1440 light india-edition-light-1440
run9(){ timeout 2400 env WIDTH=$3 node q9-speed.mjs $1 $M/$2-menu.json $O/speed-$4.json /home/user/My-website/beta-gate-evidence/continuous-testing/p3/q9-baseline/$4.json > $O/speed-$4.log 2>&1; echo "q9 $4 rc=$? $(tail -2 $O/speed-$4.log | tr '\n' ' ')"; }
run9 $L owner-full-side-light-1440-canada 1440 canada-1440
run9 $L owner-full-side-light-390-canada 390 canada-390
run9 $INE owner-full-side-light-1440-india-inedition 1440 india-edition-1440
FILES=".htaccess app.html assets"
rm -rf /srv/gate2/bak-r241; mkdir -p /srv/gate2/bak-r241; for f in $FILES; do cp -a $W/$f /srv/gate2/bak-r241/; done
shots s241
rm -rf $W/assets; cp -a $S/r235/pkg/assets $W/assets; cp $S/r235/pkg/app.html $S/r235/pkg/.htaccess $W/; chown -R root:root $W/assets $W/app.html $W/.htaccess
shots s235
rm -rf $W/assets; for f in $FILES; do cp -a /srv/gate2/bak-r241/$f $W/; done
diff -r /srv/gate2/bak-r241/assets $W/assets >/dev/null && cmp -s /srv/gate2/bak-r241/app.html $W/app.html && cmp -s /srv/gate2/bak-r241/.htaccess $W/.htaccess && echo restored || echo "RESTORE MISMATCH"
for k in ca ca-dark ca-390 uk ine in; do echo "== $k"; node q7-diff.mjs $Q/s235-$k $Q/s241-$k $Q/d241-$k | tail -8; python3 -c "import json;d=json.load(open('$Q/s241-$k/index.json'));print('skipped',[x['where'] for x in d if x.get('skipped')])"; done
echo "signoff-done $(TZ=Asia/Kolkata date +%H:%M)"
