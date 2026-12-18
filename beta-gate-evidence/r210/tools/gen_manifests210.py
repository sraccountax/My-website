# R210 (country per company, currencies, public site, on R209): update the release manifests and rewrite FILE-MANIFEST.sha256. Run from the package root; argv[1] = extracted R209 package.
import json,os,hashlib,datetime,re,sys,filecmp
TOKEN='5990-r210-country';PKG='Tegh-5_9_9-Build-5990-Schema-46-R210-Country';R8=sys.argv[1]
now=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
checks={n:open(n).read() for n in ['app.html','.htaccess','assets/tegh-gate-v5990.js','assets/tegh-preflight-v5990.js']}
for n,t in checks.items():assert TOKEN in t,(n,'release token missing')
stale=sorted(set(re.findall(r'/assets/[^"?]+\.(?:css|js)\?v=([^"]+)"',checks['app.html']))-{TOKEN});assert not stale,stale
files=sorted(os.path.relpath(os.path.join(d,f),'.') for d,_,fs in os.walk('.') for f in fs if not d.startswith('./.git') and f!='FILE-MANIFEST.sha256')
changed=[f for f in files if not os.path.exists(os.path.join(R8,f)) or not filecmp.cmp(f,os.path.join(R8,f),shallow=False)]
r210Files=sorted(set(changed)|{'RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json','FILE-MANIFEST.sha256'})
for name in ['RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json']:
    d=json.load(open(name));assert d['release']=='R209',(name,d['release'])
    d['r210Files']=r210Files;d['r210CacheToken']=TOKEN;d['r210Migration']='None. Schema stays 46.'
    d['release']='R210';d['package']=PKG;d['packageFile']=PKG+'.zip';d['cacheToken']=TOKEN;d['generatedAt']=now
    d['revision']='R210 on R209: country per company (no sign-in edition), India/other-country set-up at company creation, home currency locked, transaction currency remove and rate delete, public pages in Graphite & Copper light/dark with new captures, copper favicon.'+str(d.get('revision',''))
    d['testStatus']=('R210: new 80-r210 suite 10/10; India IN-1..IN-7, R181, R196, R198, R199, R200 rerun (only IN2-06 and IN2 UI-01 fail, as on R209); page probe clean; 22 public pages in light/dark at 1440/390. IONOS/host acceptance still open. Previous: '+str(d.get('testStatus','')))
    d['fileManifest']['entries']=len(files)
    json.dump(d,open(name,'w'),indent=2,ensure_ascii=False);open(name,'a').write('\n')
open('FILE-MANIFEST.sha256','w').write(''.join(f'{hashlib.sha256(open(f,"rb").read()).hexdigest()}  {f}\n' for f in files))
print('entries',len(files),'changed',len(r210Files))
