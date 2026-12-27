// Probe: Canadian payroll/tax words on every menu item of a non-Canadian company (synthetic test company only).
// node probe-ca-words.mjs [country] [currency]   Creates "R225 Words <country>" and opens every Payroll, Settings and Help menu item.
import {S, sql} from '../lib.mjs'; import {open} from '../e2e/base.mjs';
const [,, COUNTRY = 'United Kingdom', CUR = 'GBP'] = process.argv;
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const C = (await o.call('companies', {method: 'POST', company: false, json: {name: 'R225 Words ' + COUNTRY + ' ' + Date.now().toString(36), country: COUNTRY, province: '', businessType: 'corporation', currency: CUR, accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01'}})).b?.company?.id;
if (!C) { console.log('company not created'); process.exit(1); }
try { sql(`INSERT INTO company_onboarding (company_id,required,steps_json,completed_at,tour_done_at) VALUES ('${C}',0,'{}',UTC_TIMESTAMP(),UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE completed_at=UTC_TIMESTAMP(),tour_done_at=UTC_TIMESTAMP()`); } catch {}
const WORDS = /\b(CPP2?|QPP|EI premiums?|Employment Insurance|CRA|Canada Revenue|T4A?|ROE|Record of Employment|TD1|RL-1|Revenu Québec|provincial tax|GST\/HST|HST|GIFI|SIN\b|Social Insurance Number|Canadian)\b/g;
const {b, p} = await open(C, {w: 1440, h: 900}); await p.waitForTimeout(2500);
const items = await p.evaluate(() => { const out = []; const cat = window.TeghPortal?.menuCatalogue?.() || null; if (cat) return cat; document.querySelectorAll('.sidebar nav [data-module-action-id],.sidebar nav button').forEach(x => out.push(x.textContent.trim())); return out; });
const mods = (process.env.MODS || 'Payroll,Settings,General ledger,Reports,Banking,Receivables,Payables').split(',');
const res = {};
for (const m of mods) {
  await p.evaluate(m => TeghPortal.openModule?.(m), m); await p.waitForTimeout(2000);
  const names = await p.evaluate(m => Object.values(TeghPortal.getModuleNavigationSections(m) || {}).flat().map(x => x.name), m);
  res['_count_' + m] = names.length;
  for (const n of [...new Set(names)]) {
    await p.evaluate(() => TeghPortal.openDashboard()); await p.waitForTimeout(800);
    await p.evaluate(([m, n]) => TeghPortal.invokeMenuAction(m, n), [m, n]).catch(() => {}); await p.waitForTimeout(2500);
    const txt = await p.evaluate(() => { const pg = [...document.querySelectorAll('.srp-page')].filter(x => x.getClientRects().length).pop(); return (pg?.dataset.srpPage || '') + '§' + (pg?.innerText || ''); });
    const [page, body] = txt.split('§'); const hits = [...new Set(body.match(WORDS) || [])];
    if (hits.length) res[m + ' › ' + n] = {page, hits, sample: (body.match(new RegExp('.{0,60}(' + hits.map(h => h.replace(/[\/]/g, '\\/')).join('|') + ').{0,60}')) || [''])[0].replace(/\s+/g, ' ')};
  }
}
console.log(JSON.stringify({company: C, country: COUNTRY, hits: res}, null, 1));
await b.close();
