# R213 (one document model, on R212): update the release manifests and rewrite FILE-MANIFEST.sha256. Run from the package root; argv[1] = extracted R210 package.
import json,os,hashlib,datetime,re,sys,filecmp
TOKEN='5990-r213-documents';PKG='Tegh-5_9_9-Build-5990-Schema-46-R213-Documents';R8=sys.argv[1]
now=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
checks={n:open(n).read() for n in ['app.html','.htaccess','assets/tegh-gate-v5990.js','assets/tegh-preflight-v5990.js']}
for n,t in checks.items():assert TOKEN in t,(n,'release token missing')
stale=sorted(set(re.findall(r'/assets/[^"?]+\.(?:css|js)\?v=([^"]+)"',checks['app.html']))-{TOKEN});assert not stale,stale
files=sorted(os.path.relpath(os.path.join(d,f),'.') for d,_,fs in os.walk('.') for f in fs if not d.startswith('./.git') and f!='FILE-MANIFEST.sha256')
changed=[f for f in files if not os.path.exists(os.path.join(R8,f)) or not filecmp.cmp(f,os.path.join(R8,f),shallow=False)]
r213Files=sorted(set(changed)|{'RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json','FILE-MANIFEST.sha256'})
for name in ['RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json']:
    d=json.load(open(name));assert d['release']=='R212',(name,d['release'])
    d['r213Files']=r213Files;d['r213CacheToken']=TOKEN;d['r213Migration']='No schema change; schema stays 46.'
    d['release']='R213';d['package']=PKG;d['packageFile']=PKG+'.zip';d['cacheToken']=TOKEN;d['generatedAt']=now
    d['revision']='R213 on R212: one document reader for sales and purchases; Sales & Purchase Document Register with a posting check; documents API; Report Builder documents source and currency-subtotal fix; dark-mode document view fix; marketing screenshots recaptured. '+str(d.get('revision',''))
    d['testStatus']=('R213: suite 83-r213 7/7; 82-r212 and 58-r184 rerun. Full gate run separately. IONOS/host acceptance still open. Previous: '+str(d.get('testStatus','')))
    d['fileManifest']['entries']=len(files)
    json.dump(d,open(name,'w'),indent=2,ensure_ascii=False);open(name,'a').write('\n')
open('FILE-MANIFEST.sha256','w').write(''.join(f'{hashlib.sha256(open(f,"rb").read()).hexdigest()}  {f}\n' for f in files))
print('entries',len(files),'changed',len(r213Files))
