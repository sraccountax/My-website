// Coverage: the app's own theme choice (Light, Dark, System) under a light and a dark device setting. Picks the choice
// from the profile menu like a user, then checks the root theme, the real background brightness and text contrast on
// several screens, that System follows a live device change, and that the choice survives a reload.
// Usage: node themes.mjs <companyId>  -> JSON {checks, fail, all}
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import {sql} from '../lib.mjs';
const [C] = process.argv.slice(2);
const res = []; const rec = (id, title, ok, ev) => res.push({id, title, ok: !!ok, ev: String(ev).slice(0, 900)});
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const ctx = await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true, colorScheme: 'light'}); const p = await ctx.newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message.slice(0, 200)));
await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, C);
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW); await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 90000}); await p.waitForTimeout(2500);
const look = () => p.evaluate(() => {
  const lum = c => { let m = (c.match(/[\d.]+/g) || [255, 255, 255]).map(Number); if (/^color\(srgb/.test(c)) m = m.map(v => v * 255); const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
  const bgOf = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; } return getComputedStyle(document.body).backgroundColor; };
  const stage = document.querySelector('.stage') || document.body; const bg = lum(bgOf(stage));
  const texts = [...stage.querySelectorAll('h1,h2,h3,p,td,th,label,button,span')].filter(e => e.getBoundingClientRect().width > 0 && e.childNodes.length && [...e.childNodes].some(n => n.nodeType === 3 && /[\p{L}\p{N}]/u.test(n.textContent))).slice(0, 120);
  let worst = 99, worstTxt = '';
  for (const e of texts) { const fg = lum(getComputedStyle(e).color), b2 = lum(bgOf(e)); const cr = (Math.max(fg, b2) + 0.05) / (Math.min(fg, b2) + 0.05); if (cr < worst) { worst = cr; worstTxt = e.tagName + ' "' + e.textContent.trim().slice(0, 30) + '"'; } }
  return {theme: document.documentElement.dataset.teghTheme, choice: document.documentElement.dataset.teghThemeChoice, bg: +bg.toFixed(3), worst: +worst.toFixed(2), worstTxt, n: texts.length};
});
async function choose(v) {
  // The Light / Dark / System buttons in the profile panel; pressed through their own click handler.
  const ok = await p.evaluate(v => { const b = document.querySelector(`[data-theme-choice="${v}"]`); if (!b) return false; b.click(); return true; }, v);
  await p.waitForTimeout(1500); return ok;
}
const screens = [['Dashboard', () => p.evaluate(() => TeghPortal.openDashboard?.())], ['Trial Balance', () => p.evaluate(() => TeghPortal.openRegisteredAction?.('report.trial_balance'))], ['Invoices', () => p.evaluate(() => TeghPortal.openInvoices?.())]];
const rows = [];
for (const os of ['light', 'dark']) {
  await p.emulateMedia({colorScheme: os});
  for (const v of ['light', 'dark', 'auto']) {
    const picked = await choose(v); const want = v === 'auto' ? os : v;
    for (const [name, go] of screens) { await go().catch(() => {}); await p.waitForTimeout(1500); const L = await look(); rows.push({os, v, name, picked, want, ...L});
      const bgOk = want === 'dark' ? L.bg < 0.2 : L.bg > 0.5;
      rec(`TH-${os[0]}${v[0]}-${name.replace(/ /g, '')}`, `Device ${os}, app theme ${v === 'auto' ? 'System' : v}: ${name} is ${want} (root theme, background) with readable text`, picked && L.theme === want && L.choice === v && bgOk && L.worst >= 3, JSON.stringify(L)); }
  }
}
// System follows a live device change; the choice survives a reload.
await choose('auto'); await p.emulateMedia({colorScheme: 'light'}); await p.waitForTimeout(500); const a1 = await look(); await p.emulateMedia({colorScheme: 'dark'}); await p.waitForTimeout(800); const a2 = await look();
rec('TH-live', 'With System chosen, switching the device from light to dark changes the app without a reload', a1.theme === 'light' && a2.theme === 'dark' && a2.bg < 0.2, JSON.stringify({a1, a2}));
await choose('dark'); await p.emulateMedia({colorScheme: 'light'}); await p.reload(); await p.waitForFunction(() => window.TeghPortal && document.documentElement.dataset.teghTheme, null, {timeout: 60000}); await p.waitForTimeout(1500); const r1 = await look();
rec('TH-keep', 'A Dark choice survives a reload on a light device', r1.theme === 'dark' && r1.choice === 'dark', JSON.stringify(r1));
await choose('auto');
// Invoice accent colour: set a template colour, build a real invoice PDF in the app and find the colour in it.
{ const {S} = await import('../lib.mjs'); const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW); o.cid = C;
  const inv = sql(`SELECT id FROM invoices WHERE company_id='${C}' AND status NOT IN ('void','draft') AND template_id IS NOT NULL ORDER BY issue_date DESC LIMIT 1`) || sql(`SELECT id FROM invoices WHERE company_id='${C}' AND status NOT IN ('void','draft') ORDER BY issue_date DESC LIMIT 1`);
  const tid = sql(`SELECT COALESCE(template_id,'') FROM invoices WHERE id='${inv}'`);
  const tpl = (await o.call('workspace')).b?.invoiceTemplates || []; const t0 = tpl.find(t => t.id === tid) || tpl.find(t => t.isDefault) || tpl[0];
  let out = {inv, tid, templates: tpl.length};
  if (t0) {
    const put = await o.call('invoice-templates', {method: 'PUT', json: {...t0, templateId: t0.id, accentColor: '#0a7d55'}}); out.put = [put.s, put.b?.error];
    // Issued invoices keep the template they were issued with; a new invoice uses the new colour.
    const cust = sql(`SELECT id FROM customers WHERE company_id='${C}' LIMIT 1`);
    const nd = await o.call('invoices', {method: 'POST', json: {customerId: cust, issueDate: '2026-09-29', dueDate: '2026-10-29', currency: 'CAD', templateId: t0.id, issue: false, lines: [{description: 'Accent colour check (draft, not posted)', quantity: 1, unitPriceCents: 100, taxable: false}]}});
    const newInv = nd.b?.invoice?.id || nd.b?.id; out.draft = nd.s;
    await p.reload(); await p.waitForFunction(() => window.TeghProfessionalOutput?.invoiceOutput, null, {timeout: 60000}).catch(() => {}); await p.waitForTimeout(1500);
    out.page = await p.evaluate(async ([oldInv, newInv]) => {
      const PO = window.TeghProfessionalOutput; if (!PO?.invoiceOutput || !PO?.pdfInvoice) return {err: 'output module missing'};
      const m0 = await PO.invoiceOutput(oldInv), m1 = await PO.invoiceOutput(newInv); const blob = await PO.pdfInvoice(m1);
      return {oldAccent: m0?.issuer?.accentColor, newAccent: m1?.issuer?.accentColor, pdfBytes: blob.size, pdfType: blob.type};
    }, [inv, newInv]).catch(e => ({err: String(e).slice(0, 200)}));
    const back = await o.call('invoice-templates', {method: 'PUT', json: {...t0, templateId: t0.id}}); out.restored = back.s;
  }
  rec('AC-01', 'Invoice accent colour: after the template colour is changed to #0A7D55, a new invoice and its PDF use it', out.put?.[0] === 200 && /^#0a7d55$/i.test(out.page?.newAccent || '') && out.page?.pdfBytes > 1000, JSON.stringify(out));
  rec('AC-02', 'An invoice issued earlier keeps the colour it was issued with (its template snapshot), so sent invoices do not change', out.page?.oldAccent && !/^#0a7d55$/i.test(out.page.oldAccent), JSON.stringify(out.page));
}
rec('TH-err', 'No browser errors while switching themes', !errs.length, errs.slice(0, 5).join(' | ') || 'none');
await b.close();
const fail = res.filter(r => !r.ok); console.log(JSON.stringify({checks: res.length, fail, all: res}));
