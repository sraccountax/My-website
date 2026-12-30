#!/bin/bash
X=$(dirname $(readlink -f $0)); cd $X
bash $X/cov-run.sh
node covreport.js /home/user/My-website/tegh-src/styles cov-rep-10b.json /srv/gate2/styles/cov/*.json
node cands-used.js /home/user/My-website/tegh-src/styles cand4.json cand4u.json /srv/gate2/styles/cov/*.json
bash $X/a3b-run.sh snap base3r247 /home/user/My-website/tegh-src/styles
bash $X/a3b-run.sh probe setp6 $X/cand4u.json
echo "a3b-chain-done $(TZ=Asia/Kolkata date +%H:%M)"
