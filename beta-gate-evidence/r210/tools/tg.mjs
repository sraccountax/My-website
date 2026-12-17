import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const out={};
for(const w of [1440,390]){const c=await b.newContext({viewport:{width:w,height:900},ignoreHTTPSErrors:true,colorScheme:'light'});const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('https://gate.test/index.html',{waitUntil:'networkidle'});
const before=await p.evaluate(()=>[document.documentElement.dataset.theme,document.querySelector('.product-window img').getAttribute('src')]);
await p.click('.theme-toggle');await p.waitForTimeout(300);
const after=await p.evaluate(()=>[document.documentElement.dataset.theme,document.querySelector('.product-window img').getAttribute('src'),localStorage.getItem('tegh-public-theme'),document.querySelector('.theme-toggle').getAttribute('aria-label')]);
await p.reload({waitUntil:'networkidle'});const kept=await p.evaluate(()=>document.documentElement.dataset.theme);
let menu=null;if(w<500){await p.click('.mobile-toggle');await p.waitForTimeout(300);menu=await p.evaluate(()=>document.querySelector('.mobile-nav').classList.contains('open'))}
const icons=await p.evaluate(()=>[...document.querySelectorAll('link[rel*=icon]')].map(l=>l.getAttribute('href')));
out[w]={before,after,kept,menu,icons,errs};await c.close()}
console.log(JSON.stringify(out,null,1));await b.close();
