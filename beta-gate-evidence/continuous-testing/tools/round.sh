#!/bin/bash
# One round of the random-user tester across roles, modes, themes and screen sizes. Usage: round.sh <round-id> [steps]
cd /srv/gate/t && . ./clock.env && export NODE_EXTRA_CA_CERTS=/srv/gate/pki/ca.crt NODE_OPTIONS="--import /srv/gate/t/mfa-preload.mjs"
R=${1:-$(date +%s)}; N=${2:-250}; OUT=/srv/gate/monkey/round-$R; mkdir -p $OUT
i=0
for cfg in "owner full light 1440 900" "owner guided dark 390 844" "editor full dark 768 1024" "viewer full light 1920 1080" "stock_keeper full light 1440 900" "admin guided light 1366 768"; do
  i=$((i+1)); seed=$(( (R * 7919 + i * 104729) % 2147483647 ))
  [ -f $OUT/summaries.jsonl ] && [ $(wc -l < $OUT/summaries.jsonl) -ge $i ] && continue  # resume after a restart
  echo "=== $cfg seed $seed $(date +%H:%M)"
  (cd monkey && timeout 2700 node monkey.mjs $seed $cfg $N 2>&1 | tail -1) >> $OUT/summaries.jsonl
  mysql tegh_gate -e "DELETE FROM login_attempts" 2>/dev/null
done
(cd monkey && timeout 600 node regress.mjs 2>&1 | grep -v "^PASS") > $OUT/regress.txt
bash /srv/gate/t/monkey/personas.sh $OUT > $OUT/personas.txt 2>&1
bash /srv/gate/t/limits/run.sh $R $OUT > $OUT/limits.txt 2>&1
echo ROUND-DONE $R
