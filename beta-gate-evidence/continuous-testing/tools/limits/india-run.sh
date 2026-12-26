#!/bin/bash
# India setups: constitution x state x volume, plus USD exports; each checked against independent figures (GST
# returns and ledger included). Usage: india-run.sh <round> <outdir>   (rotates 2 of 5 setups per round)
cd /srv/gate/t && . ./clock.env && export NODE_EXTRA_CA_CERTS=/srv/gate/pki/ca.crt NODE_OPTIONS="--import /srv/gate/t/mfa-preload.mjs"; cd limits
R=$1; OUT=$2; mkdir -p $OUT; PREV=$(node india-mode.mjs owner)
SETS=("proprietorship KA Kaveri" "partnership DL Yamuna" "llp TN Kaveripattinam" "private_limited MH Deccan" "section8 GJ Sabarmati")
for k in 0 1; do i=$(( (R * 2 + k) % 5 )); set -- ${SETS[$i]}
  IN_CONST=$1 IN_STATE=$2 timeout 2400 node india.mjs "Limits $3$R" 60 20 220 90 20 150 3 > $OUT/india-$1.log 2>&1
  CID=$(grep -o "company_[0-9a-f]*" $OUT/india-$1.log | head -1)
  if [ -n "$CID" ] && [ -f expected-in-$CID.json ]; then timeout 900 node india-fx.mjs $CID >> $OUT/india-$1.log 2>&1; timeout 900 node india-check.mjs $CID 2>/dev/null | tail -1 | sed "s/^/{\"setup\":\"$1 $2\",\"company\":\"$CID\",\"r\":/; s/\$/}/" >> $OUT/india.jsonl
  else echo "{\"setup\":\"$1 $2\",\"error\":\"seed failed\"}" >> $OUT/india.jsonl; fi
  mysql tegh_gate -e "DELETE FROM login_attempts" 2>/dev/null; done
node india-mode.mjs $PREV > /dev/null; echo INDIA-DONE
