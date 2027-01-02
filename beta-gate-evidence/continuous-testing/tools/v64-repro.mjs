// V-64 reproduction: Report Builder header buttons (New, Save, Save as) clicked while the report catalogue is still loading.
import {open} from '../e2e/base.mjs';import {sql} from '../lib.mjs';
const cid=process.argv[2]||sql("SELECT id FROM companies WHERE country='Canada' ORDER BY created_at LIMIT 1");
const {b,p,errs}=await open(cid);let arrived=0;const log=[];
try{
 await p.route(/report-builder\/catalogue/,async r=>{await new Promise(x=>setTimeout(x,6000));await r.continue();arrived=Date.now()});
 await p.evaluate(()=>TeghPortal.invokeMenuAction('Reports','Report Builder'));
 await p.waitForSelector('[data-rb-new]',{timeout:15000});
 for(const s of ['[data-rb-new]','[data-rb-save]','[data-rb-saveas]']){await p.locator(s).first().click({timeout:3000}).catch(e=>log.push(s+' '+e.message.slice(0,60)));log.push(s+(arrived?' after':' before')+' catalogue; modal='+await p.locator('.srp-modal-scrim').count());}
 await p.waitForTimeout(8000);
 const formOk=await p.evaluate(()=>!!document.querySelector('[data-rb-form] select[name=source]'));
 await p.keyboard.press('Escape');await p.evaluate(()=>document.querySelectorAll('.srp-modal-scrim').forEach(x=>x.remove()));
 await p.locator('[data-rb-new]').first().click({timeout:5000});await p.waitForTimeout(800);
 console.log(JSON.stringify({errs,log,formOk,newAfterLoad:await p.evaluate(()=>!!document.querySelector('[data-rb-form] select[name=source]'))}));
}finally{await b.close()}
