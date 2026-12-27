import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const B='https://gate.test:8445', [cid,shot,css]=process.argv.slice(2);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
for (const W of [1440,390]) {
const p=await (await b.newContext({viewport:{width:W,height:W<600?844:900},ignoreHTTPSErrors:true,...(W<600?{isMobile:true,hasTouch:true}:{})})).newPage();
await p.goto(B+'/app.html');await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});
await p.evaluate(id=>{localStorage.setItem('sr-accountax-company',id);localStorage.setItem('sr-accountax-companies',JSON.stringify([id]))},cid);
await p.goto(B+'/app.html#tegh=audit-history');await p.waitForSelector('.srp-audit-filters');await p.waitForTimeout(3000);
if(css) await p.addStyleTag({content:css});
await p.waitForTimeout(300);
const info=await p.evaluate(()=>{const f=document.querySelector('.srp-audit-filters');const r0=f.getBoundingClientRect();return {cls:f.className,h:Math.round(r0.height),w:Math.round(r0.width),kids:[...f.children].map(k=>{const r=k.getBoundingClientRect();const cs=getComputedStyle(k);return [cs.flex,cs.maxWidth,cs.width,cs.justifySelf,cs.alignSelf,k.tagName,k.className,(k.innerText||'').split('\n')[0].slice(0,10),getComputedStyle(k).display,Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)]})}});
console.log(W,JSON.stringify(info));
await p.locator('.srp-audit-filters').screenshot({path:`${shot}-${W}.png`});
await p.close();}
await b.close();
