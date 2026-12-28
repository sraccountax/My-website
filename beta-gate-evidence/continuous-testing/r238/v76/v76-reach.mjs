// Can a user reach the R2817 base Statement import page (which loads the R211 readers)? Writes are blocked.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { openItem } from '/srv/gate/t/open-item.mjs';
const B='https://gate.test:8445',[cid]=process.argv.slice(2);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const p=await (await b.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true})).newPage();
await p.route('**/api/**',r=>r.request().method()!=='GET'&&!/auth|mfa|session|telemetry|incident|startup|preferences|activity|native-agent/.test(r.request().url())?r.fulfill({status:403,body:'{}'}):r.continue());
const loaded=[];p.on('request',r=>{if(/index-BsxPiq85-v211|StatementImport/.test(r.url()))loaded.push(r.url().replace(B,''))});
await p.goto(B+'/app.html');await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});
await p.evaluate(id=>{localStorage.setItem('sr-accountax-company',id);localStorage.setItem('sr-accountax-companies',JSON.stringify([id]))},cid);
await p.goto(B+'/app.html');await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await p.waitForTimeout(3000);
const find=()=>p.evaluate(()=>[...document.querySelectorAll('button,a')].filter(x=>/^(Bring in a statement|Import statement|Import another statement)$/i.test(x.innerText.trim())).map(x=>({t:x.innerText.trim(),visible:!!x.offsetParent,inSrp:!!x.closest('.srp-page,.srp-card,[class*=srp]'),cls:x.className.slice(0,60)})));
const out={home:await find()};
// try the base core navigation function directly as the portal's own routes would
out.coreNav=await p.evaluate(()=>typeof window.TeghCoreNavigate);
for(const [m,a] of [['Banking','Bank Statements'],['Banking','Upload Statement'],['Banking','Review Transactions']]){try{await openItem(p,m,a);await p.waitForTimeout(3000);out[a]={buttons:await find(),page:await p.evaluate(()=>document.querySelector('main.content')?.dataset.page),converter:await p.locator('[data-converter-form]').count()}}catch(e){out[a]='open failed: '+e.message.slice(0,80)}}
// click any visible base import button
const vis=p.locator('button:visible',{hasText:/^(Bring in a statement|Import statement)$/});out.visibleCount=await vis.count();
if(out.visibleCount){await vis.first().click();await p.waitForTimeout(2500);out.afterClick={page:await p.evaluate(()=>document.querySelector('main.content')?.dataset.page),converter:await p.locator('[data-converter-form]').count(),baseFile:await p.locator('main.content input[type=file][accept*=pdf]').count()}}
out.loaded=loaded;console.log(JSON.stringify(out,null,1));await b.close();
