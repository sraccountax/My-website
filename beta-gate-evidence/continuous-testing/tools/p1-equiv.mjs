// P1 equivalence: the same menus (module sections and items) and the same page for every route of the old direct table,
// with the R226 portal file (OLD=1, served to the browser) and the P1 file (deployed). Synthetic test server only.
import {sql} from './lib.mjs';import fs from 'fs';
const {chromium}=await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const keys=JSON.parse(fs.readFileSync(process.env.KEYS,'utf8')),cid=process.env.CO,old=process.env.OLD_FILE;
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const ctx=await b.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true});
const sh=Number(process.env.GATE_CLOCK_SHIFT_SECONDS||0)*1000;if(sh>0){await ctx.clock.install({time:Date.now()-sh});await ctx.clock.resume();}
if(process.env.OLD==='1')await ctx.route(/tegh-portal-v5990\.js/,r=>r.fulfill({contentType:'application/javascript',body:fs.readFileSync(old,'utf8')}));
const p=await ctx.newPage();await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/,r=>r.abort());const errs=[];p.on('pageerror',e=>errs.push(String(e.message).slice(0,160)));
await p.goto('https://gate.test/app.html',{waitUntil:'networkidle'});sql('DELETE FROM login_attempts');
await p.evaluate(id=>{localStorage.setItem('sr-accountax-company',id);localStorage.setItem('sr-accountax-companies',JSON.stringify([id]));},cid);
await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await p.waitForTimeout(2500);
const out={menus:{},routes:{}};
out.menus=await p.evaluate(()=>{const r={};for(const m of ['Dashboard','Receivables','Payables','Payroll','Banking','General ledger','Inventory','Advanced accounting','Reports','My account']){try{r[m]=JSON.parse(JSON.stringify(TeghPortal.getModuleNavigationSections(m)))}catch(e){r[m]='error: '+e.message}}return r});
for(const k of keys){await p.evaluate(k=>{history.replaceState({...(history.state||{}),teghRoute:k},'',location.pathname+'#tegh='+encodeURIComponent(k));window.dispatchEvent(new PopStateEvent('popstate',{state:{teghRoute:k}}))},k);await p.waitForTimeout(2200);
  out.routes[k]=await p.evaluate(()=>{const pg=[...document.querySelectorAll('.srp-page')].filter(x=>x.getClientRects().length).pop();const m=document.querySelector('.srp-modal-scrim,.r22-overlay,[role=dialog]');return {page:pg?.dataset.srpPage||'',h1:pg?.querySelector('h1')?.textContent.trim()||'',dialog:m?(m.querySelector('h2,h3')?.textContent.trim()||'dialog'):''}});
  await p.keyboard.press('Escape').catch(()=>{});}
out.errors=errs;fs.writeFileSync(process.env.OUT,JSON.stringify(out,null,1));console.log('routes',Object.keys(out.routes).length,'errors',errs.length);await b.close();
