import json,glob,os,collections
ev='/srv/gate/ev';rows=[]
order=['install','acct','tax','sec','pay','rec','ops','upg','r141','r142','r144','e2e','r144ui','r145','r149','r151','r151ui','r152','r153','r154','beta','r157','r158','r159','r160','r161','guided','r163','r163sec','sec2','mfa','session','monitor','audit','files','restore']
# R228 G-20: also count every other suite's results file (suites 40-91 wrote results that the totals left out).
def _results(p):
    try: d=json.load(open(p))
    except Exception: return None
    return d if isinstance(d,list) and d and all(isinstance(r,dict) and 'status' in r and 'id' in r for r in d) else None
extra=sorted(os.path.basename(p)[:-5] for p in glob.glob(f'{ev}/*.json') if os.path.basename(p)[:-5] not in order and not p.endswith('.gate.json') and _results(p) is not None)
for f in order+extra:
    p=f'{ev}/{f}.json'
    if os.path.exists(p):
        for r in (_results(p) or []): r.setdefault('area',f.upper()); r.setdefault('title',r.get('id','')); r.setdefault('evidence',''); rows.append(r)
cnt=collections.Counter(r['status'] for r in rows)
by=collections.defaultdict(collections.Counter)
for r in rows: by[r['area']][r['status']]+=1
out=['| ID | Area | Test | Result | Evidence |','|---|---|---|---|---|']
for r in rows:
    e=r['evidence'].replace('|','/').replace('\n',' ')[:180]
    out.append(f"| {r['id']} | {r['area']} | {r['title'].replace('|','/')} | **{r['status']}** | {e} |")
# paths
paths=open(f'{ev}/paths.txt').read().splitlines()
ui=[]
for p in sorted(glob.glob(f'{ev}/ui-*.json')):
    d=json.load(open(p));
    if d['tag'] in ('probe','set'):continue
    bad=[s for s in d['screens'] if s['issues']]
    ui.append((d['tag'],d['W'],d['H'],d['Z'],d['theme'],d['nav'],d['mode'],len(d['screens']),len(bad),'; '.join(s['id']+': '+' / '.join(s['issues']) for s in bad)[:200]))
json.dump({'counts':cnt,'byArea':by,'paths':paths,'ui':ui},open(f'{ev}/summary.json','w'),indent=1)
open(f'{ev}/test-matrix.md','w').write('\n'.join(out)+'\n')
print(dict(cnt));print({k:dict(v) for k,v in by.items()});print(sum(1 for p in paths if p.startswith('PASS')),'path/header PASS;',sum(1 for p in paths if p.startswith('FAIL')),'FAIL');print(len(ui),'UI runs;',sum(u[8] for u in ui),'screens with issues')
