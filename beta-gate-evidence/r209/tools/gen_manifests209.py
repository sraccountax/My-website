# R209 (sidebar + no green, on R208): update the release manifests and rewrite FILE-MANIFEST.sha256. Run from the package root; argv[1] = extracted R208 package.
import json,os,hashlib,datetime,re,sys,filecmp
TOKEN='5990-r209-theme';PKG='Tegh-5_9_9-Build-5990-Schema-46-R209-Theme';R8=sys.argv[1]
now=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
checks={n:open(n).read() for n in ['app.html','.htaccess','assets/tegh-gate-v5990.js','assets/tegh-preflight-v5990.js']}
for n,t in checks.items():assert TOKEN in t,(n,'release token missing')
stale=sorted(set(re.findall(r'/assets/[^"?]+\.(?:css|js)\?v=([^"]+)"',checks['app.html']))-{TOKEN});assert not stale,stale
files=sorted(os.path.relpath(os.path.join(d,f),'.') for d,_,fs in os.walk('.') for f in fs if not d.startswith('./.git') and f!='FILE-MANIFEST.sha256')
changed=[f for f in files if not os.path.exists(os.path.join(R8,f)) or not filecmp.cmp(f,os.path.join(R8,f),shallow=False)]
r209Files=sorted(set(changed)|{'RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json','FILE-MANIFEST.sha256'})
for name in ['RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json']:
    d=json.load(open(name));assert d['release']=='R208',(name,d['release'])
    d['r209Files']=r209Files;d['r209CacheToken']=TOKEN;d['r209Migration']='None. Schema stays 46.'
    d['release']='R209';d['package']=PKG;d['packageFile']=PKG+'.zip';d['cacheToken']=TOKEN;d['generatedAt']=now
    d['revision']='R209 on R208: sidebar (single current item, phone drawer matches the rail, icons, header), no green in any mode (status greens to copper/neutral; emails, print, step-up dialog and default template colour). '+str(d.get('revision',''))
    d['testStatus']=('R209: 29 screens in Light, Dark, System-light and System-dark at 1440 and 390 px with green/teal, grey-green, contrast, island and button checks; sidebar states reviewed; theme UI suites rerun. IONOS/host acceptance still open. Previous: '+str(d.get('testStatus','')))
    d['fileManifest']['entries']=len(files)
    json.dump(d,open(name,'w'),indent=2,ensure_ascii=False);open(name,'a').write('\n')
open('FILE-MANIFEST.sha256','w').write(''.join(f'{hashlib.sha256(open(f,"rb").read()).hexdigest()}  {f}\n' for f in files))
print('entries',len(files),'changed',len(r209Files))
