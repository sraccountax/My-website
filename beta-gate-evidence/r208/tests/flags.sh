#!/bin/bash
# Run pages and print only what needs attention.
cd /srv/gate/t; ONLY="$1" bash r207/pages.sh > /srv/gate/r207-batch.log 2>&1
grep -E "^## |differs|ERROR" /srv/gate/r207-batch.log | grep -v "(113[34], [89], 12[36][17], 4[57])" 
python3 - "$1" <<'PY'
import json,sys
for pg in sys.argv[1].split(','):
  try: d=json.load(open(f'/srv/gate/r207shots/{pg}.json'))
  except Exception as e: print(pg,'no json',e); continue
  for k,v in d.items():
    if v.get('error'): print(k,'ERROR',v['error']); continue
    for f in ['lowContrast','teal','islands','buttons','errs']:
      if v.get(f): print(k,f,v[f][:5])
    if v.get('overflow'): print(k,'OVERFLOW')
PY
