// R218: Inventory as its own module in the sidebar and the top bar, with Activity and Reports submenus, per role and mode.
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import {sql, rec, save} from './lib.mjs';
const A = 'R218NAV';
const t = async (id, title, fn) => { try { const r = await fn(); rec(id, A, title, r.ok ? 'PASS' : 'FAIL', r.info); } catch (e) { rec(id, A, title, 'FAIL', String(e.message || e).slice(0, 500)); } };
const C = sql(`SELECT c.id FROM companies c JOIN inventory_settings s ON s.company_id=c.id AND s.enabled=1 WHERE c.name LIKE 'Monkey %' ORDER BY c.created_at DESC LIMIT 1`);
const ALL = ['Stocked Items', 'Stock Counts', 'Stock Transfers', 'Stock Adjustments', 'Inventory Write-downs', 'Purchase Orders', 'Sales Orders', 'Inventory Settings', 'Inventory Valuation', 'Stock Movement History', 'Cost of Goods Sold and Gross Margin', 'Stock Movements Log', 'Product Activity'];
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
async function session(email, pw, {guided = false, top = false} = {}) {
  const ctx = await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true}); const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message.slice(0, 200)));
  await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
  await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
  const uid = sql(`SELECT id FROM users WHERE email='${email}'`);
  await p.evaluate(([id, k, g, pk, top]) => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); localStorage.setItem(k, g ? 'owner' : 'accountant'); if (top) localStorage.setItem(pk, JSON.stringify({navigationLayout: 'top'})); },
    [C, `tegh-experience-mode-v2:${uid}:${C}`, guided, `tegh-shell-preferences-v2:${uid}:${C}`, top]);
  await p.fill('#sr-login-form input[name=email]', email); await p.fill('#sr-login-form input[name=password]', pw); await p.click('#sr-login-form button[type=submit]');
  await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}); await p.waitForTimeout(2000);
  return {ctx, p, errs};
}
const sideItems = async p => {
  const parents = await p.evaluate(() => [...document.querySelectorAll('aside.sidebar nav .srp-nav-parent')].filter(x => !x.hidden).map(x => (x.dataset.srpLabel || x.textContent).trim()));
  const inv = p.locator('aside.sidebar nav .srp-nav-parent[data-srp-label="Inventory"]');
  if (!(await inv.count()) || await inv.isHidden()) return {parents, items: []};
  if (await inv.getAttribute('aria-expanded') !== 'true') await inv.click(); await p.waitForTimeout(600);
  const items = await p.evaluate(() => { const par = document.querySelector('aside.sidebar nav .srp-nav-parent[data-srp-label="Inventory"]'); const sub = par?.nextElementSibling; return sub ? [...sub.querySelectorAll('button')].filter(x => !x.hidden).map(x => x.dataset.sourceName || x.dataset.srpSource || x.textContent.trim()) : []; });
  return {parents, items};
};
const norm = a => a.map(x => x.replace(/\s+/g, ' ').trim());
try {
  // Owner: full list, each item opens its screen.
  const o = await session('owner@gate.test', process.env.GATE_OWNER_PW);
  const s = await sideItems(o.p);
  await t('NAV-01', 'Owner, full mode, sidebar: Inventory is its own module (after Payables) with Activity and Reports submenus listing all 13 inventory items; it is no longer under Advanced Accounting', async () => {
    const adv = await o.p.evaluate(() => { const par = document.querySelector('aside.sidebar nav .srp-nav-parent[data-srp-label="Advanced accounting"]'); return par ? [...(par.nextElementSibling?.querySelectorAll('button') || [])].map(x => x.textContent.trim()) : []; });
    const headings = await o.p.evaluate(() => [...(document.querySelector('aside.sidebar nav .srp-nav-parent[data-srp-label="Inventory"]')?.nextElementSibling?.querySelectorAll('.srp-subnav-heading') || [])].map(x => x.textContent.trim()));
    const idx = s.parents.indexOf('Inventory'), pay = s.parents.indexOf('Payables');
    const got = norm(s.items);
    return {ok: idx === pay + 1 && ALL.every(n => got.some(g => g.includes(n) || n.includes(g))) && got.length === ALL.length && !adv.some(x => /^Inventory$/.test(x)) && headings.join() === 'Activity,Reports', info: JSON.stringify({parents: s.parents, items: got, headings, adv})};
  });
  const opened = [];
  for (const [name, want] of [['Stocked Items', 'inventory'], ['Stock Counts', 'inventory'], ['Inventory Valuation', 'report-inventory-valuation'], ['Stock Movement History', 'report-inventory-movements'], ['Cost of Goods Sold and Gross Margin', 'report-inventory-cogs'], ['Product Activity', 'report-inventory'], ['Purchase Orders', 'orders-purchase']]) {
    await o.p.evaluate(n => TeghPortal.invokeMenuAction('Inventory', n), name); await o.p.waitForTimeout(3500);
    const pg = await o.p.evaluate(() => { const v = [...document.querySelectorAll('.srp-page')].filter(x => !x.hidden && x.getBoundingClientRect().height > 0); return v.length ? v[v.length - 1].dataset.srpPage : ''; });
    opened.push([name, pg, want]);
  }
  await t('NAV-02', 'Owner: each Inventory menu item opens its own screen — the three stock reports open Inventory Valuation, Movement History and COGS (not Product Activity, the R214 shadowing bug)', async () => ({ok: opened.every(([, pg, want]) => pg === want) && !o.errs.length, info: JSON.stringify({opened, errs: o.errs})}));
  await o.ctx.close();
  // Roles.
  const roleCase = async (role, expect) => {
    sql(`INSERT INTO company_members (company_id,user_id,role,status) SELECT '${C}',id,'${role}','active' FROM users WHERE email='editor@gate.test' ON DUPLICATE KEY UPDATE role='${role}',status='active'`);
    const x = await session('editor@gate.test', process.env.GATE_MEMBER_PW); const r = await sideItems(x.p);
    const mod = {stock_keeper: 'Inventory', viewer: 'General ledger'}[role]; let page = null;
    if (mod) { await x.p.locator(`aside.sidebar nav .srp-nav-parent[data-srp-label="${mod}"]`).first().click(); await x.p.waitForTimeout(3000); page = await x.p.evaluate(() => ({sections: [...document.querySelectorAll('[data-module-section-card]')].map(s => s.dataset.moduleSectionCard + ':' + s.querySelectorAll('.srp-sites-module-menu-grid > *:not(.srp-sites-empty)').length), empty: /No options are available/.test(document.querySelector('.stage')?.innerText || '')})); }
    await x.ctx.close();
    return {r, got: norm(r.items), page};
  };
  for (const [role, expect] of [['admin', ALL], ['editor', ['Stocked Items', 'Stock Counts', 'Stock Transfers', 'Purchase Orders', 'Sales Orders', 'Product Activity']], ['stock_keeper', ['Stocked Items', 'Stock Counts', 'Stock Transfers', 'Purchase Orders', 'Sales Orders']], ['viewer', null]]) {
    const {r, got, page} = await roleCase(role, expect);
    if (page) await t('NAV-P-' + role, `${role}: the ${role === 'viewer' ? 'General ledger' : 'Inventory'} module page shows only sections the role can use, with no empty "No options are available" card (R220 L-18)`, async () => ({ok: !page.empty && page.sections.length > 0 && page.sections.every(x => !x.endsWith(':0')), info: JSON.stringify(page)}));
    await t('NAV-R-' + role, expect ? `${role}: Inventory shows exactly the items the role may use (${expect.length})${role === 'stock_keeper' ? ', and no module the role cannot open (R220 R-01)' : ''}` : 'viewer: no Inventory module (viewers have no inventory access)', async () => ({ok: expect ? r.parents.includes('Inventory') && expect.every(n => got.some(g => g.includes(n))) && got.length === expect.length && (role !== 'stock_keeper' || JSON.stringify(r.parents) === JSON.stringify(['Dashboard', 'Inventory'])) : !r.parents.includes('Inventory'), info: JSON.stringify({parents: r.parents, items: got})}));
  }
  // Guided mode and top bar.
  const g = await session('owner@gate.test', process.env.GATE_OWNER_PW, {guided: true}); const gs = await sideItems(g.p);
  await t('NAV-03', 'Owner, Guided mode: Inventory is in the sidebar with its submenu', async () => ({ok: gs.parents.includes('Inventory') && gs.items.length === ALL.length && !g.errs.length, info: JSON.stringify({parents: gs.parents, n: gs.items.length, errs: g.errs})}));
  await g.ctx.close();
  const {S} = await import('./lib.mjs'); const api = new S(); await api.login('owner@gate.test', process.env.GATE_OWNER_PW); api.cid = C;
  const setLayout = l => api.call('agent/interface-preferences', {method: 'PUT', json: {navigationLayout: l}});
  const put = await setLayout('top');
  const tb = await session('owner@gate.test', process.env.GATE_OWNER_PW, {top: true});
  await tb.p.evaluate(() => TeghPortal.refreshNavigation?.()); await tb.p.waitForTimeout(1500);
  const top = await tb.p.evaluate(() => ({layout: document.documentElement.dataset.teghNavigationLayout, labels: [...document.querySelectorAll('.tegh-top-menubar button, .tegh-top-menubar [role=menuitem]')].filter(x => x.getBoundingClientRect().width > 0).map(x => x.textContent.trim().replace(/\s+/g, ' '))}));
  let topItems = [];
  const btn = tb.p.locator('.tegh-top-menubar button').filter({hasText: 'Inventory'}).first();
  if (await btn.count() && !(await btn.isVisible())) { await tb.p.locator('.tegh-top-menubar button', {hasText: 'More'}).first().click(); await tb.p.waitForTimeout(700); const row = tb.p.locator('button,[role=menuitem]').filter({hasText: /^\s*Inventory/}).filter({visible: true}).first(); await row.click(); await tb.p.waitForTimeout(900); topItems = await tb.p.evaluate(() => [...document.querySelectorAll('button,[role=menuitem]')].filter(x => x.getBoundingClientRect().width > 0 && x.closest('[role=menu]')).map(x => x.textContent.trim().replace(/\s+/g, ' '))); }
  else if (await btn.count()) { await btn.click(); await tb.p.waitForTimeout(800); topItems = await tb.p.evaluate(() => [...document.querySelectorAll('[role=menu] button,[role=menu] [role=menuitem],.tegh-top-menu-panel button')].filter(x => x.getBoundingClientRect().width > 0).map(x => x.textContent.trim().replace(/\s+/g, ' '))); }
  await tb.p.screenshot({path: '/srv/gate/ev/shots/r218-inventory-topbar.png'});
  await t('NAV-04', 'Owner, top bar layout: Inventory is in the top menu bar and opens its Activity and Reports items', async () => ({ok: top.layout === 'top' && (top.labels.some(l => /^Inventory/.test(l)) || topItems.length > 0) && ALL.filter(n => topItems.some(x => x.includes(n))).length >= 10 && !tb.errs.length, info: JSON.stringify({put: put.s, layout: top.layout, labels: top.labels.slice(0, 12), topItems: topItems.slice(0, 16), errs: tb.errs})}));
  await tb.ctx.close(); await setLayout('side');
  rec('NAV-X', A, 'suite ran to the end', 'PASS', 'completed');
} catch (e) { rec('NAV-X', A, 'suite ran to the end', 'FAIL', String(e.message || e).slice(0, 500)); }
await b.close();
save('r218nav.json');
