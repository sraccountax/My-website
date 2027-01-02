// Probe: open payroll/tax routes by link on a non-Canadian company and list Canadian words (synthetic test company).
import {open} from '../e2e/base.mjs';
const [,, C] = process.argv;
const WORDS = /\b(CPP2?|QPP|EI premiums?|Employment Insurance|CRA|Canada Revenue|T4A?|ROE|Record of Employment|TD1|RL-1|Revenu Québec|provincial tax|GST\/HST|HST|GIFI|Social Insurance Number|Canadian|Canada)\b/g;
const routes = (process.env.ROUTES || 'world-payroll,payroll-runs,payroll-tax-center,payroll-remittance,payroll-history,payroll-verification,rates,module-payroll,payroll-employees,payroll-setup,payroll-center,company-setup,tax-codes,tutorial').split(',');
const {b, p} = await open(C, {w: 1440, h: 900}); await p.waitForTimeout(2500); const res = {};
for (const r of routes) {
  await p.evaluate(() => TeghPortal.openDashboard()); await p.waitForTimeout(700);
  await p.evaluate(k => { history.replaceState({...(history.state || {}), teghRoute: k}, '', location.pathname + location.search + '#tegh=' + encodeURIComponent(k)); window.dispatchEvent(new PopStateEvent('popstate', {state: {teghRoute: k}})); }, r); await p.waitForTimeout(3500);
  const [page, h1, body] = await p.evaluate(() => { const pg = [...document.querySelectorAll('.srp-page')].filter(x => x.getClientRects().length).pop(); return [pg?.dataset.srpPage || '', pg?.querySelector('h1')?.textContent.trim() || '', pg?.innerText || '']; });
  const hits = [...new Set(body.match(WORDS) || [])]; const lines = body.split('\n').filter(l => WORDS.test(l)).slice(0, 4).map(l => l.slice(0, 140));
  res[r] = {page, h1, hits, lines};
}
for (const fn of ['openPayrollManager', 'openCanadianPayroll', 'openPayrollCenter', 'openTutorial']) {
  const ok = await p.evaluate(fn => { const f = TeghPortal[fn]; if (typeof f !== 'function') return false; f(); return true; }, fn); if (!ok) continue; await p.waitForTimeout(3500);
  const [page, h1, body] = await p.evaluate(() => { const pg = [...document.querySelectorAll('.srp-page,.srp-tutorial,[role=dialog]')].filter(x => x.getClientRects().length).pop(); return [pg?.dataset?.srpPage || pg?.className || '', pg?.querySelector('h1,h2')?.textContent.trim() || '', pg?.innerText || '']; });
  res['fn:' + fn] = {page, h1, hits: [...new Set(body.match(WORDS) || [])], lines: body.split('\n').filter(l => WORDS.test(l)).slice(0, 4).map(l => l.slice(0, 140))};
  await p.keyboard.press('Escape');
}
console.log(JSON.stringify(res, null, 1)); await b.close();
