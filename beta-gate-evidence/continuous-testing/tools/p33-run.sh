#!/bin/bash
set -u
S=/tmp/claude-0/-home-user-My-website/834fb1bf-17e8-5e8f-899f-8d592ddf4b34/scratchpad; W=/srv/gate2/www/assets/tegh-portal-v5990.js; M=/srv/gate2/round-r233a/crawl-par4
L=company_395ee11c6868f7bc5cbc82da050ba04a; INE=company_f75ecd7f0b3ffb89b0adeaf3768db21b; O=/srv/gate2/p33; mkdir -p $O
cd /srv/gate/t && . ./gate2-env.sh && . ./test-creds.env
run(){ node $S/p3/p33-dom.mjs $L $M/owner-full-side-light-1440-canada-menu.json $O/$1-ca.json; node $S/p3/p33-dom.mjs $INE $M/owner-full-side-light-1440-india-inedition-menu.json $O/$1-ine.json; }
cp -p $W /srv/gate2/bak-portal-r233.js
run r233
cp $S/p3/portal-r233tok.js $W; chown root:root $W; chmod 644 $W
run p3
cp -p /srv/gate2/bak-portal-r233.js $W; cmp -s /srv/gate2/bak-portal-r233.js $W && echo restored || echo RESTORE-MISMATCH
python3 - <<'P'
import json
for k in ['ca','ine']:
  a=json.load(open(f'/srv/gate2/p33/r233-{k}.json'));b=json.load(open(f'/srv/gate2/p33/p3-{k}.json'))
  print(k,'page errors',len(a['errors']),len(b['errors']),b['errors'][:3])
  d=0;n=0
  for s in a['screens']:
    x,y=a['screens'][s],b['screens'].get(s)
    if x=='NOT OPENED' or y=='NOT OPENED': print('  not opened',s,x=='NOT OPENED',y=='NOT OPENED');continue
    n+=len(x)
    if x!=y:
      d+=1;print('  DIFF',s,len(x),len(y))
      for i,(u,v) in enumerate(zip(x,y)):
        if u!=v: print('    r233:',u[:220]);print('    p3:  ',v[:220]);break
  print(k,'labels compared',n,'screens differing',d)
P
