#!/bin/bash
# Stage A L5: fold probe over the 10 setups, fold with the kept list, then prove with paired snapshots.
X=/tmp/claude-0/s/635341507556/scratchpad; export ROUND=r252a; echo "start $(TZ=Asia/Kolkata date +%H:%M)"
bash $X/cssx/l5-run.sh probe l5p2 $X/l5/mark2
cp /srv/gate2/styles/l5p2/final.json $X/l5/keep2.json
cd $X/cssx && node foldmark.js fold /home/user/My-website/tegh-src/styles $X/l5/f2 $X/l5/keep2.json
bash $X/l5/pair.sh f2 $X/l5/f2
echo "l5-chain-done $(TZ=Asia/Kolkata date +%H:%M)"
