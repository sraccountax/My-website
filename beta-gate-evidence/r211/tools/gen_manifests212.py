# R212 (ledger currency fields and report currency columns, on R210): update the release manifests and rewrite FILE-MANIFEST.sha256. Run from the package root; argv[1] = extracted R210 package.
import json,os,hashlib,datetime,re,sys,filecmp
TOKEN='5990-r212-reports';PKG='Tegh-5_9_9-Build-5990-Schema-46-R212-Reports';R8=sys.argv[1]
now=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
checks={n:open(n).read() for n in ['app.html','.htaccess','assets/tegh-gate-v5990.js','assets/tegh-preflight-v5990.js']}
for n,t in checks.items():assert TOKEN in t,(n,'release token missing')
stale=sorted(set(re.findall(r'/assets/[^"?]+\.(?:css|js)\?v=([^"]+)"',checks['app.html']))-{TOKEN});assert not stale,stale
files=sorted(os.path.relpath(os.path.join(d,f),'.') for d,_,fs in os.walk('.') for f in fs if not d.startswith('./.git') and f!='FILE-MANIFEST.sha256')
changed=[f for f in files if not os.path.exists(os.path.join(R8,f)) or not filecmp.cmp(f,os.path.join(R8,f),shallow=False)]
r212Files=sorted(set(changed)|{'RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json','FILE-MANIFEST.sha256'})
for name in ['RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json']:
    d=json.load(open(name));assert d['release']=='R210',(name,d['release'])
    d['r212Files']=r212Files;d['r212CacheToken']=TOKEN;d['r212Migration']='journal_lines gains four nullable txn_* columns on first use; schema stays 46.'
    d['release']='R212';d['package']=PKG;d['packageFile']=PKG+'.zip';d['cacheToken']=TOKEN;d['generatedAt']=now
    d['revision']='R212 on R210: ledger lines record transaction currency, rate and amount (R211, with back-fill); currency columns in ledger, Day Book, registers, expense, bank and ageing reports; Report Builder for everyone with currency fields; India API routing and GL account currency fixes.'+str(d.get('revision',''))
    d['testStatus']=('R212: suites 81-r211 8/8 and 82-r212 10/10; R181, R182, R184, R199 rerun; screens checked. Full gate run separately. IONOS/host acceptance still open. Previous: '+str(d.get('testStatus','')))
    d['fileManifest']['entries']=len(files)
    json.dump(d,open(name,'w'),indent=2,ensure_ascii=False);open(name,'a').write('\n')
open('FILE-MANIFEST.sha256','w').write(''.join(f'{hashlib.sha256(open(f,"rb").read()).hexdigest()}  {f}\n' for f in files))
print('entries',len(files),'changed',len(r212Files))
