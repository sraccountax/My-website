#!/bin/bash
# Round 22 (R227 P1) inventory: the 15 required configurations, owner baseline with the control sweep, deep-link pass on.
cd /srv/gate/t && . ./clock.env && export NODE_EXTRA_CA_CERTS=/srv/gate/pki/ca.crt NODE_OPTIONS="--import /srv/gate/t/mfa-preload.mjs"
L=company_ec349f2c6b1ee0b65bc19713a58d3901; IN=company_590c02c43a0ad24557cf0b05d6bd7ca3; INE=company_9ecfcd3622a0f1cb3eccd0701f165d05; UK=company_f9215728034ef52cb07ece4bb48b5286
OUT=/srv/gate/inventory/run-22; mkdir -p $OUT; node inventory/static.mjs > $OUT/static.out 2>&1
c(){ mysql tegh_gate -e "DELETE FROM login_attempts" 2>/dev/null; tag="$2-$3-$4-$5-$6-$(basename $1)"; s=$(date +%s); timeout 5400 env SWEEP=${SW:-0} node inventory/runtime.mjs "$@" 900 $OUT > $OUT/$tag.out 2>&1; echo "$tag rc=$? $(( $(date +%s)-s ))s" >> $OUT/progress.txt; }
SW=1 c $L owner full side light 1440
c $L admin full side light 1440
c $L editor full side light 1440
c $L viewer full side light 1440
c $L stock_keeper full side light 1440
c $L owner guided side light 1440
c $L owner full side dark 1440
c $L owner full top light 1440
c $L owner full side light 390
c $L owner full side light 768
c $L owner full side light 1920
c $IN owner full side light 1440
c $UK owner full side light 1440
c $L owner guided side dark 390
c $INE owner full side light 1440
# R225 extra: Guided asked for on a UK company must end in Full Accounting (owner rule 26 Dec)
c $UK owner guided side light 1440
node inventory/merge.mjs $OUT 22 > $OUT/merge.out 2>&1; echo "MERGED rc=$?" >> $OUT/progress.txt
