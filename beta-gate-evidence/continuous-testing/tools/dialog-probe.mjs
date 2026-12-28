// P3.4: a dialog's behaviour: opens (scrim + lock), Escape closes, backdrop closes, close button closes, focus returns to the
// button that opened it, lock released. Writes are blocked. usage: node dialog-probe.mjs <company> <route> <opener selector> [close selector]
import { openItem } from '/srv/gate/t/open-item.mjs';
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const B='https://gate.test:8445',[cid,route,opener,closer='[data-void-close],[data-close],[aria-label=Close]']=process.argv.slice(2);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const p=await (await b.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true})).newPage();
const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.route('**/api/**',r=>r.request().method()!=='GET'&&!/auth|mfa|session|telemetry|incident|startup|preferences|activity|native-agent/.test(r.request().url())?r.fulfill({status:403,body:'{}'}):r.continue());
await p.goto(B+'/app.html');await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});
await p.evaluate(id=>{localStorage.setItem('sr-accountax-company',id);localStorage.setItem('sr-accountax-companies',JSON.stringify([id]))},cid);
if(route.startsWith('menu:')){await p.goto(B+'/app.html');await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await p.waitForTimeout(1500);const [m,a]=route.slice(5).split('|');await openItem(p,m,a);await p.waitForTimeout(5000)}else{await p.goto(B+'/app.html#tegh='+route);await p.waitForTimeout(5000)}
const st=()=>p.evaluate(()=>({btn:(()=>{const v=document.querySelector('[data-void-journal]');return v?{connected:v.isConnected,detailsOpen:v.closest('details')?.open,visible:!!v.offsetParent}:null})(),scrims:document.querySelectorAll('.srp-modal-scrim').length,locked:document.body.classList.contains('srp-modal-open'),focus:(document.activeElement?.tagName||'')+' '+(document.activeElement?.dataset?JSON.stringify(Object.keys(document.activeElement.dataset)):'')}));
const res={};
for(const how of ['Escape','backdrop','close button']){
  const btn=p.locator(opener).first(); if(!(await btn.count())){res.error='opener not found';break}
  if(!(await btn.isVisible())){ // inside a row's ⋯ menu: open that menu first
    const toggled=await btn.evaluate(b=>{const d=b.closest('details');if(d&&!d.open){d.querySelector(':scope > summary')?.click();return true}const panel=b.closest('.r22-menu-panel');const t=panel&&(panel.previousElementSibling?.matches('button')?panel.previousElementSibling:panel.parentElement?.querySelector(':scope > button'));if(t){t.click();return true}return false});
    await p.waitForTimeout(400); if(!toggled){res.error='opener hidden and no row menu found';break}
  }
  await btn.scrollIntoViewIfNeeded();await btn.focus();res.before=await st();await btn.click();await p.waitForTimeout(1200);const open=await st();
  if(how==='Escape')await p.keyboard.press('Escape');else if(how==='backdrop')await p.mouse.click(4,450);else await p.locator('.srp-modal-scrim').last().locator(closer).first().click();
  await p.waitForTimeout(600);res[how]={open,after:await st()};
}
console.log(JSON.stringify({route,opener,errors,...res}));await b.close();
