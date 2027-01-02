// Regenerate the Preferences appearance previews from the live app (synthetic gate company).
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';import {execSync} from 'child_process';
const OUT=process.argv[2];
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const ctx=await b.newContext({viewport:{width:1600,height:900},ignoreHTTPSErrors:true});const p=await ctx.newPage();
await p.route(/clarity\.ms|challenges\.cloudflare|googleapis|gstatic|bing\.com/,r=>r.abort());
try{execSync(`mysql tegh_gate -e "DELETE FROM login_attempts"`)}catch{}
await p.goto('https://gate.test/app.html');await p.waitForSelector('#sr-login-form');
await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await p.waitForTimeout(1500);
for(const layout of ['side','top'])for(const theme of ['light','dark'])for(const text of ['comfortable','large'])for(const density of ['comfortable','compact']){
 await p.evaluate(()=>TeghPortal.openTeghPreferences());await p.waitForSelector('[data-tegh-preferences]');const f='[data-tegh-preferences]';
 await p.locator(`${f} input[name=navigationLayout][value=${layout}]`).check({force:true});await p.locator(`${f} input[name=theme][value=${theme}]`).check({force:true});
 await p.locator(`${f} input[name=textSize][value=${text}]`).check({force:true});const c=p.locator(`${f} input[name=compactNavigation]`);if(await c.count())await c.setChecked(density==='compact',{force:true});
 await p.locator(`${f} button[type=submit]`).first().click();await p.waitForTimeout(1500);
 await p.evaluate(()=>TeghPortal.openDashboard());await p.waitForTimeout(3000);
 await p.evaluate(()=>document.querySelectorAll('.srp-toast,.toast,[class*=toast]').forEach(t=>t.remove()));
 await p.screenshot({path:`${OUT}/${layout}-${theme}-${text}-${density}.png`});console.log(layout,theme,text,density)}
// leave the company on the default look
await p.evaluate(()=>TeghPortal.openTeghPreferences());await p.waitForSelector('[data-tegh-preferences]');await p.locator('[data-tegh-preferences] input[name=navigationLayout][value=side]').check({force:true});await p.locator('[data-tegh-preferences] input[name=theme][value=light]').check({force:true});await p.locator('[data-tegh-preferences] input[name=textSize][value=comfortable]').check({force:true});const c=p.locator('[data-tegh-preferences] input[name=compactNavigation]');if(await c.count())await c.setChecked(false,{force:true});await p.locator('[data-tegh-preferences] button[type=submit]').first().click();await p.waitForTimeout(1000);
await b.close();
