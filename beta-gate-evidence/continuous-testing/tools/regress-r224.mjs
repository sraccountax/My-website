// R224 regressions (new methodology round). Each check fails on R223 and passes on R224.
// Writes /srv/gate/ev/monkey-regress-r224.json. ONLY=MR-65,MR-66 selects checks.
import {S, sql, rec, save} from '../lib.mjs'; import {open} from '../e2e/base.mjs'; import fs from 'fs';
const A = 'R224', ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const t = async (id, title, fn) => { if (ONLY.length && !ONLY.includes(id)) return; try { const r = await fn(); rec(id, A, title, r.ok ? 'PASS' : 'FAIL', typeof r.info === 'string' ? r.info : JSON.stringify(r.info)); } catch (e) { rec(id, A, title, 'FAIL', String(e.message || e).split('\n')[0].slice(0, 400)); } };
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const stamp = Date.now().toString(36);
const C = (await o.call('companies', {method: 'POST', company: false, json: {name: 'R224 Navigation Fit Corporation of Canada ' + stamp, province: 'ON', country: 'Canada', businessType: 'corporation', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', taxRegistered: true, taxNumber: '123456789RT0001', coaMode: 'default'}})).b?.company?.id;
try { sql(`INSERT INTO company_onboarding (company_id,required,steps_json,completed_at,tour_done_at) VALUES ('${C}',0,'{}',UTC_TIMESTAMP(),UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE completed_at=UTC_TIMESTAMP(),tour_done_at=UTC_TIMESTAMP()`); } catch {}
o.cid = C;
await t('MR-65', 'TOP-01 Top navigation keeps the modules on the bar: at least 4 at 1280 px and 5 at 1440 px, with at least 12 px before the actions (R223: none at 1280, two at 1440; the rest were behind More)', async () => {
  await o.call('agent/interface-preferences', {method: 'PUT', json: {navigationLayout: 'top'}});
  const out = {};
  try {
    for (const w of [1280, 1440]) {
      const {b, p} = await open(C, {w, h: 900}); await p.waitForTimeout(3000);
      out[w] = await p.evaluate(() => [...document.querySelectorAll('.tegh-top-menubar .tegh-top-module')].filter(x => x.getBoundingClientRect().width > 0).map(x => x.textContent.trim().replace(/\s+/g, ' ').replace(/^[A-Z]{2}\s*/, '').slice(0, 20)));
      out[w + 'gap'] = await p.evaluate(() => { const items = [...document.querySelectorAll('.tegh-top-menubar > *')].filter(x => x.getBoundingClientRect().width > 0); const last = items.pop()?.getBoundingClientRect(), act = document.querySelector('.topbar .top-actions')?.getBoundingClientRect(); return last && act ? Math.round(act.left - last.right) : null; });
      await p.screenshot({path: `/srv/gate/ev/shots/r224-topnav-${w}.png`, clip: {x: 0, y: 0, width: w, height: 90}}); await b.close();
    }
  } finally { await o.call('agent/interface-preferences', {method: 'PUT', json: {navigationLayout: 'side'}}); }
  return {ok: out[1280].length >= 4 && out[1440].length >= 5 && (out['1280gap'] ?? 0) >= 12 && (out['1440gap'] ?? 0) >= 12, info: out};
});
await t('MR-66', 'Every literal menu call in the shipped scripts opens a real menu item (R223: 4 General Ledger calls, including GIFI Report, opened nothing); the General Ledger page no longer points to the GIFI report', async () => {
  const dir = '/srv/gate/www/assets/'; const calls = new Set();
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) for (const m of fs.readFileSync(dir + f, 'utf8').matchAll(/invokeMenuAction\?*\.?\(\s*'([^']+)'\s*,\s*'([^']+)'\s*\)/g)) calls.add(m[1] + '|' + m[2]);
  const {b, p} = await open(C, {w: 1440, h: 900}); await p.waitForTimeout(3000); const dead = [];
  for (const c of calls) {
    const [m, n] = c.split('|'); if (m === 'Dashboard') continue;
    await p.evaluate(() => { TeghPortal.openDashboard(); }); await p.waitForTimeout(1200);
    await p.evaluate(() => document.querySelectorAll('.srp-page').forEach(x => x.dataset.gateOld = '1'));
    await p.evaluate(([m, n]) => TeghPortal.invokeMenuAction(m, n), [m, n]).catch(() => {}); await p.waitForTimeout(2200);
    const opened = await p.evaluate(() => [...document.querySelectorAll('.srp-page')].some(x => !x.dataset.gateOld && x.dataset.srpPage !== 'dashboard'));
    if (!opened) dead.push(c);
  }
  const gl = await p.evaluate(() => { TeghPortal.openModule?.('General ledger'); return new Promise(r => setTimeout(() => r(document.querySelector('.stage')?.innerText || ''), 2500)); });
  await b.close();
  return {ok: !dead.length && !/GIFI report/i.test(gl.slice(0, 600)), info: {calls: calls.size, dead, glMentionsGifi: /GIFI report/i.test(gl.slice(0, 600))}};
});
await t('MR-68', 'V-13 The invoice and bill registers open with default columns that fit the page at 1280 and 1440 px, so no amount or status sits under the sticky Actions column (R223: the multi-currency invoice register was 1,813 px wide in a 1,164 px panel)', async () => {
  const L = process.env.GATE_L1 || sql("SELECT id FROM companies WHERE name='Limits L1' ORDER BY created_at LIMIT 1").trim(); if (!L) return {ok: false, info: 'large multi-currency company Limits L1 not found'}; const out = {}; let ok = true;
  for (const w of [1280, 1440]) {
    const {b, p} = await open(L, {w, h: 900}); await p.waitForTimeout(2500);
    for (const [m, n] of [['Receivables', 'Customer Invoice & Note Register'], ['Payables', 'Vendor Invoice & Note Register']]) {
      await p.evaluate(([m, n]) => TeghPortal.invokeMenuAction(m, n), [m, n]); await p.waitForTimeout(4500);
      const r = await p.evaluate(() => { const t = [...document.querySelectorAll('.r23-table')].find(x => x.getBoundingClientRect().width > 0); if (!t) return null; let sc = t.parentElement; while (sc && sc.scrollWidth <= sc.clientWidth + 1 && getComputedStyle(sc).overflowX === 'visible') sc = sc.parentElement; let hidden = 0; for (const tr of [...t.querySelectorAll('tbody tr')].slice(0, 8)) { const a = tr.querySelector('td.r23-row-actions'); if (!a) continue; const al = a.getBoundingClientRect().left; for (const td of tr.querySelectorAll('td:not(.r23-row-actions)')) { const rg = document.createRange(); rg.selectNodeContents(td); const rr = rg.getBoundingClientRect(); if (rr.width && rr.right > al + 1) hidden++; } } return {table: Math.round(t.scrollWidth), panel: Math.round(sc ? sc.clientWidth : 0), hidden, cols: t.querySelectorAll('thead th').length - 1}; });
      out[w + ' ' + m] = r; if (!r || r.table > r.panel + 2 || r.hidden) ok = false;
    }
    await b.close();
  }
  return {ok, info: out};
});
await t('MR-69', 'V-06/V-18 Bank accounts and bank reports: no repeated "Not Available"; a foreign-currency bank account shows its balance in its own currency, equal to its posted lines in that currency; the Currency filter on Bank General Ledger and Bank Transaction Report has a visible label (R223: label hidden, "Not Available" up to 5 times per account, USD and EUR accounts showed only the CAD book balance)', async () => {
  const L = process.env.GATE_L1 || sql("SELECT id FROM companies WHERE name='Limits L1' ORDER BY created_at LIMIT 1").trim(); if (!L) return {ok: false, info: 'Limits L1 not found'};
  const want = Object.fromEntries(sql(`SELECT ba.name, SUM(COALESCE(jl.txn_debit_cents,0)-COALESCE(jl.txn_credit_cents,0)) FROM bank_accounts ba JOIN companies c ON c.id=ba.company_id JOIN journal_lines jl ON jl.account_id=ba.ledger_account_id AND jl.txn_currency=ba.currency JOIN journal_entries je ON je.id=jl.journal_entry_id AND je.status='posted' AND je.company_id=ba.company_id WHERE ba.company_id='${L}' AND ba.currency<>c.currency GROUP BY ba.name`).split('\n').filter(Boolean).map(l => { const [n, v] = l.split('\t'); return [n, Number(v)]; }));
  const {b, p} = await open(L, {w: 1440, h: 900}); await p.waitForTimeout(2500);
  await p.evaluate(() => TeghPortal.invokeMenuAction('Banking', 'Manage Bank Accounts')); await p.waitForTimeout(3500);
  const cards = await p.evaluate(() => [...document.querySelectorAll('[data-bank-account-row]')].map(r => ({name: r.querySelector('h3')?.textContent.trim(), na: (r.innerText.match(/Not Available/g) || []).length, own: r.querySelector('[data-r224-account-currency] dd')?.textContent.trim() || null})));
  const labels = {};
  for (const id of ['banking:bank-general-ledger-report', 'banking:bank-transaction-report']) {
    await p.evaluate(id => TeghPortal.invokeMenuAction('', id), id); await p.waitForTimeout(3500);
    labels[id] = await p.evaluate(() => { const s = [...document.querySelectorAll('select[name=currency]')].find(x => x.getBoundingClientRect().width > 0); const l = s?.closest('label')?.querySelector('.srp-label-text,span'); const r = l?.getBoundingClientRect(); return !!(r && r.width > 20 && r.height > 8 && /Currency/.test(l.textContent)); });
  }
  await b.close();
  const cents = t => Math.round(Number(String(t || '').replace(/[^0-9.-]/g, '')) * 100);
  const fx = Object.entries(want).map(([n, v]) => { const c = cards.find(x => x.name === n); return {n, want: v, got: c && c.own ? cents(c.own) : null}; });
  return {ok: cards.length > 0 && cards.every(c => !c.na) && fx.length >= 1 && fx.every(f => f.got === f.want) && Object.values(labels).every(Boolean), info: {cards, fx, labels}};
});
await t('MR-70', 'V-24 A register whose rows have no actions (Bank General Ledger) keeps a compact table-menu column (at most 60 px) that still opens the table menu; registers with row actions keep their Actions buttons (R223: a 114 px column of empty cells)', async () => {
  const L = process.env.GATE_L1 || sql("SELECT id FROM companies WHERE name='Limits L1' ORDER BY created_at LIMIT 1").trim(); if (!L) return {ok: false, info: 'Limits L1 not found'};
  const {b, p} = await open(L, {w: 1440, h: 900}); await p.waitForTimeout(2500); const out = {};
  for (const [k, args] of [['bankGL', ['', 'banking:bank-general-ledger-report']], ['invoices', ['Receivables', 'Customer Invoice & Note Register']]]) {
    await p.evaluate(a => TeghPortal.invokeMenuAction(...a), args); await p.waitForTimeout(4500);
    out[k] = await p.evaluate(() => { const t = [...document.querySelectorAll('table.r23-table')].find(x => x.getBoundingClientRect().width > 0); const th = t?.querySelector('th.r23-actions-head'); return {w: Math.round(th?.getBoundingClientRect().width || 0), rowButtons: t ? t.querySelectorAll('tbody td.r23-row-actions button').length : 0}; });
    const btn = p.locator('th.r23-actions-head button:visible').first(); await btn.click(); await p.waitForTimeout(500);
    out[k].menu = await p.evaluate(() => [...document.querySelectorAll('[role=menu]')].some(m => m.getBoundingClientRect().width > 0)); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  }
  await b.close();
  return {ok: out.bankGL.w > 0 && out.bankGL.w <= 60 && out.bankGL.menu && out.invoices.rowButtons > 0 && out.invoices.w >= 100 && out.invoices.menu, info: out};
});
await t('MR-71', 'V-16 Inventory off: Stocked Items offers only "Add a product or service" (no stock tracking, reorder level or locations forms) and a product still saves; after inventory is turned on, the tracking and location forms return (R223: all forms shown while off)', async () => {
  const look = async () => { const {b, p} = await open(C, {w: 1440, h: 900}); await p.waitForTimeout(2000); await p.evaluate(() => TeghPortal.invokeMenuAction('Inventory', 'Stocked Items')); await p.waitForTimeout(3500);
    const r = await p.evaluate(() => ({off: !!document.querySelector('[data-inv-off]'), track: !!document.querySelector('[data-inv-add]'), loc: !!document.querySelector('[data-inv-loc]'), reorder: !!document.querySelector('[data-inv-new] input[name=reorderLevel]:not([type=hidden])'), newForm: !!document.querySelector('[data-inv-new]')})); return {b, p, r}; };
  const off = await look(); const name = 'R224 Synthetic Widget ' + stamp;
  await off.p.fill('[data-inv-new] input[name=name]', name); await off.p.fill('[data-inv-new] input[name=unitPrice]', '12.50'); await off.p.click('[data-inv-new] button.srp-btn'); await off.p.waitForTimeout(3000); await off.b.close();
  const saved = Number(sql(`SELECT COUNT(*) FROM products_services WHERE company_id='${C}' AND name='${name}'`));
  await o.call('inventory/settings', {method: 'POST', json: {enabled: true, method: 'weighted_average'}}).catch(e => ({error: String(e.message || e)}));
  const on = await look(); await on.b.close();
  return {ok: off.r.off && off.r.newForm && !off.r.track && !off.r.loc && !off.r.reorder && saved === 1 && !on.r.off && on.r.track && on.r.loc && on.r.reorder, info: {off: off.r, saved, on: on.r}};
});
await t('MR-72', 'V-17/V-22 Day Book downloads the report once (R223: twice, 4 MB then 9.9 MB on the large company); Customer and Vendor Ledgers load a light party list instead of the 6 MB workspace, with the same parties and order, id and name only for a stock keeper, another company refused; opening a ledger from the row Actions menu still shows its entries; V-25 the Action column is on screen with a long customer name; V-27 the ledger title is the customer name exactly as entered', async () => {
  const L = process.env.GATE_L1 || sql("SELECT id FROM companies WHERE name='Limits L1' ORDER BY created_at LIMIT 1").trim(); if (!L) return {ok: false, info: 'Limits L1 not found'};
  const out = {}; const {b, p} = await open(L, {w: 1440, h: 900});
  try {
    await p.waitForTimeout(3000);
    const seen = []; p.on('request', r => { const u = r.url(); if (/route=/.test(u)) seen.push(decodeURIComponent(u.replace(/^.*route=/, '').split('&')[0])); });
    seen.length = 0; await p.evaluate(() => TeghPortal.invokeMenuAction('General ledger', 'Day Book')); await p.waitForTimeout(9000);
    out.dayBook = seen.filter(x => /day-book/.test(x));
    seen.length = 0; await p.evaluate(() => TeghPortal.invokeMenuAction('Receivables', 'Customer Ledgers')); await p.waitForTimeout(4000);
    out.ledgerCalls = seen.filter(x => !/opportunistic/.test(x));
    // V-25: every column, including Action, is on screen (R223: a long customer name pushed Email, Reference and Action off the page)
    out.actionOnScreen = await p.evaluate(() => { const t = [...document.querySelectorAll('.srp-page table')].find(x => x.getBoundingClientRect().width > 0); const th = [...t.querySelectorAll('thead th')].pop(); const r = th.getBoundingClientRect(); return {label: th.textContent.trim(), right: Math.round(r.right), viewport: innerWidth}; });
    const first = p.locator('.srp-page tbody tr:visible').first(); const name = (await first.locator('td').first().innerText()).trim();
    await first.locator('summary:visible,button:visible').first().click({timeout: 10000}); await p.waitForTimeout(600);
    await p.locator('[data-party]:visible').first().click({timeout: 10000}); await p.waitForTimeout(4000);
    out.ledgerRows = await p.evaluate(() => [...document.querySelectorAll('.srp-page table tbody tr')].filter(r => r.getBoundingClientRect().height > 0).length);
    out.heading = await p.evaluate(() => [...document.querySelectorAll('h1')].filter(h => h.getBoundingClientRect().width > 0).map(h => h.textContent.trim())[0] || '');
    out.partyName = name;
  } finally { await b.close(); }
  const ow = new S(); await ow.login('owner@gate.test', process.env.GATE_OWNER_PW); ow.cid = L;
  const ws = (await ow.call('workspace')).b, cu = (await ow.call('customers')).b, ve = (await ow.call('vendors')).b;
  out.partyListStatus = [Array.isArray(cu.customers), Array.isArray(ve.vendors)]; out.sameOrder = Array.isArray(cu.customers) && Array.isArray(ve.vendors) && JSON.stringify(cu.customers.map(x => x.id)) === JSON.stringify(ws.customers.map(x => x.id)) && JSON.stringify(ve.vendors.map(x => x.id)) === JSON.stringify(ws.vendors.map(x => x.id));
  const keeper = sql(`SELECT u.email FROM company_members m JOIN users u ON u.id=m.user_id WHERE m.company_id='${L}' AND m.role='stock_keeper' LIMIT 1`).trim();
  if (keeper === 'editor@gate.test') { const ek = new S(); await ek.login('editor@gate.test', process.env.GATE_MEMBER_PW); ek.cid = L; const k = ((await ek.call('customers')).b || {}).customers || []; out.keeperKeys = [...new Set(k.flatMap(x => Object.keys(x)))].sort().join(','); } else out.keeperKeys = 'no stock keeper member (not checked)';
  const other = sql(`SELECT c.id FROM companies c WHERE c.id NOT IN (SELECT company_id FROM company_members m JOIN users u ON u.id=m.user_id WHERE u.email='owner@gate.test') LIMIT 1`).trim();
  if (other) { ow.cid = other; out.otherCompany = (await ow.call('customers')).s; } else out.otherCompany = 'none available';
  return {ok: out.dayBook.length === 1 && out.ledgerCalls.includes('customers') && !out.ledgerCalls.includes('workspace') && out.ledgerRows > 0 && out.heading === out.partyName && /^Action/.test(out.actionOnScreen.label) && out.actionOnScreen.right <= out.actionOnScreen.viewport && out.sameOrder && (out.keeperKeys === 'id,name' || /not checked/.test(out.keeperKeys)) && (out.otherCompany === 403 || out.otherCompany === 'none available'), info: out};
});
await t('MR-73', 'V-28/V-29 Module workspace cards: the "Open →" cue is at least 12 px (R223: 9 px); the Receivables and Payables trial balance card uses the sidebar name (AR / AP Trial Balance) and says it lists customers / vendors (R223: "Period Trial Balance", "Balances of every account")', async () => {
  const {b, p} = await open(C, {w: 1440, h: 900}); const out = {};
  try {
    await p.waitForTimeout(2500);
    for (const m of ['Receivables', 'Payables']) {
      await p.evaluate(m => TeghPortal.openModule?.(m), m); await p.waitForTimeout(2500);
      out[m] = await p.evaluate(() => { const cards = [...document.querySelectorAll('.srp-sites-menu-card')].filter(c => c.getBoundingClientRect().width > 0); const tb = cards.find(c => /Trial Balance/.test(c.textContent)); const em = cards[0]?.querySelector('em'); return {tb: tb ? [tb.querySelector('b')?.textContent.trim(), tb.querySelector('small')?.textContent.trim()] : null, cue: em ? parseFloat(getComputedStyle(em).fontSize) : 0}; });
    }
  } finally { await b.close(); }
  const ok = out.Receivables.cue >= 12 && out.Payables.cue >= 12 && out.Receivables.tb?.[0] === 'AR Trial Balance' && /customer/i.test(out.Receivables.tb?.[1] || '') && out.Payables.tb?.[0] === 'AP Trial Balance' && /vendor/i.test(out.Payables.tb?.[1] || '');
  return {ok, info: out};
});
await t('MR-74', 'Systemic (FT-V4/FT-V5): no wide left-aligned card button floats its content away from its left edge (a grid centred by a global button rule) on any menu screen, the set-up page or the Tegh Assist list; deliberately centred cards are skipped (R223: set-up tiles and option cards up to 100 px in, Tegh Assist items 329 px in)', async () => {
  const L = process.env.GATE_L1 || sql("SELECT id FROM companies WHERE name='Limits L1' ORDER BY created_at LIMIT 1").trim();
  const st = JSON.parse(fs.readFileSync('/srv/gate/inventory/static.json', 'utf8')); const menu = [...new Set(st.menu.map(m => m.module + '|' + m.item))];
  const scan = p => p.evaluate(() => { const out = []; for (const bt of document.querySelectorAll('.srp-page button,.stage button')) { const r = bt.getBoundingClientRect(); if (r.width < 200 || r.height < 40) continue; const c = getComputedStyle(bt); if (!/left|start/.test(c.textAlign)) continue; const kids = [...bt.children].filter(k => k.getBoundingClientRect().width > 0); if (!kids.length || kids.some(k => /center/.test(getComputedStyle(k).textAlign))) continue; const lefts = kids.map(k => k.getBoundingClientRect().left); if (kids.length > 1 && Math.max(...lefts) - Math.min(...lefts) > 2) continue; /* each line centred on its own = a deliberately centred card */ const off = Math.min(...lefts) - (r.left + parseFloat(c.paddingLeft) + parseFloat(c.borderLeftWidth)); if (off > 24) out.push([String(bt.className).slice(0, 40), Math.round(off), bt.textContent.trim().slice(0, 30)]); } return out; }).catch(() => []);
  const hits = []; let screens = 0;
  { const {b, p} = await open(L, {w: 1440, h: 900});
    try { await p.waitForTimeout(2500);
      for (const id of menu) { await p.evaluate(id => { const [a, c] = id.split('|'); return TeghPortal.invokeMenuAction(a, c); }, id).catch(() => {}); await p.waitForTimeout(1300); screens++;
        if (id === 'My account|Tegh Command Centre') { await p.locator('summary:visible', {hasText: 'See everything'}).first().click({timeout: 5000}).catch(() => {}); await p.locator('summary:visible', {hasText: 'Money in'}).first().click({timeout: 5000}).catch(() => {}); await p.waitForTimeout(500); }
        for (const h of await scan(p)) hits.push([id, ...h]); }
    } finally { await b.close(); } }
  const G = sql("SELECT o.company_id FROM company_onboarding o JOIN company_members m ON m.company_id=o.company_id JOIN users u ON u.id=m.user_id AND u.email='owner@gate.test' WHERE o.completed_at IS NULL AND o.required=1 LIMIT 1").trim();
  if (G) { const {b, p} = await open(G, {w: 1440, h: 900});
    try { await p.waitForTimeout(3500); for (const step of ['Bank and card accounts', 'Bring in your data', 'Sales tax codes']) { await p.locator('.srp-page button', {hasText: step}).first().click({timeout: 8000}).catch(() => {}); await p.waitForTimeout(1200); screens++; for (const h of await scan(p)) hits.push(['setup: ' + step, ...h]); } } finally { await b.close(); } }
  const byClass = {}; for (const h of hits) (byClass[h[1]] = byClass[h[1]] || []).push(h);
  return {ok: screens > 100 && !!G && !hits.length, info: {screens, setupCompany: !!G, hits: hits.length, byClass: Object.entries(byClass).map(([k, v]) => [k, v.length, v[0]])}};
});
await t('MR-75', 'FT-V6 On the set-up page a toast does not cover the steps-complete badge (R223: the "Setup complete" toast sat on the 6/6 badge)', async () => {
  const G = sql("SELECT o.company_id FROM company_onboarding o JOIN company_members m ON m.company_id=o.company_id JOIN users u ON u.id=m.user_id AND u.email='owner@gate.test' WHERE o.completed_at IS NULL AND o.required=1 LIMIT 1").trim(); if (!G) return {ok: false, info: 'no company with set-up in progress'};
  const {b, p} = await open(G, {w: 1440, h: 900}); let r;
  try { await p.waitForTimeout(3500); await p.evaluate(() => { const d = document.createElement('div'); d.className = 'srp-toast success'; d.innerHTML = '<b>Setup complete</b><span>Every part of Tegh is now unlocked for this company.</span>'; document.body.append(d); }); await p.waitForTimeout(300);
    r = await p.evaluate(() => { const t = document.querySelector('.srp-toast').getBoundingClientRect(), h = document.querySelector('.r157-onb-hero'); const badge = h && [...h.querySelectorAll('*')].find(x => /steps complete/i.test(x.textContent) && x.children.length <= 3); const br = badge?.getBoundingClientRect(); return {hero: !!h, badge: !!br, overlap: br ? !(t.right < br.left || t.left > br.right || t.bottom < br.top || t.top > br.bottom) : null}; });
  } finally { await b.close(); }
  return {ok: r.hero && r.badge && r.overlap === false, info: r};
});
await t('MR-76', 'V-32/V-33 Report Builder "Save report" dialog: Escape closes it, moving to another screen closes it, and its "Who can open it" options sit beside their radio buttons (R223: it ignored Escape and stayed over every later screen; radios sat above their words)', async () => {
  const {b, p} = await open(C, {w: 1440, h: 900}); const out = {};
  const openSave = async () => { await p.evaluate(() => TeghPortal.invokeMenuAction('Reports', 'Report Builder')); await p.waitForTimeout(3500); await p.locator('[data-rb-save]:visible').first().click({timeout: 10000}); await p.waitForTimeout(600); };
  const shown = () => p.evaluate(() => [...document.querySelectorAll('.srp-modal-scrim')].some(n => n.getBoundingClientRect().width > 0 && /Save report|Save changes/.test(n.textContent)));
  try {
    await p.waitForTimeout(2500); await openSave(); out.opened = await shown();
    out.radio = await p.evaluate(() => { const l = [...document.querySelectorAll('.srp-modal label.rb-check')].find(x => /Only me/.test(x.textContent)); if (!l) return null; const i = l.querySelector('input').getBoundingClientRect(); const r = document.createRange(); r.selectNodeContents(l); const t = [...r.getClientRects()].pop(); return {sameRow: Math.abs((i.top + i.bottom) / 2 - (t.top + t.bottom) / 2) < 10}; });
    await p.keyboard.press('Escape'); await p.waitForTimeout(500); out.afterEscape = await shown();
    await openSave(); await p.evaluate(() => TeghPortal.invokeMenuAction('Banking', 'Manage Bank Accounts')); await p.waitForTimeout(2500); out.page = await p.evaluate(() => [...document.querySelectorAll('.srp-page')].filter(x => x.getClientRects().length).pop()?.dataset.srpPage); out.afterNavigate = await shown();
  } finally { await b.close(); }
  return {ok: out.opened && out.radio?.sameRow && !out.afterEscape && !out.afterNavigate, info: out};
});
await t('MR-77', 'V-39 A company outside Canada (UK) gets the Canada-only note on Sales tax rates and Payroll updates, country-neutral Company Setup and Tax codes wording, and no ASPE choice; Tax codes still opens (R223: Canadian provincial table, "Check CRA Updates", "province, GST/HST, PST", "GST 5% + QST 9.975%", ASPE offered)', async () => {
  const UK = process.env.GATE_UK || sql("SELECT c.id FROM companies c JOIN company_members m ON m.company_id=c.id JOIN users u ON u.id=m.user_id AND u.email='owner@gate.test' WHERE c.country='United Kingdom' ORDER BY c.created_at LIMIT 1").trim(); if (!UK) return {ok: false, info: 'no UK company'};
  const {b, p} = await open(UK, {w: 1440, h: 900}); const out = {};
  const go = async route => { await p.evaluate(k => { history.replaceState({...(history.state || {}), teghRoute: k}, '', location.pathname + location.search + '#tegh=' + encodeURIComponent(k)); window.dispatchEvent(new PopStateEvent('popstate', {state: {teghRoute: k}})); }, route); await p.waitForTimeout(3000); return p.evaluate(() => { const pg = [...document.querySelectorAll('.srp-page')].filter(x => x.getClientRects().length).pop(); return {key: pg?.dataset.srpPage || '', text: (pg?.innerText || '').slice(0, 3000)}; }); };
  try {
    await p.waitForTimeout(2500);
    for (const r of ['sales-tax-rates', 'rates']) { const x = await go(r); out[r] = String(x.key).startsWith('canada-only') && /* R225 V-42: one page key per Canada-only screen */  /for Canadian companies/.test(x.text) && !/CRA Updates|Province \/ Territory/.test(x.text); }
    const cs = await go('company-setup'); out.companySetup = !/province, GST\/HST, PST/.test(cs.text);
    const tc = await go('tax-codes'); out.taxCodes = tc.key === 'tax-codes' && !/QST 9\.975/.test(tc.text);
    const cd = await go('company-details'); out.noAspe = await p.evaluate(() => ![...document.querySelectorAll('select[name=reportingFramework] option')].some(o => o.value === 'aspe'));
  } finally { await b.close(); }
  return {ok: Object.values(out).every(Boolean), info: out};
});
await t('MR-78', 'V-37 A stock keeper opening a finance report by link sees "This report is not part of your role" with no Retry button, and no money figures (R223: "Complete report unavailable" with a Retry that can never succeed)', async () => {
  const L = process.env.GATE_L1 || sql("SELECT id FROM companies WHERE name='Limits L1' ORDER BY created_at LIMIT 1").trim();
  const role = sql(`SELECT m.role FROM company_members m JOIN users u ON u.id=m.user_id WHERE m.company_id='${L}' AND u.email='editor@gate.test'`).trim(); if (role !== 'stock_keeper') return {ok: false, info: 'editor is not the stock keeper on Limits L1: ' + role};
  const {chromium} = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
  const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']}); const out = {};
  try {
    const ctx = await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true}); const sh = Number(process.env.GATE_CLOCK_SHIFT_SECONDS || 0) * 1000; if (sh > 0) { await ctx.clock.install({time: Date.now() - sh}); await ctx.clock.resume(); }
    const p = await ctx.newPage(); await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
    await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
    await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, L);
    await p.fill('#sr-login-form input[name=email]', 'editor@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_MEMBER_PW); await p.click('#sr-login-form button[type=submit]');
    await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}); await p.waitForTimeout(2500);
    for (const r of ['day-book', 'report-bank-general-ledger']) {
      await p.evaluate(k => { history.replaceState({...(history.state || {}), teghRoute: k}, '', location.pathname + location.search + '#tegh=' + encodeURIComponent(k)); window.dispatchEvent(new PopStateEvent('popstate', {state: {teghRoute: k}})); }, r); await p.waitForTimeout(5000);
      out[r] = await p.evaluate(() => { const pg = [...document.querySelectorAll('.srp-page')].filter(x => x.getClientRects().length).pop(); const t = pg?.innerText || ''; return {role: /not part of your role/.test(t), retry: !!pg?.querySelector('[data-tegh-report-retry]'), money: /\$\d[\d,]*\.\d\d/.test(t)}; });
    }
  } finally { await b.close(); }
  return {ok: Object.values(out).every(x => x.role && !x.retry && !x.money), info: out};
});
await t('MR-79', 'V-38 Top navigation: a module workspace whose sections hold four options or fewer (General Ledger) gives a section with one or two options half the width and fills it (R223: one card in a full-width row, 16 % used)', async () => {
  await o.call('agent/interface-preferences', {method: 'PUT', json: {navigationLayout: 'top'}}); let r;
  try { const {b, p} = await open(C, {w: 1440, h: 900}); try { await p.waitForTimeout(3000); await p.evaluate(() => TeghPortal.openModule?.('General ledger')); await p.waitForTimeout(2500);
      r = await p.evaluate(() => { const secs = [...document.querySelectorAll('.srp-sites-module-section-card')].filter(x => x.getBoundingClientRect().width > 0); const tops = secs.map(x => Math.round(x.getBoundingClientRect().top)); const host = secs[0]?.parentElement.getBoundingClientRect(); const used = secs.map(sct => { const k = [...sct.querySelectorAll('.srp-sites-menu-card')]; const r0 = sct.getBoundingClientRect(); return k.length ? Math.round((Math.max(...k.map(x => x.getBoundingClientRect().right)) - r0.left) / r0.width * 100) : 0; }); const widths = secs.map(x => Math.round(x.getBoundingClientRect().width / (host?.width || 1) * 100)); const small = secs.map(x => x.querySelectorAll('.srp-sites-menu-card').length <= 2); return {sections: secs.length, used, widths, small, hostW: Math.round(host?.width || 0)}; });
    } finally { await b.close(); } } finally { await o.call('agent/interface-preferences', {method: 'PUT', json: {navigationLayout: 'side'}}); }
  return {ok: r.sections >= 2 && r.small.some(Boolean) && r.used.every(u => u >= 45) && r.widths.every((w, i) => !r.small[i] || w <= 55), info: r};
});
await t('MR-80', 'V-34 Period Locking: From, To and Reason line up in one row; Guided month-end actions are styled buttons with plain wording (R223: Reason 11 px off, browser-default buttons, "and/or")', async () => {
  const {b, p} = await open(C, {w: 1440, h: 900}); const out = {};
  try { await p.waitForTimeout(2500);
    await p.evaluate(() => { history.replaceState({...(history.state || {}), teghRoute: 'period-locking'}, '', location.pathname + '#tegh=period-locking'); window.dispatchEvent(new PopStateEvent('popstate', {state: {teghRoute: 'period-locking'}})); }); await p.waitForTimeout(3000);
    out.period = await p.evaluate(() => { const f = document.querySelector('form[data-period-form]'); if (!f) return null; const ins = ['periodStart', 'periodEnd', 'reason'].map(n => f.querySelector(`[name=${n}]`).getBoundingClientRect().top); return Math.round(Math.max(...ins) - Math.min(...ins)); });
    const src = fs.readFileSync('/srv/gate/www/assets/tegh-portal-v5990.js', 'utf8'); out.styled = (src.match(/class="srp-btn secondary" data-check-action/g) || []).length; out.andOr = /checks still need attention\.`/.test(src) && /and\/or accounting checks/.test(src);
  } finally { await b.close(); }
  return {ok: out.period !== null && out.period <= 2 && out.styled >= 2 && !out.andOr, info: out};
});
await t('MR-67', 'Owner request: the standard chart has general payroll names in every country (2320 Pension / Provident Fund Payable, 2330 Employee Insurance Payable; no CPP/QPP or EI), and a Guided owner gets that chart at once with its onboarding step done, but no tax codes', async () => {
  const mk = async (country, extra = {}) => (await o.call('companies', {method: 'POST', company: false, json: {name: `R224 Chart ${country} ${stamp}${extra.guidedChart ? ' G' : ''}`, province: country === 'Canada' ? 'ON' : '', country, businessType: 'corporation', currency: country === 'Canada' ? 'CAD' : 'GBP', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', taxRegistered: country === 'Canada', taxNumber: country === 'Canada' ? '123456789RT0001' : null, coaMode: 'default', ...extra}})).b?.company?.id;
  const names = id => sql(`SELECT GROUP_CONCAT(CONCAT(code,'=',name) ORDER BY code SEPARATOR '; ') FROM accounts WHERE company_id='${id}' AND code IN ('2320','2330')`);
  const ca = await mk('Canada'), uk = await mk('United Kingdom'), g = await mk('Canada', {onboarding: true, guidedChart: true, coaMode: 'manual'});
  const want = '2320=Pension / Provident Fund Payable; 2330=Employee Insurance Payable';
  const gAcc = Number(sql(`SELECT COUNT(*) FROM accounts WHERE company_id='${g}'`)), gTax = Number(sql(`SELECT COUNT(*) FROM tax_codes WHERE company_id='${g}'`)), gStep = sql(`SELECT JSON_UNQUOTE(JSON_EXTRACT(steps_json,'$.chart.status')) FROM company_onboarding WHERE company_id='${g}'`), gTaxStep = sql(`SELECT JSON_UNQUOTE(JSON_EXTRACT(steps_json,'$.tax.status')) FROM company_onboarding WHERE company_id='${g}'`);
  const anyCanadian = Number(sql(`SELECT COUNT(*) FROM accounts WHERE company_id IN ('${ca}','${uk}','${g}') AND (name LIKE '%CPP%' OR name LIKE '%QPP%' OR name LIKE 'Employment Insurance%')`));
  return {ok: names(ca) === want && names(uk) === want && names(g) === want && anyCanadian === 0 && gAcc > 30 && gTax === 0 && gStep === 'complete' && gTaxStep === 'pending', info: {canada: names(ca), uk: names(uk), guided: {accounts: gAcc, taxCodes: gTax, chartStep: gStep, taxStep: gTaxStep}, canadianNames: anyCanadian}};
});
save('monkey-regress-r224.json');
