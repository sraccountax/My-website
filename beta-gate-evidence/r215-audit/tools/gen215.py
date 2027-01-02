# R215 (audit fixes, on R214): update the release manifests and rewrite FILE-MANIFEST.sha256. Run from the package root; argv[1] = extracted R210 package.
import json,os,hashlib,datetime,re,sys,filecmp
TOKEN='5990-r215-audit';PKG='Tegh-5_9_9-Build-5990-Schema-46-R215-Audit';R8=sys.argv[1]
now=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
checks={n:open(n).read() for n in ['app.html','.htaccess','assets/tegh-gate-v5990.js','assets/tegh-preflight-v5990.js']}
for n,t in checks.items():assert TOKEN in t,(n,'release token missing')
stale=sorted(set(re.findall(r'/assets/[^"?]+\.(?:css|js)\?v=([^"]+)"',checks['app.html']))-{TOKEN});assert not stale,stale
files=sorted(os.path.relpath(os.path.join(d,f),'.') for d,_,fs in os.walk('.') for f in fs if not d.startswith('./.git') and f!='FILE-MANIFEST.sha256')
changed=[f for f in files if not os.path.exists(os.path.join(R8,f)) or not filecmp.cmp(f,os.path.join(R8,f),shallow=False)]
r215Files=sorted(set(changed)|{'RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json','FILE-MANIFEST.sha256'})
for name in ['RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json']:
    d=json.load(open(name));assert d['release']=='R214',(name,d['release'])
    d['r215Files']=r215Files;d['r215CacheToken']=TOKEN;d['r215Migration']='One index on journal_lines.txn_currency added on first use; schema stays 46.'
    d['release']='R215';d['package']=PKG;d['packageFile']=PKG+'.zip';d['cacheToken']=TOKEN;d['generatedAt']=now
    d['revision']='R215 on R214: full-application audit; cash-basis posting check, payroll scope on public pages, four query fixes, Company Feed accessibility and contrast fixes. '+str(d.get('revision',''))
    d['testStatus']=('R215: audit probes (security, XSS, invariants on 152 companies, performance, accessibility) and suite 85-r215 4/4. Full gate run separately. IONOS/host acceptance still open. Previous: '+str(d.get('testStatus','')))
    d['fileManifest']['entries']=len(files)
    json.dump(d,open(name,'w'),indent=2,ensure_ascii=False);open(name,'a').write('\n')
open('FILE-MANIFEST.sha256','w').write(''.join(f'{hashlib.sha256(open(f,"rb").read()).hexdigest()}  {f}\n' for f in files))
print('entries',len(files),'changed',len(r215Files))
