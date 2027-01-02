#!/bin/bash
# Baseline (R201) then candidate (R204), each a full gate from a fresh database on this host; results kept per run.
G=/srv/gate
for run in "r201 $G/r201.zip" "r204b $G/r204.zip"; do set -- $run; tag=$1; zip=$2
  rm -f $G/ev/*.json $G/ev/tail-run.log $G/ev/run-all.log; : > $G/.gate-resume-state; : > $G/ev/.tail-state
  bash $G/t/gate-resume.sh $zip $tag > $G/gate-$tag.out 2>&1
  mkdir -p $G/results/$tag && cp -r $G/ev/. $G/results/$tag/ && echo "RUN-DONE $tag" >> $G/two-gates.log
done
echo ALL-DONE >> $G/two-gates.log
