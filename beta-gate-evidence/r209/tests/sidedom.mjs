import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';import {execSync} from 'child_process';
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
try{execSync(`mysql tegh_gate -e "DELETE FROM login_attempts"`)}catch{}
const ctx=await b.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true});const p=await ctx.newPage();
await p.goto('https://gate.test/app.html');await p.waitForSelector('#sr-login-form');
await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await p.waitForTimeout(1200);
const dump=()=>p.evaluate(()=>[...document.querySelectorAll('.sidebar button, .sidebar a')].filter(e=>/active|current|open/.test(e.className)||e.getAttribute('aria-current')||e.getAttribute('aria-expanded')==='true').map(e=>`${e.textContent.trim().slice(0,22)} | class="${e.className}" | aria-current=${e.getAttribute('aria-current')} expanded=${e.getAttribute('aria-expanded')} | bg=${getComputedStyle(e).backgroundColor}`).join('\n'));
await p.evaluate(()=>TeghPortal.openPayrollManager());await p.waitForTimeout(1500);console.log('--payroll\n'+await dump());
await p.evaluate(()=>TeghPortal.openUsers());await p.waitForTimeout(1500);console.log('--users\n'+await dump());
await p.evaluate(()=>TeghPortal.invokeMenuAction('','receivables:customer-invoices'));await p.waitForTimeout(1500);console.log('--invoices\n'+await dump());
console.log(await p.evaluate(()=>{const e=[...document.querySelectorAll('.sidebar *')].find(x=>/Version/.test(x.textContent)&&x.children.length<3);const cs=e&&getComputedStyle(e,'::before');return e?e.outerHTML.slice(0,200)+' before:'+cs.backgroundColor+' '+cs.content:'none'}));
await b.close();
