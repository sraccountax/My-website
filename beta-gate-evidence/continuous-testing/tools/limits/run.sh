#!/bin/bash
# Limits tier for one round: complex-data books check, a fresh stock business, a rotating slice of the full menu crawl
# (16 role/mode/layout/theme/size configs, 6 per round, alternating the large books company and the stock company),
# and two edge-value form runs. Usage: run.sh <round> <outdir>
cd /srv/gate/t && . ./clock.env && export NODE_EXTRA_CA_CERTS=/srv/gate/pki/ca.crt NODE_OPTIONS="--import /srv/gate/t/mfa-preload.mjs"
R=$1; OUT=$2/limits; mkdir -p $OUT; cd limits
L1=$(python3 -c "import json;print(json.load(open('expected-L1.json'))['id'])")
timeout 900 node check.mjs L1 2>/dev/null | tail -1 > $OUT/books.json
timeout 1800 node stock.mjs R$R 2>/dev/null | tail -1 > $OUT/stock.json
SC=$(python3 -c "import json;print(json.load(open('$OUT/stock.json'))['company'])" 2>/dev/null)
CFG=("owner full side light 1440 900" "owner guided side dark 390 844" "owner full top light 1920 1080" "owner guided top light 1366 768"
     "admin full side dark 1366 768" "admin guided side light 768 1024" "editor full side light 1440 900" "editor full top dark 1920 1080"
     "editor guided side light 390 844" "viewer full side dark 1440 900" "viewer guided side light 390 844" "viewer full top light 1440 900"
     "stock_keeper full side light 1440 900" "stock_keeper guided side dark 390 844" "stock_keeper full top light 1920 1080" "owner full side dark 768 1024")
for k in 0 1 2 3 4 5; do i=$(( (R * 6 + k) % 16 )); co=$L1; [ $((i % 2)) = 1 ] && [ -n "$SC" ] && co=$SC
  timeout 2400 node crawl.mjs $co ${CFG[$i]} $OUT/crawl 2>/dev/null | tail -1 >> $OUT/crawl.jsonl
  mysql tegh_gate -e "DELETE FROM login_attempts" 2>/dev/null; done
FC=("owner full 1440 900" "editor full 768 1024" "owner guided 390 844" "admin full 1366 768" "stock_keeper full 1440 900" "editor guided 1920 1080")
for k in 0 1; do i=$(( (R * 2 + k) % 6 )); timeout 2400 node forms.mjs $(( R * 1000 + k )) ${FC[$i]} $OUT/forms 2>/dev/null | tail -1 >> $OUT/forms.jsonl; mysql tegh_gate -e "DELETE FROM login_attempts" 2>/dev/null; done
echo LIMITS-DONE $R
