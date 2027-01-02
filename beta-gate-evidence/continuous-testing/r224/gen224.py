# R224 (premium-quality round 20, on R223): update the release manifests and rewrite FILE-MANIFEST.sha256. Run from the package root; argv[1] = extracted R223 package.
import json,os,hashlib,datetime,re,sys,filecmp
TOKEN='5990-r224-premium';PKG='Tegh-5_9_9-Build-5990-Schema-46-R224-Premium-Quality';R8=sys.argv[1]
now=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
checks={n:open(n).read() for n in ['app.html','.htaccess','assets/tegh-gate-v5990.js','assets/tegh-preflight-v5990.js']}
for n,t in checks.items():assert TOKEN in t,(n,'release token missing')
stale=sorted(set(re.findall(r'/assets/[^"?]+\.(?:css|js)\?v=([^"]+)"',checks['app.html']))-{TOKEN});assert not stale,stale
files=sorted(os.path.relpath(os.path.join(d,f),'.') for d,_,fs in os.walk('.') for f in fs if not d.startswith('./.git') and f!='FILE-MANIFEST.sha256')
changed=[f for f in files if not os.path.exists(os.path.join(R8,f)) or not filecmp.cmp(f,os.path.join(R8,f),shallow=False)]
r224Files=sorted(set(changed)|{'RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json','FILE-MANIFEST.sha256'})
for name in ['RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json']:
    d=json.load(open(name));assert d['release']=='R223',(name,d['release'])
    d['r224Files']=r224Files;d['r224CacheToken']=TOKEN;d['r224Migration']='None. Schema stays 46; no data changes. Browser assets and five API files (accounting.php and books.php add read-only GET customers / vendors lists; companies.php adds own-currency bank balances).'
    d['release']='R224';d['package']=PKG;d['packageFile']=PKG+'.zip';d['cacheToken']=TOKEN;d['generatedAt']=now
    d['revision']='R224 on R223: premium-quality round 20 (see R224-CHANGES.md): navigation fit, first-time-user flow, set-up page, registers and reports, banking, dialogs, country wording, contrast and density fixes. '
    d['testStatus']=('R224: inventory crawl 14/14 configurations (124 screens, 12,938 controls), regressions MR-65..MR-80 16/16 (each fails on R223), regress 32/32, regress-r223 33/33, first-time journey 33/33, payroll coverage 32/32, payroll journey 20/20, create-again 4/4, R157 21, R145 45, R166 10, R172 16, R183 5, R200 2; full gate run on this zip separately. IONOS/host acceptance still open. Previous: '+str(d.get('testStatus','')))
    d['fileManifest']['entries']=len(files)
    json.dump(d,open(name,'w'),indent=2,ensure_ascii=False);open(name,'a').write('\n')
open('FILE-MANIFEST.sha256','w').write(''.join(f'{hashlib.sha256(open(f,"rb").read()).hexdigest()}  {f}\n' for f in files))
print('entries',len(files),'changed',len(r224Files))
