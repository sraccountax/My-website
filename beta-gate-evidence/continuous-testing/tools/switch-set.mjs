// Set Site & Release Settings › Shared screen parts (off / owner / everyone) through the screen, as the platform owner.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const B='https://gate.test:8445',[value]=process.argv.slice(2);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const p=await (await b.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true})).newPage();
const site=[];p.on('response',async r=>{if(/route=auth%2Fme|route=auth\/me/.test(r.url())){try{const j=await r.json();site.push(j?.site?.screenBlocks??'(absent)')}catch{}}});
await p.goto(B+'/app.html');await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});
await p.goto(B+'/app.html#tegh=site-release-settings');await p.waitForTimeout(5000);
const form=p.locator('[data-p3-blocks]');if(!(await form.count())){console.log(JSON.stringify({error:'card not found',text:(await p.locator('.srp-page').last().innerText()).slice(0,200)}));await b.close();process.exit(1)}
await form.locator(`input[name=screenBlocks][value=${value}]`).check({force:true});await form.locator('input[name=reason]').fill('Test server: P3 switch check (synthetic data)');
await form.locator('button[type=submit]').click();await p.waitForTimeout(2500);
const status=await form.locator('[data-status]').innerText().catch(()=>'');
await p.goto(B+'/app.html');await p.waitForTimeout(3000);
console.log(JSON.stringify({set:value,status,authMeScreenBlocks:site}));await b.close();
