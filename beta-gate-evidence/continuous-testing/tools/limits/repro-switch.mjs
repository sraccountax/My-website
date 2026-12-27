// Repro: change company through the top utility rail select; compare the company shown with the company the Company Details form loads and saves.
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import {sql} from '../lib.mjs';
const [C, W='1920', H='1080'] = process.argv.slice(2);
const b = await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const ctx = await b.newContext({viewport:{width:+W,height:+H},ignoreHTTPSErrors:true}); const p = await ctx.newPage();
const writes=[];
await p.route('**/api/**', async r => { const q=r.request(); if(q.method()!=='GET'){ writes.push(q.method()+' '+decodeURIComponent(q.url()).replace(/^.*route=/,'').slice(0,40)+' '+(q.headers()['x-company-id']||'')); if(/route=settings/.test(q.url())) return r.fulfill({status:403,contentType:'application/json',body:'{"error":"blocked"}'}); } return r.continue(); });
await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r=>r.abort());
await p.goto('https://gate.test/app.html',{waitUntil:'networkidle'}); sql('DELETE FROM login_attempts');
await p.evaluate(id=>{localStorage.setItem('sr-accountax-company',id);localStorage.setItem('sr-accountax-companies',JSON.stringify([id]));},C);
await p.fill('#sr-login-form input[name=email]','owner@gate.test'); await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW); await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(()=>window.TeghPortal,null,{timeout:60000}); await p.waitForTimeout(1500);
{ const uid=sql(`SELECT id FROM users WHERE email='owner@gate.test'`); await p.evaluate(([k,v])=>localStorage.setItem(k,v),[`tegh-experience-mode-v2:${uid}:${C}`,'owner']); await p.reload(); }
await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('[data-utility-company]'),null,{timeout:60000}); await p.waitForTimeout(2000);
const state = async tag => console.log(tag, JSON.stringify(await p.evaluate(()=>({ls:localStorage.getItem('sr-accountax-company'),session:Object.keys(sessionStorage).filter(k=>/company/.test(k)).map(k=>k+'='+sessionStorage.getItem(k)),utility:document.querySelector('[data-utility-company]')?.value,utilityText:document.querySelector('[data-utility-company]')?.selectedOptions?.[0]?.textContent?.trim(),switcher:document.querySelector('.srp-company-trigger b')?.textContent,native:document.querySelector('.book-context select')?.value}))));
await state('before');
const other = await p.evaluate(C=>{const s=document.querySelector('[data-utility-company]');const o=[...s.options].find(o=>o.value&&o.value!==C);return o&&o.value;},C);
console.log('switch to', other, sql(`SELECT name FROM companies WHERE id='${other}'`));
await p.selectOption('[data-utility-company]', other); await p.waitForTimeout(6000);
await state('after');
console.log('writes', writes.slice(-6));
await b.close();
