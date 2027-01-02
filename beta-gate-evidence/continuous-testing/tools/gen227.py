# R227 (architecture P1, on R226): update the release manifests and rewrite FILE-MANIFEST.sha256. Run from the package root; argv[1] = extracted R226 package.
import json,os,hashlib,datetime,re,sys,filecmp
TOKEN='5990-r227-p1';PKG='Tegh-5_9_9-Build-5990-Schema-46-R227-Architecture-P1';R8=sys.argv[1]
now=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
checks={n:open(n).read() for n in ['app.html','.htaccess','assets/tegh-gate-v5990.js','assets/tegh-preflight-v5990.js']}
for n,t in checks.items():assert TOKEN in t,(n,'release token missing')
stale=sorted(set(re.findall(r'/assets/[^"?]+\.(?:css|js)\?v=([^"]+)"',checks['app.html']))-{TOKEN});assert not stale,stale
files=sorted(os.path.relpath(os.path.join(d,f),'.') for d,_,fs in os.walk('.') for f in fs if not d.startswith('./.git') and f!='FILE-MANIFEST.sha256')
changed=[f for f in files if not os.path.exists(os.path.join(R8,f)) or not filecmp.cmp(f,os.path.join(R8,f),shallow=False)]
r227Files=sorted(set(changed)|{'RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json','FILE-MANIFEST.sha256'})
for name in ['RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json']:
    d=json.load(open(name));assert d['release']=='R226',(name,d['release'])
    d['r227Files']=r227Files;d['r227CacheToken']=TOKEN;d['r227Migration']='None. Schema stays 46; no data changes. One browser file (the portal) plus the release token.'
    d['release']='R227';d['package']=PKG;d['packageFile']=PKG+'.zip';d['cacheToken']=TOKEN;d['generatedAt']=now
    d['revision']='R227 on R226: architecture split phase P1 (see R227-CHANGES.md): menu items and routes are registered by their own area (registries); no change in behaviour. '
    d['testStatus']=('R227: '+open(os.environ['R227_STATUS']).read().strip()+' Previous: '+str(d.get('testStatus','')))
    d['fileManifest']['entries']=len(files)
    json.dump(d,open(name,'w'),indent=2,ensure_ascii=False);open(name,'a').write('\n')
open('FILE-MANIFEST.sha256','w').write(''.join(f'{hashlib.sha256(open(f,"rb").read()).hexdigest()}  {f}\n' for f in files))
print('entries',len(files),'changed',len(r227Files))
