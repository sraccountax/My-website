import {open} from '/srv/gate/t/e2e/base.mjs';
import {S as Sess} from '/srv/gate/t/lib.mjs';
const [out, cid, mode] = process.argv.slice(2);
const o = new Sess(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const setDash = async v => { const r0 = await o.call('site-admin', {company:false}); const st = r0.b.state || r0.b; if(!st.groups) throw new Error('site-admin '+r0.s+' '+JSON.stringify(r0.b).slice(0,200));
  const g = st.groups.release; return (await o.call('site-admin/save', {method:'POST', company:false, json:{groups:{release:{value:{...g.value, newDashboard:v}, revision:g.revision}}, reason:'V-77 browser check'}})).s; };
console.log('set newDashboard everyone', await setDash('everyone'));
try {
  for (const w of [1440, 390]) {
    const {b, p, errs} = await open(cid, {w, h: 900});
    await p.evaluate(() => TeghPortal.openDashboard()); await p.waitForTimeout(6000);
    const info = await p.evaluate(() => ({src: [...document.scripts].map(s=>s.src).filter(s=>/r177/.test(s)),
      money: [...new Set([...document.querySelectorAll('main *, body *')].filter(e=>e.children.length===0).map(e=>e.textContent.trim()).filter(t=>/₹/.test(t)))].slice(0,10),
      axis: [...new Set([...document.querySelectorAll('svg text')].map(e=>e.textContent.trim()).filter(Boolean))].slice(0,14),
      western: [...new Set([...document.querySelectorAll('body *')].filter(e=>e.children.length===0).map(e=>e.textContent.trim()).filter(t=>/(₹|INR )\d{3},\d{3}/.test(t)))].slice(0,6), cad: [...new Set([...document.querySelectorAll('body *')].filter(e=>e.children.length===0).map(e=>e.textContent.trim()).filter(t=>/\$\d/.test(t)))].slice(0,4),
      docW: document.documentElement.scrollWidth, vw: innerWidth}));
    await p.screenshot({path:`${out}-dash-${w}.png`});
    console.log('dashboard', w, JSON.stringify(info), 'errors', errs.length, errs.slice(0,2).join(' | '));
    await p.evaluate(() => TeghPortal.openClientDashboardDemo()); await p.waitForSelector('[data-r240-country]', {timeout:20000});
    await p.selectOption('[data-r240-country]', 'IN').catch(()=>{}); await p.waitForTimeout(3000);
    const demo = await p.evaluate(() => ({country: document.querySelector('[data-r240-country]').value,
      money: [...new Set([...document.querySelectorAll('[data-r178-dash] *')].filter(e=>e.children.length===0).map(e=>e.textContent.trim()).filter(t=>/₹/.test(t)))].slice(0,8),
      axis: [...new Set([...document.querySelectorAll('[data-r178-dash] svg text')].map(e=>e.textContent.trim()).filter(Boolean))].slice(0,14), docW: document.documentElement.scrollWidth, vw: innerWidth}));
    await p.screenshot({path:`${out}-demo-${w}.png`});
    console.log('demo', w, JSON.stringify(demo), 'errors', errs.length, errs.slice(0,2).join(' | '));
    await b.close();
  }
} finally { console.log('set newDashboard off', await setDash('off')); }
