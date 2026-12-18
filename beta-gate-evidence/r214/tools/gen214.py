# R214 (review fixes, on R213): update the release manifests and rewrite FILE-MANIFEST.sha256. Run from the package root; argv[1] = extracted R210 package.
import json,os,hashlib,datetime,re,sys,filecmp
TOKEN='5990-r214-review';PKG='Tegh-5_9_9-Build-5990-Schema-46-R214-Review';R8=sys.argv[1]
now=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
checks={n:open(n).read() for n in ['app.html','.htaccess','assets/tegh-gate-v5990.js','assets/tegh-preflight-v5990.js']}
for n,t in checks.items():assert TOKEN in t,(n,'release token missing')
stale=sorted(set(re.findall(r'/assets/[^"?]+\.(?:css|js)\?v=([^"]+)"',checks['app.html']))-{TOKEN});assert not stale,stale
files=sorted(os.path.relpath(os.path.join(d,f),'.') for d,_,fs in os.walk('.') for f in fs if not d.startswith('./.git') and f!='FILE-MANIFEST.sha256')
changed=[f for f in files if not os.path.exists(os.path.join(R8,f)) or not filecmp.cmp(f,os.path.join(R8,f),shallow=False)]
r214Files=sorted(set(changed)|{'RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json','FILE-MANIFEST.sha256'})
for name in ['RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json']:
    d=json.load(open(name));assert d['release']=='R213',(name,d['release'])
    d['r214Files']=r214Files;d['r214CacheToken']=TOKEN;d['r214Migration']='Additive tables and columns on first use (inventory, dated voids, impairments, declining-balance method, US GAAP framework, Stock Keeper role); schema stays 46.'
    d['release']='R214';d['package']=PKG;d['packageFile']=PKG+'.zip';d['cacheToken']=TOKEN;d['generatedAt']=now
    d['revision']='R214 on R213: review fixes 3 (prior-year profit in retained earnings), 4 (customer and vendor credit balances presented on the other side), 6 (inventory: weighted average, FIFO, LIFO for US GAAP only; stock keeper role; reports), 7 (void with a reversing entry on a date), 8 (declining-balance depreciation and impairment). '+str(d.get('revision',''))
    d['testStatus']=('R214: suite 84-r214 13/13. Full gate run separately. IONOS/host acceptance still open. Previous: '+str(d.get('testStatus','')))
    d['fileManifest']['entries']=len(files)
    json.dump(d,open(name,'w'),indent=2,ensure_ascii=False);open(name,'a').write('\n')
open('FILE-MANIFEST.sha256','w').write(''.join(f'{hashlib.sha256(open(f,"rb").read()).hexdigest()}  {f}\n' for f in files))
print('entries',len(files),'changed',len(r214Files))
