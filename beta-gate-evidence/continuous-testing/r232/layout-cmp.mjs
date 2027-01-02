import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { openItem } from '/srv/gate/t/open-item.mjs';
const N = await import('/srv/gate/t/coverage/layout.mjs'), O = await import(process.env.OLD);
const B='https://gate.test:8445', cid=process.argv[2];
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const p=await (await b.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true})).newPage();
await p.goto(B+'/app.html');await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});
await p.evaluate(id=>{localStorage.setItem('sr-accountax-company',id);localStorage.setItem('sr-accountax-companies',JSON.stringify([id]))},cid);
await p.goto(B+'/app.html');await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await p.waitForTimeout(1500);
const menu=JSON.parse((await import('fs')).readFileSync(process.argv[3],'utf8')).filter(([m,a])=>a);
let diff=0,oldN=0,newN=0;
for(const [m,a] of menu){ if(!(await openItem(p,m,a).catch(()=>false)))continue; await p.waitForTimeout(2500);
  const o=(await p.evaluate(`(${O.layoutReview.toString()})()`)).issues.filter(i=>/empty/.test(i.kind)), n=(await p.evaluate(`(${N.layoutReview.toString()})()`)).issues.filter(i=>/empty/.test(i.kind));
  oldN+=o.length;newN+=n.length; if(o.length!==n.length){diff++;console.log(m,'›',a,'old:',o.map(i=>i.detail.slice(0,60)),'new:',n.map(i=>i.detail.slice(0,60)));}}
console.log('empty findings old',oldN,'new',newN,'screens differing',diff);await b.close();
