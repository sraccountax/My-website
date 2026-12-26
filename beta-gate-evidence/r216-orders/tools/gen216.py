# R216 (sales and purchase orders, on R215): update the release manifests and rewrite FILE-MANIFEST.sha256. Run from the package root; argv[1] = extracted R210 package.
import json,os,hashlib,datetime,re,sys,filecmp
TOKEN='5990-r216-orders';PKG='Tegh-5_9_9-Build-5990-Schema-46-R216-Orders';R8=sys.argv[1]
now=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
checks={n:open(n).read() for n in ['app.html','.htaccess','assets/tegh-gate-v5990.js','assets/tegh-preflight-v5990.js']}
for n,t in checks.items():assert TOKEN in t,(n,'release token missing')
stale=sorted(set(re.findall(r'/assets/[^"?]+\.(?:css|js)\?v=([^"]+)"',checks['app.html']))-{TOKEN});assert not stale,stale
files=sorted(os.path.relpath(os.path.join(d,f),'.') for d,_,fs in os.walk('.') for f in fs if not d.startswith('./.git') and f!='FILE-MANIFEST.sha256')
changed=[f for f in files if not os.path.exists(os.path.join(R8,f)) or not filecmp.cmp(f,os.path.join(R8,f),shallow=False)]
r216Files=sorted(set(changed)|{'RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json','FILE-MANIFEST.sha256'})
for name in ['RELEASE-MANIFEST.json','PACKAGE-MANIFEST.json','tegh-build.json']:
    d=json.load(open(name));assert d['release']=='R215',(name,d['release'])
    d['r216Files']=r216Files;d['r216CacheToken']=TOKEN;d['r216Migration']='Six order tables (trade_orders, trade_order_lines, trade_order_events, trade_order_event_lines, trade_order_links, trade_order_sequences) created on first use; schema stays 46. Three accounts (2150, 1410, 6030) created on first use per company.'
    d['release']='R216';d['package']=PKG;d['packageFile']=PKG+'.zip';d['cacheToken']=TOKEN;d['generatedAt']=now
    d['revision']='R216 on R215: sales orders and purchase orders in Receivables and Payables, with receipts, deliveries, invoices and vendor invoices from orders, and their postings. '+str(d.get('revision',''))
    d['testStatus']=('R216: suites 86-r216 19/19 (hand-calculated postings) and 87-r216ui 8/8 (browser, light/dark, 390 px, axe). Full gate run separately. IONOS/host acceptance still open. Previous: '+str(d.get('testStatus','')))
    d['fileManifest']['entries']=len(files)
    json.dump(d,open(name,'w'),indent=2,ensure_ascii=False);open(name,'a').write('\n')
open('FILE-MANIFEST.sha256','w').write(''.join(f'{hashlib.sha256(open(f,"rb").read()).hexdigest()}  {f}\n' for f in files))
print('entries',len(files),'changed',len(r216Files))
