import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const ctx=await b.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true});
await ctx.addInitScript(()=>{try{localStorage.setItem('tegh-shell-paint-preference-v1',JSON.stringify({theme:'dark'}))}catch{}});
const p=await ctx.newPage();await p.route(/clarity\.ms|challenges\.cloudflare|googleapis|gstatic|bing\.com/,r=>r.abort());
await p.goto('https://gate.test/app.html');await p.waitForSelector('#sr-login-form');
await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await p.waitForTimeout(1500);
const cdp=await ctx.newCDPSession(p);await cdp.send('DOM.enable');await cdp.send('CSS.enable');
await p.evaluate(()=>TeghPortal.openDashboard());await p.waitForTimeout(2500);
const cases=[["()=>TeghPortal.openUsers()","Receivables"],["()=>TeghPortal.openUsers()","Your Account"],["()=>TeghPortal.openUsers()","Users"],["()=>TeghPortal.openGuidedBookkeeping()","Upload Statement →"],["()=>TeghPortal.openGuidedBookkeeping()","T"],["()=>TeghPortal.invokeMenuAction('','banking:match-and-post-transactions')","Post Transactions"],["()=>TeghPortal.invokeMenuAction('','banking:match-and-post-transactions')","1"],["()=>TeghPortal.openMonthEndClose()","2"],["()=>TeghPortal.openMonthEndClose()","Confirmation status"],["()=>TeghPortal.invokeMenuAction('','receivables:customer-invoices')","×"]];
for(const [fn,txt] of cases){await p.keyboard.press('Escape');await p.evaluate(`(${fn})()`);await p.waitForTimeout(2500);
 const ok=await p.evaluate(t=>{document.querySelectorAll('[data-elsrc]').forEach(z=>z.removeAttribute('data-elsrc'));const e=[...document.querySelectorAll('body *')].find(x=>[...x.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()===t)&&x.getBoundingClientRect().width);if(!e)return false;e.setAttribute('data-elsrc','1');let a=e;while(a){const c=getComputedStyle(a).backgroundColor;if(!/rgba\(0, 0, 0, 0\)/.test(c)){document.querySelectorAll('[data-bgsrc]').forEach(z=>z.removeAttribute('data-bgsrc'));a.setAttribute('data-bgsrc','1');return a.tagName+'.'+a.className+' '+c}a=a.parentElement}return 'none'},txt);
 console.log('##',txt,ok,await p.evaluate(t=>document.body.innerText.includes(t),txt));if(!ok||ok==='none')continue;
 for(const [sel,re] of [['[data-elsrc]',/^color$/],['[data-bgsrc]',/^(background|background-color)$/]]){console.log(' --',sel);const doc=await cdp.send('DOM.getDocument',{depth:-1});const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:doc.root.nodeId,selector:sel});const m=await cdp.send('CSS.getMatchedStylesForNode',{nodeId});
 for(const r of [...m.matchedCSSRules].reverse().slice(0,6)){const ps=r.rule.style.cssProperties.filter(x=>re.test(x.name)&&x.value);if(ps.length)console.log('  ',(r.rule.styleSheetId?'':'')+r.rule.selectorList.text.slice(0,150),'=>',ps.map(x=>x.name+':'+x.value+(x.important?' !':'')).join('; ').slice(0,140),'@',(r.rule.origin))}}}
await b.close();
