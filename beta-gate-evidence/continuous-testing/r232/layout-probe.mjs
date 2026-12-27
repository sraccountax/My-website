import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const { layoutReview } = await import(process.env.LAYOUT || '/srv/gate/t/coverage/layout.mjs');
const B='https://gate.test:8445', [cid]=process.argv.slice(2);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const p=await (await b.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true})).newPage();
await p.goto(B+'/app.html');await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});
await p.evaluate(id=>{localStorage.setItem('sr-accountax-company',id);localStorage.setItem('sr-accountax-companies',JSON.stringify([id]))},cid);
await p.goto(B+'/app.html#tegh=audit-history');await p.waitForTimeout(6000);
const pos=await p.evaluate(()=>{const h=[...document.querySelectorAll('h2,h3')].find(h=>/Critical Checks/.test(h.textContent));const c=h.closest('.srp-card');return Math.round(c.getBoundingClientRect().top)});
console.log('card top',pos);
for (const top of [pos, 653, 300]) {
  await p.evaluate(t=>{const h=[...document.querySelectorAll('h2,h3')].find(h=>/Critical Checks/.test(h.textContent));const c=h.closest('.srp-card');const sc=document.scrollingElement;const el=[c.closest('.stage'),sc].find(x=>x);window.scrollBy(0,c.getBoundingClientRect().top-t);document.querySelectorAll('*').forEach(x=>{if(x.scrollHeight>x.clientHeight+5&&getComputedStyle(x).overflowY!='visible'&&x.contains(c)){x.scrollTop+=c.getBoundingClientRect().top-t}})},top);
  const r=await p.evaluate(`(${layoutReview.toString()})()`);
  const t2=await p.evaluate(()=>{const h=[...document.querySelectorAll('h2,h3')].find(h=>/Critical Checks/.test(h.textContent));return Math.round(h.closest('.srp-card').getBoundingClientRect().top)});
  console.log('top',t2, JSON.stringify(r.issues.filter(i=>/Critical/.test(i.detail))));
}
await b.close();
