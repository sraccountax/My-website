#!/bin/bash
# Inventory crawl of the 16 configurations, N at a time (speed-up 1). The crawl only reads data (writes are blocked by
# the crawler's safety net), so configurations can share the companies. Same configurations and checks as round21-crawl.sh.
# Usage: crawl-par.sh <OUT> <ROUND> <N> with L, IN, INE, UK set; source gate2-env.sh first to crawl gate2.
OUT=$1; ROUND=$2; N=${3:-4}; mkdir -p $OUT; cd /srv/gate/t
[ -n "$GATE_ORIGIN" ] || { . ./clock.env; export NODE_EXTRA_CA_CERTS=/srv/gate/pki/ca.crt NODE_OPTIONS="--import /srv/gate/t/mfa-preload.mjs"; }
node inventory/static.mjs ${GATE_ORIGIN:+/srv/gate2/www} ${GATE_STATIC} > $OUT/static.out 2>&1
one(){ set -- $1; mysql ${GATE_DB:-tegh_gate} -e "DELETE FROM login_attempts" 2>/dev/null; tag="$2-$3-$4-$5-$6-$(basename $1)"; s=$(date +%s)
  timeout 5400 env SWEEP=${7:-0} node inventory/runtime.mjs $1 $2 $3 $4 $5 $6 900 $OUT > $OUT/$tag.out 2>&1; echo "$tag rc=$? $(( $(date +%s)-s ))s" >> $OUT/progress.txt; }
export -f one; export OUT
printf '%s\n' "$L owner full side light 1440 1" "$L admin full side light 1440" "$L editor full side light 1440" "$L viewer full side light 1440" \
  "$L stock_keeper full side light 1440" "$L owner guided side light 1440" "$L owner full side dark 1440" "$L owner full top light 1440" \
  "$L owner full side light 390" "$L owner full side light 768" "$L owner full side light 1920" "$IN owner full side light 1440" \
  "$UK owner full side light 1440" "$L owner guided side dark 390" "$INE owner full side light 1440" "$UK owner guided side light 1440" \
  | xargs -P $N -I{} bash -c 'one "{}"'
node inventory/merge.mjs $OUT $ROUND > $OUT/merge.out 2>&1; echo "MERGED rc=$?" >> $OUT/progress.txt
