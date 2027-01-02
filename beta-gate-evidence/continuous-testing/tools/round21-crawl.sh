#!/bin/bash
# Round 21 (R225) inventory: the 15 required configurations, owner baseline with the control sweep, deep-link pass on.
cd /srv/gate/t && . ./clock.env && export NODE_EXTRA_CA_CERTS=/srv/gate/pki/ca.crt NODE_OPTIONS="--import /srv/gate/t/mfa-preload.mjs"
L=company_8c317656b7a32ad80ca82442b173e5ac; IN=company_2ee1fb31c5146419b7a39c9bae74c238; INE=company_4ddea9168570335c914115148d803196; UK=company_3f4dd22d96791204953dd397644ecd0f
OUT=/srv/gate/inventory/run-21; mkdir -p $OUT; node inventory/static.mjs > $OUT/static.out 2>&1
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
node inventory/merge.mjs $OUT 21 > $OUT/merge.out 2>&1; echo "MERGED rc=$?" >> $OUT/progress.txt
