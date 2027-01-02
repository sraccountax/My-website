import fs from 'fs';
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const B='https://gate.test:8445',cid=process.argv[2];
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const p=await (await b.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true,colorScheme:'dark'})).newPage();
await p.goto(B+'/app.html');await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});
await p.evaluate(id=>{localStorage.setItem('sr-accountax-company',id);localStorage.setItem('sr-accountax-companies',JSON.stringify([id]))},cid);await p.goto(B+'/app.html');await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await p.waitForTimeout(1500);
await p.evaluate(([m,a])=>TeghPortal.invokeMenuAction(m,a),[process.env.MOD,process.env.ITEM]);await p.waitForTimeout(2500);
const rules=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));const r={};
for(const [name,code] of Object.entries(rules))for(const state of ['wrapped','bare']){
  r[name+'/'+state]=await p.evaluate(([code,state,LABELS])=>{const pg=[...document.querySelectorAll('.srp-page')].pop();const clone=pg.cloneNode(true);clone.style.display='none';document.body.append(clone);
    if(state==='bare')clone.querySelectorAll('label > .srp-label-text').forEach(w=>{w.querySelector('.srp-required-marker')?.remove();w.replaceWith(document.createTextNode(w.textContent))});
    clone.querySelectorAll('.r26-inline-field').forEach(l=>l.classList.remove('r26-inline-field'));
    const $=(q,root)=>root.querySelector(q),$$=(q,root)=>[...root.querySelectorAll(q)],s={page:clone};
    new Function('$','$$','s',code)($,$$,s);
    const out=[...clone.querySelectorAll('label')].filter(l=>new RegExp(LABELS).test(l.textContent.trim())).map(l=>l.textContent.trim().slice(0,5)+':'+(l.classList.contains('r26-inline-field')?'INLINE':'stacked'));clone.remove();return out},[code,state,process.env.LABELS]);
}
console.log(JSON.stringify(r));await b.close();
