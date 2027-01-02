// Sidebar review: expanded with each group open, collapsed rail, hover, and the phone drawer, in light and dark.
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';import {execSync} from 'child_process';
const OUT=process.env.OUT||'/srv/gate/r208side';
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
for(const theme of ['light','dark'])for(const w of [1440,390]){
 try{execSync(`mysql tegh_gate -e "DELETE FROM login_attempts"`)}catch{}
 const ctx=await b.newContext({viewport:{width:w,height:w<800?844:900},isMobile:w<800,hasTouch:w<800,ignoreHTTPSErrors:true});const p=await ctx.newPage();
 await p.route(/clarity\.ms|challenges\.cloudflare|googleapis|gstatic|bing\.com/,r=>r.abort());
 await p.goto('https://gate.test/app.html');await p.waitForSelector('#sr-login-form');
 await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
 await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await p.waitForTimeout(1200);
 await p.evaluate(()=>TeghPortal.openTeghPreferences());await p.waitForSelector('[data-tegh-preferences]');await p.locator(`[data-tegh-preferences] input[name=theme][value=${theme}]`).check({force:true});await p.locator('[data-tegh-preferences] button[type=submit]').first().click();await p.waitForTimeout(1000);
 const clean=()=>p.evaluate(()=>document.querySelectorAll('.srp-toast,.toast,[class*=toast]').forEach(t=>t.remove()));
 const shot=async n=>{await clean();await p.screenshot({path:`${OUT}/${theme}-${w}-${n}.png`,clip:w<800?undefined:{x:0,y:0,width:260,height:900}})};
 if(w>800){
  await p.evaluate(()=>TeghPortal.openDashboard());await p.waitForTimeout(1500);await shot('dashboard');
  for(const [n,a] of [['banking','banking:match-and-post-transactions'],['receivables','receivables:customer-invoices'],['payables','payables:vendor-invoices'],['gl','general-ledger:journal-entry']]){await p.evaluate(x=>TeghPortal.invokeMenuAction('',x),a);await p.waitForTimeout(1800);await shot(n)}
  await p.evaluate(()=>TeghPortal.openPayrollManager());await p.waitForTimeout(1500);await shot('payroll');
  await p.evaluate(()=>TeghPortal.openUsers());await p.waitForTimeout(1500);await shot('settings');
  // hover on an inactive item
  await p.evaluate(()=>TeghPortal.openDashboard());await p.waitForTimeout(1200);const it=p.locator('.sidebar nav > button').nth(2);if(await it.count()){await it.hover();await p.waitForTimeout(300);await shot('hover')}
  // advanced accounting open
  const adv=p.locator('.sidebar nav button',{hasText:'Advanced'}).first();if(await adv.count()){await adv.click();await p.waitForTimeout(800);await shot('advanced')}
  // collapsed rail
  const col=p.locator('.sr-sidebar-toggle').first();if(await col.count()){await col.click({force:true});await p.waitForTimeout(800);await clean();await p.screenshot({path:`${OUT}/${theme}-${w}-collapsed.png`,clip:{x:0,y:0,width:260,height:900}});await col.click().catch(()=>{})}
 }else{
  await p.evaluate(()=>TeghPortal.invokeMenuAction('','receivables:customer-invoices'));await p.waitForTimeout(1500);
  const m=p.locator('.r19-mobile-menu').first();try{await m.click({force:true,timeout:5000});await p.waitForTimeout(900)}catch(e){console.log('menu',e.message.slice(0,80))}await shot('drawer');
  const more=p.locator('#r19-mobile-nav button',{hasText:'More'}).first();await p.keyboard.press('Escape');await p.waitForTimeout(400);if(await more.count()){await more.click({force:true,timeout:5000}).catch(()=>{});await p.waitForTimeout(900);await shot('more')}
 }
 await ctx.close()}
await b.close();console.log('done')
