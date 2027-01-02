import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { openItem } from '/srv/gate/t/open-item.mjs';
const B='https://gate.test:8445',cid=process.argv[2];
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const p=await (await b.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true})).newPage();
p.on('request',r=>{if(r.method()!=='GET'&&/api/.test(r.url()))console.log('WRITE',r.method(),decodeURIComponent(r.url()).split('route=')[1])});
await p.route('**/api/**',r=>r.request().method()!=='GET'&&!/auth|mfa|session|telemetry|incident|startup|preferences|activity|native-agent/.test(r.request().url())?r.fulfill({status:403,body:'{}'}):r.continue());
await p.goto(B+'/app.html');await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});
await p.evaluate(id=>{localStorage.setItem('sr-accountax-company',id);localStorage.setItem('sr-accountax-companies',JSON.stringify([id]))},cid);
await p.goto(B+'/app.html');await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await p.waitForTimeout(1500);
const state=async label=>console.log(label,JSON.stringify(await p.evaluate(()=>({scrims:document.querySelectorAll('.srp-modal-scrim').length,locked:document.body.classList.contains('srp-modal-open'),focus:(document.activeElement?.tagName||'')+' '+(document.activeElement?.getAttribute('name')||document.activeElement?.textContent?.trim().slice(0,25)||'')}))));
console.log('opened',await openItem(p,'Payables','Vendors'));await p.waitForTimeout(2500);
await p.evaluate(()=>{window.__qv=TeghPortal.quickCreateVendor()});await p.waitForTimeout(1200);await state('outer open');
const sel=await p.evaluate(()=>{const s=[...document.querySelectorAll('.srp-modal-scrim select')].find(s=>[...s.options].some(o=>o.value==='__create_account__'));if(!s)return null;s.value='__create_account__';s.dispatchEvent(new Event('change',{bubbles:true}));return s.name});
console.log('account select with create option:',sel);await p.waitForTimeout(1200);await state('inner open');
await p.keyboard.press('Escape');await p.waitForTimeout(600);await state('after Escape (inner should close, outer stay locked)');
await p.keyboard.press('Escape');await p.waitForTimeout(600);await state('after 2nd Escape');
console.log(await p.evaluate(()=>{const all=[...document.querySelectorAll('.srp-modal-scrim')];return all.map(x=>x.className+' connected='+x.isConnected+' qe='+!!x.querySelector('[data-qe-form]'))}));
await p.evaluate(()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));await p.waitForTimeout(400);await state('after synthetic Escape on document');
for (const how of ['close button','backdrop','inner close button']) {
  await p.evaluate(()=>{window.__qv=TeghPortal.quickCreateVendor()});await p.waitForTimeout(1200);
  if (how==='inner close button') { await p.evaluate(()=>{const s=[...document.querySelectorAll('.srp-modal-scrim select')].find(s=>[...s.options].some(o=>o.value==='__create_account__'));s.value='__create_account__';s.dispatchEvent(new Event('change',{bubbles:true}))});await p.waitForTimeout(1200);
    await p.evaluate(()=>[...document.querySelectorAll('.srp-modal-scrim')].pop().querySelector('[aria-label=Close],[data-close],[data-cga-close]')?.click());await p.waitForTimeout(500);await state('after inner close button (vendor should stay, locked)');
    await p.evaluate(()=>document.querySelector('[data-qe-close]')?.click());await p.waitForTimeout(500);await state('after vendor close button');continue; }
  if (how==='close button') await p.evaluate(()=>document.querySelector('[data-qe-close]')?.click()); else await p.mouse.click(5,450);
  await p.waitForTimeout(500);await state('after '+how);
}
await b.close();
