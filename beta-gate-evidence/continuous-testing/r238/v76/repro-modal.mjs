// V-76 repro: upload a synthetic Business Account PDF through Banking > Upload Statement; watch for the R211 base module and
// for the current app being replaced. All non-GET API calls are blocked (nothing is imported).
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { openItem } from '/srv/gate/t/open-item.mjs';
const B='https://gate.test:8445',[cid,pdf]=process.argv.slice(2);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const p=await (await b.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true})).newPage();
const blocked=[];await p.route('**/api/**',r=>{if(r.request().method()!=='GET'&&!/auth|mfa|session|telemetry|incident|startup|preferences|activity|native-agent/.test(r.request().url())){blocked.push(r.request().url().replace(B,''));return r.fulfill({status:403,body:'{}'})}return r.continue()});
const loaded=[];p.on('request',r=>{if(/index-BsxPiq85|StatementImport/.test(r.url()))loaded.push(r.url().replace(B,''))});
const errs=[];p.on('pageerror',e=>errs.push('pageerror '+e.message.slice(0,200)));p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.type()+' '+m.text().slice(0,200))});
await p.goto(B+'/app.html');await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});
await p.evaluate(id=>{localStorage.setItem('sr-accountax-company',id);localStorage.setItem('sr-accountax-companies',JSON.stringify([id]))},cid);
await p.goto(B+'/app.html');await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await p.waitForTimeout(2500);
await openItem(p,'Banking','Upload Statement');const f=p.locator('[data-converter-form]').last();await f.waitFor({timeout:20000});
const snap=()=>p.evaluate(()=>({converter:document.querySelectorAll('[data-converter-form]').length,srp:document.querySelectorAll('.srp-page').length,page:document.querySelector('main.content')?.dataset.page,heading:(document.querySelector('main.content h1,main.content h2')?.innerText||'').slice(0,60),sidebarItems:document.querySelectorAll('.sidebar a,.sidebar button').length}));
const before=await snap();
const opts=await f.locator('select[name=bankAccountId] option').evaluateAll(o=>o.map(x=>x.value).filter(Boolean));if(opts[0])await f.locator('select[name=bankAccountId]').selectOption(opts[0]);
await f.locator('input[type=file]').setInputFiles(pdf);await f.locator('button[type=submit]').click();
await p.waitForTimeout(8000);const after=await snap();
console.log(JSON.stringify({before,after,loaded,blocked,errs:errs.slice(0,5),notice:(await p.evaluate(()=>{const f=[...document.querySelectorAll('[data-converter-form]')].pop();const m=document.querySelector('.tegh-converter-panel');return m?m.innerText:'(no converter window)'})).slice(-700)},null,1));
await p.screenshot({path:process.argv[5]||'/dev/null'}).catch(()=>{});await b.close();
