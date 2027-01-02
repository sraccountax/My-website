# R208 (theme corrections on R207): update the three release manifests in place and rewrite FILE-MANIFEST.sha256. Run from the package root.
import json,os,hashlib,datetime,re,subprocess
TOKEN='5990-r208-theme';PKG='Tegh-5_9_9-Build-5990-Schema-46-R208-Theme'
now=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
checks={n:open(n).read() for n in ['app.html','.htaccess','assets/tegh-gate-v5990.js','assets/tegh-preflight-v5990.js']}
for n,t in checks.items():assert TOKEN in t,(n,'release token missing')
stale=sorted(set(re.findall(r'/assets/[^"?]+\.(?:css|js)\?v=([^"]+)"',checks['app.html']))-{TOKEN});assert not stale,stale
files=sorted(os.path.relpath(os.path.join(d,f),'.') for d,_,fs in os.walk('.') for f in fs if not d.startswith('./.git') and f!='FILE-MANIFEST.sha256')
changed=subprocess.check_output(['git','diff','--name-only','HEAD','--','.'],text=True).split()+subprocess.check_output(['git','ls-files','--others','--exclude-standard'],text=True).split()
r208Files=sorted(set(changed)|{'RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json','FILE-MANIFEST.sha256'})
for name in ['RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json']:
    d=json.load(open(name));assert d['release']=='R207',(name,d['release'])
    d['r208Files']=r208Files;d['r208CacheToken']=TOKEN;d['r208Migration']='None. Schema stays 46.'
    d['release']='R208';d['package']=PKG;d['packageFile']=PKG+'.zip';d['cacheToken']=TOKEN;d['generatedAt']=now
    d['revision']='R208 theme corrections on R207: one primary-button style, consistent accents in light and dark, deeper Carbon Dark copper, remaining teal/mint removed, dark-mode light panels fixed, logo and appearance previews redone. '+str(d.get('revision',''))
    d['testStatus']=('R208: 29 screens in Light, Dark, System-light and System-dark at 1440 and 390 px on the local HTTPS gate host (contrast, leftover teal, light/dark islands, button style, overflow); theme UI suites rerun. IONOS/host acceptance still open. Previous: '+str(d.get('testStatus','')))
    d['fileManifest']['entries']=len(files)
    json.dump(d,open(name,'w'),indent=2,ensure_ascii=False);open(name,'a').write('\n')
open('FILE-MANIFEST.sha256','w').write(''.join(f'{hashlib.sha256(open(f,"rb").read()).hexdigest()}  {f}\n' for f in files))
print('entries',len(files),'changed',len(r208Files))
