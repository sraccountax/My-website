// R203 audit (browser): company per tab, file selection and stale previews, malformed CSV end to end, role-filtered
// picker, and the Graphite and Copper / Carbon Dark appearance on desktop and phone. Synthetic data only.
import {S, sql, rec, save} from './lib.mjs';
import fs from 'fs';
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
const A='R203-UI', tag=Date.now().toString(36), SHOTS='/srv/gate/ev/shots/', PW=process.env.GATE_OWNER_PW, REL=process.env.R203_REL||'in';
const t=async(id,title,fn)=>{try{const r=await fn();rec(id,A,title,r.ok?'PASS':'FAIL',r.info);}catch(e){rec(id,A,title,'FAIL',String(e.stack||e).slice(0,500))}};
const co=n=>sql(`SELECT c.id FROM companies c JOIN company_members m ON m.company_id=c.id JOIN users u ON u.id=m.user_id WHERE u.email='owner@gate.test' AND c.name='${n}' LIMIT 1`);
const ON=co('Gate Test ON Corp'), BC=sql(`SELECT c.id FROM companies c JOIN company_members m ON m.company_id=c.id JOIN users u ON u.id=m.user_id WHERE u.email='owner@gate.test' AND c.id<>'${ON}' AND c.name LIKE '%BC%' LIMIT 1`);
const dir='/srv/gate/t/r203/files';fs.mkdirSync(dir,{recursive:true});
const browser=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const login=async(p,email=('owner@gate.test'))=>{await p.goto('https://gate.test/app.html');await p.waitForSelector('#sr-login-form');await p.fill('#sr-login-form input[name=email]',email);await p.fill('#sr-login-form input[name=password]',PW);await p.click('#sr-login-form button[type=submit]');await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await p.waitForTimeout(1500)};
const newCtx=async(w=1440,h=900,seed=ON)=>{const mobile=w<800;const ctx=await browser.newContext({viewport:{width:w,height:h},isMobile:mobile,hasTouch:mobile,ignoreHTTPSErrors:true});
  await ctx.addInitScript(id=>{try{if(!localStorage.getItem('r203-seeded')){localStorage.setItem('sr-accountax-company',id);localStorage.setItem('sr-accountax-companies',JSON.stringify([id]));localStorage.setItem('r203-seeded','1')}}catch{}},seed);
  await ctx.route(/clarity\.ms|challenges\.cloudflare|googleapis|gstatic|bing\.com/,r=>r.abort());return ctx};
