// Times screens at phone width on gate2, one browser, to separate real slowness from crawl load.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const B='https://gate.test:8445',cid=process.argv[2];
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const ctx=await b.newContext({viewport:{width:390,height:844},ignoreHTTPSErrors:true,isMobile:true,hasTouch:true});const p=await ctx.newPage();
await p.goto(B+'/app.html');await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});
await p.evaluate(id=>{localStorage.setItem('sr-accountax-company',id)},cid);await p.goto(B+'/app.html');await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await p.waitForTimeout(1500);
const out=[];
for(const [m,a] of [['Advanced accounting','Collections'],['General ledger','Day Book'],['Reports','Audit History']])for(let i=0;i<3;i++){
 const t=Date.now();await p.evaluate(([m,a])=>TeghPortal.invokeMenuAction(m,a),[m,a]).catch(e=>out.push(a+' '+e.message.slice(0,80)));
 await p.waitForFunction(()=>{const pg=[...document.querySelectorAll('.srp-page')].pop();return pg&&!pg.querySelector('[aria-busy=true],.srp-loading')&&!/Loading…/.test(pg.innerText)},null,{timeout:30000}).catch(()=>{});
 out.push(`${a} ${Date.now()-t} ms`);await p.evaluate(()=>TeghPortal.invokeMenuAction('Dashboard','Dashboard')).catch(()=>{});await p.waitForTimeout(800);}
console.log(out.join('\n'));await b.close();
