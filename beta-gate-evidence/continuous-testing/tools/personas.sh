#!/bin/bash
# Persona journeys through the screens, each on a fresh synthetic company, checked against hand-worked figures:
#  contractor/bookkeeper (e2e W1-W18: customer, invoice, credit note, payments, vendor invoice, statement import,
#  Match and Post, reconciliation, reports, payroll), guided owner (30-guided: statement booked in Guided mode),
#  shop (86-r216 + 87-r216ui: purchase and sales orders, receipts, deliveries, invoicing from orders).
OUT=$1; cd /srv/gate/t && . ./clock.env && export NODE_EXTRA_CA_CERTS=/srv/gate/pki/ca.crt NODE_OPTIONS="--import /srv/gate/t/mfa-preload.mjs"
bash e2e/run-e2e.sh > $OUT/persona-e2e.txt 2>&1
timeout 1500 node 30-guided.mjs 2>&1 | grep -v "^PASS" > $OUT/persona-guided.txt
timeout 900 node 86-r216.mjs 2>&1 | grep -v "^PASS" > $OUT/persona-shop.txt
timeout 900 node 87-r216ui.mjs 2>&1 | grep -v "^PASS" >> $OUT/persona-shop.txt
timeout 900 node 90-r218-inventory-nav.mjs 2>&1 | grep -v "^PASS" > $OUT/persona-nav.txt
python3 - "$OUT" <<'P'
import json,sys,os
out=sys.argv[1];res={}
for k,f in [('contractor+bookkeeper','e2e.json'),('guided owner','guided.json'),('shop','r216.json'),('shop UI','r216ui.json'),('inventory menu','r218nav.json')]:
    p='/srv/gate/ev/'+f
    if not os.path.exists(p): res[k]={'missing':True};continue
    d=json.load(open(p));res[k]={'checks':len(d),'fail':[r['id'] for r in d if r['status']=='FAIL']}
json.dump(res,open(out+'/personas.json','w'),indent=1);print(json.dumps(res))
P
