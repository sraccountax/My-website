// Probe: what happens to the page when the statement reader chunk (and its R211 base module) loads. Writes are blocked.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const B='https://gate.test:8445',[cid]=process.argv.slice(2);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const p=await (await b.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true})).newPage();
const logs=[];p.on('console',m=>{if(/root|createRoot|React|error/i.test(m.text()))logs.push(m.type()+': '+m.text().slice(0,200))});p.on('pageerror',e=>logs.push('pageerror: '+e.message.slice(0,200)));
await p.route('**/api/**',r=>r.request().method()!=='GET'&&!/auth|mfa|session|telemetry|incident|startup|preferences|activity|native-agent/.test(r.request().url())?r.fulfill({status:403,body:'{}'}):r.continue());
const loaded=[];p.on('request',r=>{if(/index-BsxPiq85|StatementImport/.test(r.url()))loaded.push(r.url().replace(B,''))});
await p.goto(B+'/app.html');await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});
await p.evaluate(id=>{localStorage.setItem('sr-accountax-company',id);localStorage.setItem('sr-accountax-companies',JSON.stringify([id]))},cid);
await p.goto(B+'/app.html');await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await p.waitForTimeout(3000);
const snap=()=>p.evaluate(()=>({sidebars:document.querySelectorAll('.sidebar').length,topbars:document.querySelectorAll('.topbar').length,mains:document.querySelectorAll('main.content').length,rootKids:document.getElementById('root')?.children.length,page:document.querySelector('main.content')?.dataset.page,portal:!!window.TeghPortal,srp:document.querySelectorAll('.srp-page').length,text:(document.querySelector('main.content')?.innerText||'').slice(0,80)}));
const before=await snap();
// the same dynamic import the R2817 base module makes when a PDF is chosen on its Statement import screen
const r=await p.evaluate(async()=>{try{const m=await import('/assets/pdfStatementImport-BTobSMtl-v211.js?v=212');return Object.keys(m)}catch(e){return 'ERR '+e.message}});
await p.waitForTimeout(4000);const after=await snap();
console.log(JSON.stringify({cid,before,importResult:r,after,loaded,logs:logs.slice(0,10)},null,1));await b.close();
