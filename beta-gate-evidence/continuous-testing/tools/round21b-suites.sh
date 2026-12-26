#!/bin/bash
# Round 21b (R226): rerun every suite on the current build, one at a time. Summary in $OUT/summary.txt
cd /srv/gate/t && . ./clock.env && export NODE_EXTRA_CA_CERTS=/srv/gate/pki/ca.crt NODE_OPTIONS="--import /srv/gate/t/mfa-preload.mjs" GATE_SETUP_KEY_FILE=/srv/gate/t/.setup-key
OUT=/srv/gate/ev/round21b; mkdir -p $OUT; : > $OUT/summary.txt
CA=$(mysql tegh_gate -N -e "SELECT o.company_id FROM company_onboarding o JOIN companies c ON c.id=o.company_id WHERE c.name LIKE 'R224 Chart Canada%' AND c.name NOT LIKE '% G' AND o.completed_at IS NOT NULL LIMIT 1"); [ -n "$CA" ] || CA=company_4cf722238e9f99909e3f028be7e06019  # fixture gone: use the Monkey company (round 21 triage)
run(){ name=$1; shift; mysql tegh_gate -e "DELETE FROM login_attempts; DELETE FROM invitation_attempts" 2>/dev/null; s=$(date +%s); timeout ${T:-1500} "$@" > $OUT/$name.log 2>&1; rc=$?; p=$(grep -c '^PASS' $OUT/$name.log); f=$(grep -c '^FAIL' $OUT/$name.log); echo "$name rc=$rc pass=$p fail=$f $(( $(date +%s)-s ))s" >> $OUT/summary.txt; grep '^FAIL' $OUT/$name.log | cut -c1-220 >> $OUT/summary.txt; }
run regress node monkey/regress.mjs
run regress-r223 node monkey/regress-r223.mjs
T=2400 run regress-r224 env GATE_L1=company_8c317656b7a32ad80ca82442b173e5ac node monkey/regress-r224.mjs
T=1500 run regress-r225 node monkey/regress-r225.mjs
T=1500 run regress-r226 node monkey/regress-r226.mjs
run r158 node 26-r158.mjs
run r159 node 27-r159.mjs
run r157 node 25-r157.mjs
run r145 node 16-r145.mjs
run r166 node 41-r166.mjs
run r172 node 47-r172.mjs
run r183 node 57-r183.mjs
run r200 node 78-r200.mjs
run payroll-coverage node coverage/payroll.mjs r21b$(date +%H%M)
run payroll-journey node journeys/payroll-journey.mjs r21b$(date +%H%M) /srv/gate/ev/round21b/payroll-journey
run create-again node journeys/create-again.mjs "$CA" /srv/gate/ev/round21b/create-again
run ftux env FTUX_SHOTS=/srv/gate/ev/round21b/ftux FTUX_OUT=/srv/gate/ev/round21b/ftux.json node journeys/ftux.mjs
echo DONE >> $OUT/summary.txt
