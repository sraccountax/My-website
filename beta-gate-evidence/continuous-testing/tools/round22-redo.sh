#!/bin/bash
# G-14: rerun the owner sweep configuration of round 22. Its first minute hit "Audit clock moved backwards" after a re-pin.
cd /srv/gate/t && . ./clock.env && export NODE_EXTRA_CA_CERTS=/srv/gate/pki/ca.crt NODE_OPTIONS="--import /srv/gate/t/mfa-preload.mjs"
L=company_ec349f2c6b1ee0b65bc19713a58d3901; OUT=/srv/gate/inventory/run-22
mysql tegh_gate -e "DELETE FROM login_attempts" 2>/dev/null; s=$(date +%s)
timeout 5400 env SWEEP=1 node inventory/runtime.mjs $L owner full side light 1440 900 $OUT > $OUT/owner-full-side-light-1440-$L.out 2>&1
echo "REDO owner-full-side-light-1440-$L rc=$? $(( $(date +%s)-s ))s" >> $OUT/progress.txt
node inventory/merge.mjs $OUT 22 > $OUT/merge.out 2>&1; echo "MERGED2 rc=$?" >> $OUT/progress.txt