const watch=p=>{const errs=[],cos=[];p.on('pageerror',e=>errs.push(e.message.slice(0,160)));p.on('request',r=>{if(/\/api\//.test(r.url())){const h=r.headers()['x-company-id'];if(h)cos.push(h)}});return {errs,cos}};
const lastPreview=()=>sql(`SELECT CONCAT(company_id,'|',filename,'|',JSON_LENGTH(rows_json),'|',LEFT(rows_json,400)) FROM data_import_previews ORDER BY created_at DESC, id DESC LIMIT 1`);
const fresh=async p=>{await p.goto('https://gate.test/app.html');await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await p.waitForTimeout(900)};
const validateIn=async(p,type,files)=>{await fresh(p);await p.evaluate(t=>TeghPortal.openDataImport(t),type);await p.waitForSelector('[data-import-form]',{timeout:30000});
  for(const f of files){await p.setInputFiles('[data-import-file]',f);} await p.click('[data-import-form] button[type=submit]');};

if(!process.env.ONLY_LOOK){
await t('TAB-01','Two tabs, two companies: tab B switches to another company; tab A keeps its company for its next requests and its next write (an import preview), and after a refresh',async()=>{
  const ctx=await newCtx();const a=await ctx.newPage();const wa=watch(a);await login(a);
  const b=await ctx.newPage();const wb=watch(b);await b.goto('https://gate.test/app.html');await b.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});
  await b.evaluate(id=>{localStorage.setItem('sr-accountax-company',id);localStorage.setItem('sr-accountax-companies',JSON.stringify([id]))},BC);await b.reload();await b.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await b.waitForTimeout(1200);
  const bCo=await b.evaluate(()=>localStorage.getItem('sr-accountax-company'));
  wa.cos.length=0;
  const csvf=dir+`/tab-${tag}.csv`;fs.writeFileSync(csvf,`Customer Name,Email,Country,Province\nR203 Tab ${tag},t@example.invalid,Canada,ON\n`);
  await validateIn(a,'customers',[csvf]);await a.waitForSelector('[data-review-import-rows]',{timeout:30000});
  const aWrite=lastPreview().split('|')[0];const aCos=[...new Set(wa.cos)];
  await a.reload();await a.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await a.waitForTimeout(1000);
  const aAfter=await a.evaluate(()=>localStorage.getItem('sr-accountax-company'));
  const c=await ctx.newPage();await c.goto('https://gate.test/app.html');await c.waitForFunction(()=>window.TeghPortal,null,{timeout:60000});const cCo=await c.evaluate(()=>localStorage.getItem('sr-accountax-company'));
  await ctx.close();
  return {ok:bCo===BC&&aWrite===ON&&aCos.length===1&&aCos[0]===ON&&aAfter===ON&&!wa.errs.length,info:JSON.stringify({ON:ON.slice(-6),BC:BC.slice(-6),tabB:bCo?.slice(-6),tabAHeaders:aCos.map(x=>x.slice(-6)),tabAWrite:aWrite.slice(-6),tabAAfterRefresh:aAfter?.slice(-6),newTabDefault:cCo?.slice(-6),errs:wa.errs})};
});

const ctx=await newCtx();const p=await ctx.newPage();const w=watch(p);await login(p);
await t('CSV-01','Malformed CSV end to end: two product rows that each contain an inch mark (5") must not merge into one record',async()=>{
  const f=dir+`/inch-${tag}.csv`;fs.writeFileSync(f,`Item Code,Name,Type,Sales Price,Income GL Code\nP-${tag},Pipe 5" ${tag},Product,12.00,4000\nB-${tag},Bolt 3" ${tag},Product,1.00,4000\n`);
  await validateIn(p,'products_services',[f]);await p.waitForTimeout(4000);
  const toast=await p.evaluate(()=>[...document.querySelectorAll('.srp-toast,[role=alert],[role=status]')].map(e=>e.textContent.trim()).join(' | ').slice(0,300));
  const prev=lastPreview();const isThis=prev.includes(`inch-${tag}`);const n=isThis?Number(prev.split('|')[2]):0;
  const names=isThis?[0,1].map(i=>sql(`SELECT JSON_UNQUOTE(JSON_EXTRACT(rows_json,'$[${i}].name')) FROM data_import_previews WHERE filename='inch-${tag}.csv' LIMIT 1`)).filter(x=>x&&x!=='NULL'):[];
  await p.screenshot({path:SHOTS+`r203-${REL}-csv-inch.png`});
  // Either both rows arrive intact (2 records, names keep the inch mark), or the file is refused with a message.
  const ok=(isThis&&n===2&&names.every(x=>/"/.test(x)))||(!isThis&&/quot/i.test(toast));
  return {ok,info:JSON.stringify({previewStored:isThis,rows:n,names,toast})};
});
await t('CSV-02','Malformed CSV: an unclosed quote is refused with a correction message and no preview is stored',async()=>{
  const f=dir+`/open-${tag}.csv`;fs.writeFileSync(f,`Customer Name,Email\n"Acme ${tag},a@example.invalid\nBeta ${tag},b@example.invalid\n`);
  const before=sql(`SELECT COUNT(*) FROM data_import_previews WHERE filename='open-${tag}.csv'`);
  await validateIn(p,'customers',[f]);await p.waitForTimeout(3000);
  const toast=await p.evaluate(()=>document.body.innerText.match(/[^\n]*quot[^\n]*/i)?.[0]||'');
  const after=sql(`SELECT COUNT(*) FROM data_import_previews WHERE filename='open-${tag}.csv'`);
  return {ok:before===after&&/quotation mark/i.test(toast),info:JSON.stringify({stored:after,message:toast.slice(0,200)})};
});
await t('SEL-01','Stale selection: choose a large file, then at once a small one, and validate: the preview is of the second file only',async()=>{
  const big=dir+`/big-${tag}.csv`,small=dir+`/small-${tag}.csv`;
  let s='Customer Name,Email,Country,Province\n';let i=0;while(s.length<4.6*1024*1024){s+=`Big Co ${tag} ${i++},b${i}@example.invalid,Canada,ON\n`}fs.writeFileSync(big,s);
  fs.writeFileSync(small,`Customer Name,Email,Country,Province\nSmall Co ${tag},s@example.invalid,Canada,ON\n`);
  await fresh(p);await p.evaluate(()=>TeghPortal.openDataImport('customers'));await p.waitForSelector('[data-import-form]');
  await p.setInputFiles('[data-import-file]',big);await p.setInputFiles('[data-import-file]',small);
  const shown=await p.textContent('[data-file-name]');await p.click('[data-import-form] button[type=submit]');await p.waitForSelector('[data-review-import-rows]',{timeout:60000});await p.waitForTimeout(800);
  const prev=lastPreview().split('|');const summaryRows=await p.evaluate(()=>document.querySelector('.srp-import-summary-cards article b')?.textContent);
  return {ok:prev[1]===`small-${tag}.csv`&&prev[2]==='1'&&summaryRows==='1',info:JSON.stringify({nameShown:shown,previewFile:prev[1],rows:prev[2],summaryRows})};
});
await t('SEL-02','A file over 5 MB after a valid one clears the selection: Validate does not send the earlier file',async()=>{
  const ok1=dir+`/ok-${tag}.csv`,huge=dir+`/huge-${tag}.csv`;fs.writeFileSync(ok1,`Customer Name,Email\nKeep Out ${tag},k@example.invalid\n`);fs.writeFileSync(huge,'Customer Name\n'+'x'.repeat(5.3*1024*1024));
  await fresh(p);await p.evaluate(()=>TeghPortal.openDataImport('customers'));await p.waitForSelector('[data-import-form]');
  await p.setInputFiles('[data-import-file]',ok1);await p.waitForTimeout(500);await p.setInputFiles('[data-import-file]',huge);await p.waitForTimeout(500);
  const shown=await p.textContent('[data-file-name]');await p.click('[data-import-form] button[type=submit]');await p.waitForTimeout(2500);
  const stored=sql(`SELECT COUNT(*) FROM data_import_previews WHERE filename='ok-${tag}.csv'`);
  return {ok:stored==='0'&&/No file/i.test(shown),info:JSON.stringify({nameShown:shown,earlierFileValidated:stored})};
});
await t('SEL-03','Switching import type while a validation is running discards the late result (no stale preview on the new type)',async()=>{
  const big=dir+`/big-${tag}.csv`;await fresh(p);await p.evaluate(()=>TeghPortal.openDataImport('customers'));await p.waitForSelector('[data-import-form]');
  await p.setInputFiles('[data-import-file]',big);await p.click('[data-import-form] button[type=submit]');await p.waitForTimeout(150);
  await p.evaluate(()=>document.querySelector('[data-import-type="vendors"]').click());await p.waitForTimeout(8000);
  const state=await p.evaluate(()=>({selected:document.querySelector('.srp-import-type-card.selected')?.dataset.importType,summary:!!document.querySelector('.srp-import-review'),title:document.querySelector('[data-import-workbench] h2')?.textContent}));
  return {ok:state.selected==='vendors'&&!state.summary,info:JSON.stringify(state)};
});
await t('CSV-03','Journal Entry import reads CSV with the same strict rules: an inch mark in a memo keeps each journal line separate; an unclosed quote is refused',async()=>{
  await fresh(p);await p.evaluate(()=>TeghPortal.openManualJournals(null,'bulk'));await p.waitForTimeout(2500);
  const input=await p.$('input[type=file]');if(!input)return {ok:false,info:'no journal file input'};
  const f=dir+`/je-${tag}.csv`;fs.writeFileSync(f,`Journal ID,Date,Account Code,Memo,Debit,Credit\nJE-${tag},2026-09-20,5000,Pipe 5" ${tag},100.00,\nJE-${tag},2026-09-20,1000,Pipe 3" ${tag},,100.00\n`);
  await input.setInputFiles(f);await p.waitForTimeout(600);await p.evaluate(()=>document.querySelector('[data-preview-journals]').click());await p.waitForTimeout(3500);
  const txt=await p.evaluate(()=>document.querySelector('.srp-page-body')?.innerText||'');
  const balancedLine=/Pipe 5"/.test(txt)&&/Pipe 3"/.test(txt)||/1 balanced|balanced/i.test(txt)&&!/not balanced|unbalanced/i.test(txt);
  const g=dir+`/je-open-${tag}.csv`;fs.writeFileSync(g,`Journal ID,Date,Account Code,Memo,Debit,Credit\nJE2-${tag},2026-09-20,5000,"open memo,100.00,\nJE2-${tag},2026-09-20,1000,x,,100.00\n`);
  await fresh(p);await p.evaluate(()=>TeghPortal.openManualJournals(null,'bulk'));await p.waitForTimeout(2500);await (await p.$('input[type=file]')).setInputFiles(g);await p.waitForTimeout(600);await p.evaluate(()=>document.querySelector('[data-preview-journals]').click());await p.waitForTimeout(3000);
  const msg=await p.evaluate(()=>document.body.innerText.match(/[^\n]*quotation mark[^\n]*/i)?.[0]||'');
  await p.screenshot({path:SHOTS+`r203-${REL}-journal-csv.png`});
  return {ok:balancedLine&&/quotation mark/i.test(msg),info:JSON.stringify({bothLinesShown:balancedLine,unclosedMessage:msg.slice(0,160),page:txt.replace(/\s+/g,' ').slice(0,300)})};
});
await ctx.close();

await t('PERM-UI-01','An Editor sent to Data Import at Chart of Accounts (the ledger "Import setup" handoff) lands on a type the role may use; Chart of Accounts and Opening Balances are not offered',async()=>{
  const id=`user_r203ui${tag}`.padEnd(37,'0').slice(0,37),email=`r203-ui-ed-${tag}@gate.test`;
  sql(`CREATE TEMPORARY TABLE uu AS SELECT * FROM users WHERE email='owner@gate.test'; UPDATE uu SET id='${id}', email='${email}'; INSERT INTO users SELECT * FROM uu; INSERT INTO company_members (company_id,user_id,role,status,created_at) VALUES ('${ON}','${id}','editor','active',NOW())`);
  const c2=await newCtx();const q=await c2.newPage();await login(q,email);
  await q.evaluate(()=>TeghPortal.openDataImport('chart_of_accounts'));await q.waitForSelector('[data-import-form]',{timeout:30000});
  const st=await q.evaluate(()=>({selected:document.querySelector('.srp-import-type-card.selected')?.dataset.importType,offered:[...document.querySelectorAll('[data-import-type]')].map(b=>b.dataset.importType)}));
  await c2.close();
  return {ok:st.selected&&st.selected!=='chart_of_accounts'&&!st.offered.includes('chart_of_accounts')&&!st.offered.includes('opening_balances'),info:JSON.stringify(st)};
});

}
// ---------------- Appearance ----------------
// Brand teal as the theme generator defines it: hue 158-200, or a dark green-teal surface. Status greens (paid, income,
// good) sit below 158 and are meant to stay green.
const teal=c=>{const m=c.match(/\d+(\.\d+)?/g);if(!m||m.length<3)return false;const [r,g,b]=m.slice(0,3).map(Number);if(m.length>3&&Number(m[3])<0.05)return false;const mx=Math.max(r,g,b)/255,mn=Math.min(r,g,b)/255,l=(mx+mn)/2,d=mx-mn;if(!d)return false;const s=l>0.5?d/(2-mx-mn):d/(mx+mn);if(s<0.15)return false;let h;const R=r/255,G=g/255,B=b/255;if(mx===G)h=60*((B-R)/d)+120;else if(mx===B)h=60*((R-G)/d)+240;else h=(60*((G-B)/d)+360)%360;return (h>=158&&h<=200)||(l<0.22&&h>=135&&h<=200)};
const audit=async(q)=>q.evaluate((tealSrc)=>{const teal=eval(tealSrc);const out={tealText:[],tealBg:[],lowContrast:[],overflow:document.documentElement.scrollWidth>innerWidth+1};
  const lum=c=>{let m=c.match(/\d+(\.\d+)?/g).map(Number);if(c.startsWith('color('))m=m.map((v,i)=>i<3?v*255:v);const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4};return .2126*f(m[0])+.7152*f(m[1])+.0722*f(m[2])};
  const bgOf=e=>{for(let n=e;n;n=n.parentElement){if(/gradient|url\(/.test(getComputedStyle(n).backgroundImage))return null;const b=getComputedStyle(n).backgroundColor;const m=b.match(/\d+(\.\d+)?/g);if(m&&(m.length<4||Number(m[3])>0.5))return b}return 'rgb(255,255,255)'};
  for(const e of document.querySelectorAll('body *')){if(!e.offsetParent&&getComputedStyle(e).position!=='fixed')continue;const r=e.getBoundingClientRect();if(r.width<2||r.height<2||r.bottom<0||r.top>innerHeight)continue;const cs=getComputedStyle(e);
    const own=[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());
    if(own&&teal(cs.color))out.tealText.push((e.className||e.tagName)+':'+e.textContent.trim().slice(0,20));
    if(teal(cs.backgroundColor))out.tealBg.push((e.className||e.tagName).toString().slice(0,40));
    if(own&&cs.visibility!=='hidden'&&Number(cs.opacity)>0.5&&!e.closest('.srp-toast,[role=status],[role=alert],.toast')){const bg=bgOf(e);if(!bg)continue;const a=lum(cs.color),b=lum(bg);const ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);const big=parseFloat(cs.fontSize)>=24||(parseFloat(cs.fontSize)>=18.6&&Number(cs.fontWeight)>=700);if(ratio<(big?3:4.5))out.lowContrast.push(`${e.textContent.trim().slice(0,24)} ${ratio.toFixed(2)}`)}}
  for(const k of ['tealText','tealBg','lowContrast'])out[k]=[...new Set(out[k])].slice(0,12);return out},teal.toString());
const pref=async(q,theme)=>{await q.evaluate(()=>TeghPortal.openTeghPreferences());await q.waitForSelector('[data-tegh-preferences]');await q.locator(`[data-tegh-preferences] input[name=theme][value=${theme}]`).check({force:true});await q.locator('[data-tegh-preferences] button[type=submit]').first().click();await q.waitForTimeout(1200)};
if(!process.env.SKIP_LOOK)for(const [vw,vh,label] of [[1440,900,'desktop'],[390,844,'phone']]){
  for(const theme of ['light','dark']){
    await t(`LOOK-${label}-${theme}`,`${theme==='light'?'Graphite and Copper':'Carbon Dark'} on ${label} (${vw}px): sign-in, dashboard, Data Import and Invoice Register; no teal left, text contrast AA, no sideways scroll, no page errors`,async()=>{
      const c3=await newCtx(vw,vh);const q=await c3.newPage();const wq=watch(q);
      if(theme==='dark')await c3.addInitScript(()=>{try{localStorage.setItem('tegh-shell-paint-preference-v1',JSON.stringify({theme:'dark'}))}catch{}});
      await q.goto('https://gate.test/app.html');await q.waitForSelector('#sr-login-form');await q.waitForTimeout(600);
      const signin=await audit(q);await q.screenshot({path:SHOTS+`r203-${REL}-${label}-${theme}-signin.png`});
      await login(q);await pref(q,theme);
      const res={signin};
      for(const [name,fn] of [['dashboard',()=>TeghPortal.openDashboard?.()],['import',()=>TeghPortal.openDataImport('customers')],['invoices',()=>TeghPortal.invokeMenuAction('','receivables:customer-invoice-note-register')]]){
        await q.evaluate(fn);await q.waitForTimeout(2500);res[name]=await audit(q);await q.screenshot({path:SHOTS+`r203-${REL}-${label}-${theme}-${name}.png`});}
      const themeAttr=await q.evaluate(()=>document.documentElement.dataset.teghTheme);
      await pref(q,'light');await c3.close();
      const bad=Object.values(res).some(r=>r.overflow||r.tealText.length||r.lowContrast.length);
      return {ok:!bad&&themeAttr===theme&&!wq.errs.length,info:JSON.stringify({themeAttr,errs:wq.errs,...res}).slice(0,1200)};
    });
  }
}
await browser.close();
save(`r203-ui-${REL}.json`);
