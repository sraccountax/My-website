# R204 (corrected R203): update the three release manifests in place (R203's are the input) and rewrite
# FILE-MANIFEST.sha256 over every packaged file. Run from the package root.
import json,os,hashlib,datetime,re,subprocess
TOKEN='5990-r204-audit-fixes';PKG='Tegh-5_9_9-Build-5990-Schema-46-R204-Audit-Fixes'
now=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
checks={n:open(n).read() for n in ['app.html','.htaccess','assets/tegh-gate-v5990.js','assets/tegh-preflight-v5990.js']}
for n,t in checks.items():assert TOKEN in t,(n,'release token missing')
stale=sorted(set(re.findall(r'/assets/[^"?]+\.(?:css|js)\?v=([^"]+)"',checks['app.html']))-{TOKEN});assert not stale,stale
files=sorted(os.path.relpath(os.path.join(d,f),'.') for d,_,fs in os.walk('.') for f in fs if not d.startswith('./.git') and f!='FILE-MANIFEST.sha256')
changed=subprocess.check_output(['git','diff','--name-only','HEAD','--','.'],text=True).split()+subprocess.check_output(['git','ls-files','--others','--exclude-standard'],text=True).split()
r204Files=sorted(set(changed)|{'RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json','FILE-MANIFEST.sha256'})
for name in ['RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json']:
    d=json.load(open(name));assert d['release']=='R203',(name,d['release'])
    out={}
    for k,v in d.items():
        if k=='r201Files':
            out['r204Files']=r204Files;out['r204CacheToken']=TOKEN;out['r204Migration']='None. Schema stays 46.'
            out['r203CacheToken']=d.get('cacheToken')
        out[k]=v
    out['release']='R204';out['package']=PKG;out['packageFile']=PKG+'.zip';out['cacheToken']=TOKEN;out['generatedAt']=now
    out['revision']='R204 corrected R203 (audit): strict CSV reading for every import, Graphite and Copper / Carbon Dark applied across the signed-in app, field borders and the dark import drop zone, and Carbon Dark contrast on copper fills. '+str(d['revision'])
    out['testStatus']=('R204: R203 audit probes and the full gate on the local HTTPS gate host (full gate on R204 before the F-08 contrast fix; theme-affected suites and a 4-look contrast scan after it); see R204-CHANGES.md and the audit report. '
                       'IONOS/host acceptance still open. Previous: '+str(d['testStatus']))
    out['fileManifest']['entries']=len(files)
    json.dump(out,open(name,'w'),indent=2,ensure_ascii=False);open(name,'a').write('\n')
open('FILE-MANIFEST.sha256','w').write(''.join(f'{hashlib.sha256(open(f,"rb").read()).hexdigest()}  {f}\n' for f in files))
print('entries',len(files),'changed',r204Files)
