#!/bin/bash
# Limits tier for one round: complex-data books check, a fresh stock business, a rotating slice of the full menu crawl
# (16 role/mode/layout/theme/size configs, 6 per round, alternating the large books company and the stock company),
# and two edge-value form runs. Usage: run.sh <round> <outdir>
cd /srv/gate/t && . ./clock.env && export NODE_EXTRA_CA_CERTS=/srv/gate/pki/ca.crt NODE_OPTIONS="--import /srv/gate/t/mfa-preload.mjs"
R=$1; OUT=$2/limits; mkdir -p $OUT; cd limits
L1=$(python3 -c "import json;print(json.load(open('expected-L1.json'))['id'])")
# A full gate starts from a fresh database, so re-create the large company when it is gone.
if [ -z "$(mysql -N tegh_gate -e "SELECT id FROM companies WHERE id='$L1'" 2>/dev/null)" ]; then timeout 1800 node seed.mjs L1 > $OUT/seed-L1.log 2>&1; echo "re-seeded L1" >> $OUT/notes.txt; L1=$(python3 -c "import json;print(json.load(open('expected-L1.json'))['id'])"); fi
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
for k in 0 1; do i=$(( (R * 2 + k) % 6 )); timeout 1200 node forms.mjs $(( R * 1000 + k )) ${FC[$i]} $OUT/forms 2>/dev/null | tail -1 >> $OUT/forms.jsonl; mysql tegh_gate -e "DELETE FROM login_attempts" 2>/dev/null; done
PROF=(ca-sole-on ca-part-bc-cash ca-corp-qc-fy0630 ca-np-ab us-corp-usd us-part-tx-usd-cash uk-ltd-gbp de-gmbh-eur fr-part-eur-cash au-pty-aud-fy0630 nz-sole-nzd sg-pte-sgd za-np-zar ae-sole-aed)
for i in ${!PROF[@]}; do timeout 1500 node setups.mjs ${PROF[$i]} R$R 2>>$OUT/setups.err | tail -1 >> $OUT/setups.jsonl; done
bash india-run.sh $R $OUT > $OUT/india.txt 2>&1
SU=$(tail -1 $OUT/setups.jsonl | python3 -c "import json,sys;print(json.load(sys.stdin)['company'])" 2>/dev/null); IN=$(tail -1 $OUT/india.jsonl | python3 -c "import json,sys;print(json.load(sys.stdin).get('company',''))" 2>/dev/null)
[ -n "$SU" ] && timeout 2400 node crawl.mjs $SU owner full side light 1440 900 $OUT/crawl 2>/dev/null | tail -1 >> $OUT/crawl.jsonl
[ -n "$IN" ] && PREV=$(node india-mode.mjs owner) && timeout 2400 node crawl.mjs $IN owner full side dark 390 844 $OUT/crawl 2>/dev/null | tail -1 >> $OUT/crawl.jsonl; [ -n "$IN" ] && node india-mode.mjs $PREV >/dev/null
# Coverage tier (every round): app theme Light/Dark/System x device light/dark with contrast, invoice accent colour
# in the PDF, exact FIFO/weighted-average/LIFO costing, Canadian payroll to the GL and its reversal, fixed-asset
# depreciation, recurring journals, budgets, year-end and period close, backup -> restore into a new company.
mysql tegh_gate -e "DELETE FROM login_attempts" 2>/dev/null
timeout 900 node ../coverage/themes.mjs $L1 2>>$OUT/coverage.err | tail -1 > $OUT/themes.json
timeout 1200 node ../coverage/business.mjs R$R 2>>$OUT/coverage.err | tail -1 > $OUT/business.json
# One payroll for every country (R220): API with hand-calculated figures for Canada, UK, UAE, Germany and the round's India
# company; and the screens used like a person in a rotating country and screen size.
IN=$(tail -1 $OUT/india.jsonl 2>/dev/null | python3 -c "import json,sys;print(json.loads(sys.stdin.read()).get('company',''))" 2>/dev/null)
PREVI=$(node india-mode.mjs owner)
timeout 1200 node ../coverage/payroll.mjs R$R $IN 2>>$OUT/coverage.err | tail -1 > $OUT/payroll.json
PU=("United Kingdom|GBP||1440|900" "Canada|CAD|ON|390|844" "India|INR|KA|768|1024" "United Arab Emirates|AED||1920|1080" "Germany|EUR||390|844" "Australia|AUD|NSW|1366|768")
for k in 0 1; do IFS='|' read c cu pr w h <<< "${PU[$(( (R * 2 + k) % 6 ))]}"; timeout 600 node ../coverage/payroll-ui.mjs "$c" $cu "$pr" $w $h 2>>$OUT/coverage.err | tail -1 >> $OUT/payroll-ui.jsonl; done
node india-mode.mjs $PREVI > /dev/null
# R222 premium journeys (every round): payroll set-up, components, effective-dated changes, the period/frequency rule,
# overrides in a draft run, posting and the GL, no tab strips repeating the menu, inventory add product; screenshots kept.
mysql tegh_gate -e "DELETE FROM login_attempts" 2>/dev/null
timeout 900 node ../journeys/payroll-journey.mjs R$R $OUT/journeys 2>>$OUT/coverage.err | tail -1 > $OUT/journey-payroll.json
JC=$(python3 -c "import json;print(json.load(open('$OUT/journey-payroll.json')).get('company',''))" 2>/dev/null)
[ -n "$JC" ] && timeout 600 node ../journeys/create-again.mjs $JC $OUT/journeys 2>>$OUT/coverage.err | tail -1 > $OUT/journey-create-again.json
# Accountant's review (every round): key screens and reports of the large Canadian company, this round's last
# non-Canadian setup company and the India company, with screenshots kept for a human-style review in triage.
SUX=$(grep -h '"company"' $OUT/setups.jsonl 2>/dev/null | python3 -c "import json,sys;r=[json.loads(l) for l in sys.stdin if l.strip()];x=[d['company'] for d in r if not d.get('profile','').startswith('ca-')];print(x[$R % len(x)] if x else '')" 2>/dev/null)
PREVA=$(node india-mode.mjs owner)
for c in $L1 $SUX $IN; do [ -n "$c" ] && timeout 900 node ../coverage/accountant.mjs $c $OUT/accountant/$c 2>>$OUT/coverage.err | tail -1 >> $OUT/accountant.jsonl; done
node india-mode.mjs $PREVA > /dev/null
echo LIMITS-DONE $R
