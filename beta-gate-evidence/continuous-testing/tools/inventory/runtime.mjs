// Inventory crawler (built on limits/crawl.mjs). Limits tier, part 3: open EVERY menu item a role can see, the way a person does (sidebar or top bar, phone drawer),
// on a company with large and unusual data, and check each screen: no server error, no browser error, no stuck
// loading, not blank, no "undefined"/"NaN"/"[object Object]"/"Invalid Date" text, no sideways scroll, names with
// HTML in them shown as text (never rendered as markup or run as script), and how long the screen takes.
// Read-only: it opens screens and does not submit forms. A network safety net blocks writes other than preferences.
// Usage: node crawl.mjs <companyId> <role> <mode full|guided> <layout side|top> <theme> <W> <H> <outdir>
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import {S, sql, ORIGIN} from '../lib.mjs'; import {captureScreen} from './capture.mjs'; import fs from 'fs'; import {layoutReview} from '../coverage/layout.mjs'; import {premiumReview} from '../coverage/premium.mjs';
// G-15 (R227): company names are user data. The country-wording check ignores them (synthetic names such as "IN6 TDS").
const COMPANY_NAMES = sql('SELECT name FROM companies').split('\n').map(x => x.trim()).filter(x => x.length >= 3);
const [C, role = 'owner', mode = 'full', layout = 'side', theme = 'light', W = '1440', H = '900', OUT = '/srv/gate/inventory/run'] = process.argv.slice(2);
const screensInv = []; const SHOTS = OUT + '/shots'; fs.mkdirSync(SHOTS, {recursive: true});
const tagRun = `${role}-${mode}-${layout}-${theme}-${W}-${(sql(`SELECT country FROM companies WHERE id='${C}'`) || 'xx').toLowerCase().replace(/[^a-z]+/g, '')}${(sql(`SELECT edition FROM companies WHERE id='${C}'`) || '').trim() === 'IN' ? '-inedition' : ''}`; fs.mkdirSync(OUT, {recursive: true});
const COUNTRY = sql(`SELECT country FROM companies WHERE id='${C}'`) || ''; const EDITION = (sql(`SELECT edition FROM companies WHERE id='${C}'`) || '').trim(); const COUNTRY_TAG = COUNTRY.trim() + (EDITION === 'IN' ? ' (India edition)' : ''); // R225: the India edition is its own matrix value // R222 premium review: wording must fit the company's country
const findings = [], visited = []; const seen = new Set();
const note = (kind, where, detail, extra = {}) => { const sig = kind + '|' + where + '|' + String(detail).replace(/\d+/g, '#').slice(0, 120); if (seen.has(sig)) return null; seen.add(sig); const f = {kind, where, detail: String(detail).slice(0, 600), ...extra}; findings.push(f); return f; };
let email = 'owner@gate.test', pw = process.env.GATE_OWNER_PW;
if (role !== 'owner') { pw = process.env.GATE_MEMBER_PW;
  // G-21 (R228): each member role signs in as its own synthetic user, so configurations crawled at the same time never change
  // each other's role (the stock keeper run had turned the editor's run into a stock keeper's). Same password as the editor.
  email = role === 'editor' ? 'editor@gate.test' : `${role.replace(/_/g, '-')}@gate.test`;
  if (email !== 'editor@gate.test') sql(`INSERT IGNORE INTO users (id,email,display_name,password_hash,active,platform_role,account_plan,signup_source,terms_accepted_at) SELECT CONCAT('user_',MD5('${email}')),'${email}','Crawl ${role}',password_hash,1,'member',account_plan,'invitation',terms_accepted_at FROM users WHERE email='editor@gate.test'`);
  // G-18 (R228): the stock-keeper role is added to the role column by the app the first time it is assigned. On a newly
  // installed database the direct insert is refused, so the owner assigns it through the app (Change role), as a person would.
  const direct = role !== 'stock_keeper'; sql(`INSERT INTO company_members (company_id,user_id,role,status) SELECT '${C}',id,'${direct ? role : 'editor'}','active' FROM users WHERE email='${email}' ON DUPLICATE KEY UPDATE role='${direct ? role : 'editor'}',status='active'`);
  if (!direct) { const own = new S(); await own.login('owner@gate.test', process.env.GATE_OWNER_PW); own.cid = C; const mid = sql(`SELECT id FROM users WHERE email='${email}'`);
    const r = await own.call('platform/members', {method: 'POST', json: {action: 'change_role', memberId: mid, role: 'stock_keeper'}}); if (r.s !== 200) throw new Error('change_role ' + r.s + ' ' + JSON.stringify(r.b).slice(0, 200)); } }
const api = new S(); await api.login(email, pw); api.cid = C;
await api.call('agent/interface-preferences', {method: 'PUT', json: {navigationLayout: layout}});
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const ctx = await b.newContext({viewport: {width: +W, height: +H}, colorScheme: theme, ignoreHTTPSErrors: true, acceptDownloads: true}); const shiftMs = Number(process.env.GATE_CLOCK_SHIFT_SECONDS || 0) * 1000; if (shiftMs > 0) { await ctx.clock.install({time: Date.now() - shiftMs}); await ctx.clock.resume(); } const p = await ctx.newPage();
let cur = 'sign-in'; const errs = [];
const OK_WRITE = /agent\/(interface-preferences|learning-signal)|command-centre\/resolve|preferences|auth\/(login|mfa\/verify|client-incident)|startup\/prepare|activity-feed|onboarding|requested-downloads|report-builder\/run|insights\/(ask|bank-suggestions)|native-agent\/opportunistic|contextual-assistance|operations\/dashboard/;
await p.route('**/api/**', async r => { const q = r.request(), u = decodeURIComponent(q.url()); if (q.method() !== 'GET' && !OK_WRITE.test(u)) { if (!globalThis.__sweeping) note('screen wrote data on open', cur, `${q.method()} ${u.replace(/^.*route=/, '').slice(0, 100)}`); return r.fulfill({status: 403, contentType: 'application/json', body: '{"error":"Blocked by the crawler (read-only).","code":"crawl_blocked"}'}); } return r.continue(); });
// G-26 (R229): a 404 route_not_found means the screen asked for an API route that does not exist (V-62); report it too.
p.on('response', async res => { const u = decodeURIComponent(res.url()); if (/\/api\//.test(u) && res.status() === 404) { let b = ''; try { b = await res.text(); } catch (e) {} if (/route_not_found/.test(b)) note('missing route', cur, `404 ${res.request().method()} ${u.replace(/^.*route=/, '').slice(0, 120)}`); return; }
  if (!/\/api\//.test(u) || res.status() < 500) return; let t = ''; try { t = (await res.text()).slice(0, 200); } catch (e) {} note('server error', cur, `${res.status()} ${res.request().method()} ${u.replace(/^.*route=/, '').slice(0, 120)} ${t}`); });
p.on('pageerror', e => { errs.push(e.message); note('browser error', cur, e.message.slice(0, 300), {stack: String(e.stack || '').slice(0, 700)}); });
p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|favicon|status of 4\d\d|crawl_blocked/.test(m.text())) note('console error', cur, m.text().slice(0, 300)); });
p.on('dialog', d => d.dismiss().catch(() => {})); p.on('popup', pp => pp.close().catch(() => {}));
await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
await p.goto(ORIGIN + '/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
const uid = sql(`SELECT id FROM users WHERE email='${email}'`);
await p.evaluate(([id, k, g]) => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); localStorage.setItem(k, g); }, [C, `tegh-experience-mode-v2:${uid}:${C}`, mode === 'guided' ? 'owner' : 'accountant']);
await p.fill('#sr-login-form input[name=email]', email); await p.fill('#sr-login-form input[name=password]', pw); await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 90000}); await p.waitForTimeout(2500);
const gotMode = await p.evaluate(() => document.documentElement.dataset.bookkeepingMode), gotLayout = await p.evaluate(() => document.documentElement.dataset.teghNavigationLayout);
// R246: Guided mode is for Canadian companies only, so on any other company a guided request must give full accounting.
const wantGuided = mode === 'guided' && /^canada$/i.test(COUNTRY.trim());
if (mode === 'guided' && !wantGuided && gotMode === 'guided') note('guided mode on a non-Canadian company', 'start', `${COUNTRY} company opened in Guided mode`);
else if (wantGuided !== (gotMode === 'guided') && !(mode === 'guided' && !wantGuided)) note('mode not applied', 'start', `wanted ${mode}, page ${gotMode}`);

async function settle(t0) {
  // Wait until nothing on screen is busy and the network is quiet, up to 25 s.
  let quiet = 0;
  for (let i = 0; i < 100; i++) {
    // R224: also wait while a screen still says it is loading (V-08 was captured before the dashboard chart finished).
    // R242: Report Builder's "Loading what you can report on" too (round r242a captured it mid-load at 1920).
    const busy = await p.evaluate(() => [...document.querySelectorAll('[aria-busy="true"],.is-loading,.srp-loading,.r23-loading,.rb-loading')].some(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight; }) || /Loading posted period|Generating current report|Preparing the complete report|Loading the complete|Loading what you can report on/i.test(document.querySelector('.srp-page:last-of-type,.stage')?.innerText || '')).catch(() => false);
    quiet = busy ? 0 : quiet + 1; if (quiet >= 3 && Date.now() - t0 > 700) return {ms: Date.now() - t0, stuck: false};
    await p.waitForTimeout(250);
  }
  return {ms: Date.now() - t0, stuck: true};
}
async function inspect(where, ms, stuck) {
  const r = await p.evaluate(() => {
    const main = document.querySelector('.stage') || document.body;
    const vis = e => { const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && r.width > 0 && r.height > 0; };
    const text = main.innerText || '';
    const bad = [...text.matchAll(/(^|[^A-Za-z])(undefined|NaN|\[object Object\]|Invalid Date|null null)([^A-Za-z]|$)/g)].map(m => m[2]);
    const ctxt = bad.length ? text.slice(Math.max(0, text.search(/undefined|NaN|\[object Object\]|Invalid Date|null null/) - 80), text.search(/undefined|NaN|\[object Object\]|Invalid Date|null null/) + 60).replace(/\s+/g, ' ') : '';
    const sx = document.scrollingElement.scrollWidth - innerWidth;
    const wide = sx > 2 ? [...main.querySelectorAll('*')].filter(e => vis(e) && e.getBoundingClientRect().right > innerWidth + 2 && !e.closest('[style*="overflow"],.r23-table-host,.table-wrap,table,pre,.tegh-scroll-x')).slice(0, 3).map(e => e.tagName + '.' + String(e.className).slice(0, 40)) : [];
    const markup = [...main.querySelectorAll('b,i')].some(e => /^Bold$|^Co$/.test(e.textContent.trim()));
    return {len: text.trim().length, bad: [...new Set(bad)], ctxt, sx, wide, markup, xss: !!window.__xss, title: ([...main.querySelectorAll('h1,h2')].find(vis)?.textContent || '').trim().slice(0, 80)};
  }).catch(e => ({err: String(e.message)}));
  visited.push({where, ms, stuck, title: r.title, len: r.len});
  // Inventory: every control, field, table and state on this screen, plus a full-page screenshot for visual review.
  if (!stuck) { const inv = await p.evaluate(captureScreen).catch(e => ({error: String(e.message).slice(0, 200)})); const shotFile = `${SHOTS}/${tagRun}-${String(visited.length).padStart(3, '0')}.png`; await p.screenshot({path: shotFile, fullPage: true}).catch(() => {}); screensInv.push({where, ms, ...inv, shot: shotFile}); }
  const shot = async k => { const f = `${OUT}/${tagRun}-${visited.length}-${k}.png`.replace(/\s+/g, '_'); await p.screenshot({path: f}).catch(() => {}); return f; };
  if (!stuck) { const L = await p.evaluate(layoutReview).catch(() => ({issues: []})); for (const i of L.issues) note('layout: ' + i.kind, where, i.detail, {shot: await shot('layout')}); }
  if (!stuck) { const Q = await p.evaluate(premiumReview, {country: COUNTRY, names: COMPANY_NAMES}).catch(() => ({issues: []})); for (const i of Q.issues) note('premium: ' + i.kind, where, i.detail, {shot: await shot('premium')}); } // R222
  if (stuck) note('stuck loading', where, `still busy after ${ms} ms`, {shot: await shot('stuck')});
  else if (ms > 8000) note('slow screen', where, `${ms} ms`);
  if (r.len !== undefined && r.len < 30) note('blank screen', where, `only ${r.len} characters`, {shot: await shot('blank')});
  if (r.bad?.length) note('broken text', where, `${r.bad.join(',')}: …${r.ctxt}…`, {shot: await shot('text')});
  if (r.sx > 2 && r.wide?.length) note('sideways scroll', where, `${r.sx}px wider than the screen: ${r.wide.join(' ')}`, {shot: await shot('wide')});
  if (r.markup) note('HTML in a name was rendered as markup', where, 'a customer named "<b>Bold</b> & <i>Co</i>" shows bold/italic elements', {shot: await shot('markup')});
  if (r.xss) note('script in data ran', where, 'window.__xss was set by a memo containing <script>', {shot: await shot('xss')});
}

// Deterministic control sweep (SWEEP=1): on each screen, activate every visible, enabled control once and record what
// happened. A control with no visible effect, no request, no dialog and no download is a dead control.
const SWEEP = process.env.SWEEP === '1'; const sweepLog = []; const sweptSig = new Set(); let sweepCapped = 0; let netCount = 0, dlCount = 0, dialogCount = 0;
p.on('request', r => { if (/\/api\//.test(r.url())) netCount++; }); p.on('download', () => dlCount++); p.on('dialog', () => dialogCount++);
const SKIP = /sign out|log out|delete (this )?company|close (the )?company|switch company|leave company|reset (all|everything)|erase|wipe/i;
const TAG = () => { const page = [...document.querySelectorAll('.srp-page')].filter(x => x.getBoundingClientRect().width > 0).pop() || document.querySelector('.stage'); const vis = e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && r.width > 0 && r.height > 0; };
    document.querySelectorAll('[data-inv-idx]').forEach(e => e.removeAttribute('data-inv-idx'));
    const els = [...page.querySelectorAll('button,a[href],[role=button],[role=tab],summary,select,input[type=checkbox],input[type=radio]')].filter(e => vis(e) && !e.disabled && e.getAttribute('aria-disabled') !== 'true' && !e.closest('aside.sidebar,.topbar,.tegh-top-menubar'));
    const seen = {}; return els.map((e, i) => { e.dataset.invIdx = String(i); const label = (e.getAttribute('aria-label') || e.innerText || e.value || e.title || e.name || '').replace(/\s+/g, ' ').trim().slice(0, 60); const sig = e.tagName.toLowerCase() + '|' + label; seen[sig] = (seen[sig] || 0) + 1; return {i, sig, nth: seen[sig], tag: e.tagName.toLowerCase(), type: e.type || '', label, submit: e.type === 'submit' || (e.tagName === 'BUTTON' && !!e.closest('form') && !e.getAttribute('type'))}; }); };
const OVERLAYS = () => document.querySelectorAll('dialog[open],[role=dialog]:not([hidden]),.srp-modal:not([hidden]),.tegh-overlay-surface:not([hidden]),details[open]>:not(summary),[role=menu]:not([hidden])').length;
async function sweepScreen(where, reopen) {
  globalThis.__sweeping = true; try {
  const list = await p.evaluate(TAG);
  if (list.length > 45) { sweepCapped += list.length - 45; sweepLog.push({where, result: `capped: ${list.length - 45} further controls on this screen not activated`}); }
  for (const c of list.slice(0, 45)) {
    const sig = c.tag + '|' + c.label; if (c.label && sweptSig.has(sig)) { sweepLog.push({where, ...c, result: 'same control already activated on another screen'}); continue; } sweptSig.add(sig);
    if (SKIP.test(c.label)) { sweepLog.push({where, ...c, result: 'skipped (global action)'}); continue; }
    if (c.tag === 'select') { sweepLog.push({where, ...c, result: 'dropdown (options checked by the forms tier)'}); continue; }
    const now0 = await p.evaluate(TAG); const match = now0.find(x => x.sig === c.sig && x.nth === c.nth); if (!match) { sweepLog.push({where, ...c, result: 'not on the screen after the previous control (screen changed)'}); continue; }
    const loc = p.locator(`[data-inv-idx="${match.i}"]`).first();
    const before = await p.evaluate(() => { window.__invMut = 0; const o = new MutationObserver(m => { window.__invMut += m.length; }); o.observe(document.body, {subtree: true, childList: true, attributes: true, characterData: true}); window.__invObs = o; return {key: [...document.querySelectorAll('.srp-page')].filter(x => x.getBoundingClientRect().width > 0).pop()?.dataset.srpPage || '', hash: location.hash, overlays: document.querySelectorAll('dialog[open],[role=dialog]:not([hidden]),.srp-modal:not([hidden]),.tegh-overlay-surface:not([hidden]),details[open]>:not(summary),[role=menu]:not([hidden])').length}; });
    const n0 = netCount, d0 = dlCount, g0 = dialogCount, e0 = errs.length; let clickErr = '';
    try { await loc.click({timeout: 3000}); } catch (e) { clickErr = String(e.message).split('\n')[0].slice(0, 120); }
    await p.waitForTimeout(550);
    const after = await p.evaluate(() => { window.__invObs?.disconnect(); return {mut: window.__invMut, key: [...document.querySelectorAll('.srp-page')].filter(x => x.getBoundingClientRect().width > 0).pop()?.dataset.srpPage || '', hash: location.hash, overlays: document.querySelectorAll('dialog[open],[role=dialog]:not([hidden]),.srp-modal:not([hidden]),.tegh-overlay-surface:not([hidden]),details[open]>:not(summary),[role=menu]:not([hidden])').length}; });
    const effect = clickErr ? 'not clickable: ' + clickErr : after.key !== before.key || after.hash !== before.hash ? 'navigated to ' + (after.key || after.hash) : after.overlays > before.overlays ? 'opened a dialog or menu' : dlCount > d0 ? 'download' : dialogCount > g0 ? 'browser dialog' : netCount > n0 ? 'request sent' : after.mut > 0 ? 'screen changed' : 'NO EFFECT';
    const r = {where, ...c, result: effect, browserErrors: errs.slice(e0)}; sweepLog.push(r);
    if (effect === 'NO EFFECT' && !c.submit) note('dead control', where, `"${c.label}" (${c.tag}) did nothing: no change on screen, no request, no dialog`);
    if (errs.length > e0) note('control raised a browser error', where, `"${c.label}": ${errs.slice(e0).join(' | ').slice(0, 200)}`);
    await p.keyboard.press('Escape').catch(() => {}); await p.waitForTimeout(150); await p.keyboard.press('Escape').catch(() => {});
    const now = await p.evaluate(() => [...document.querySelectorAll('.srp-page')].filter(x => x.getBoundingClientRect().width > 0).pop()?.dataset.srpPage || '');
    if (now !== before.key) { try { await reopen(); await settle(Date.now()); } catch (e) { sweepLog.push({where, result: 'could not reopen the screen: ' + String(e.message).slice(0, 100)}); break; } }
  }
  } finally { globalThis.__sweeping = false; }
}
const openDrawer = async () => { const m = p.locator('.r19-mobile-menu'); if (await m.count() && await m.first().isVisible()) { const open = await p.evaluate(() => { const s = document.querySelector('aside.sidebar'); return s && s.getBoundingClientRect().width > 0 && s.getBoundingClientRect().left >= 0; }); if (!open) { await m.first().click(); await p.waitForTimeout(500); } } };
const closeOverlays = async () => { await p.keyboard.press('Escape').catch(() => {}); await p.waitForTimeout(150); };

async function sideItems() {
  await openDrawer();
  const parents = await p.evaluate(() => [...document.querySelectorAll('aside.sidebar nav .srp-nav-parent')].filter(x => !x.hidden && getComputedStyle(x).display !== 'none').map(x => x.dataset.srpLabel || x.textContent.trim()));
  const out = [];
  for (const par of parents) {
    const loc = p.locator(`aside.sidebar nav .srp-nav-parent[data-srp-label="${par}"]`);
    await openDrawer();
    if (await loc.getAttribute('aria-expanded') !== 'true') await loc.click({timeout: 5000}).catch(() => {}); await p.waitForTimeout(400);
    const inline = await p.evaluate(par => { const el = document.querySelector(`aside.sidebar nav .srp-nav-parent[data-srp-label="${par}"]`); return (el?.nextElementSibling?.getBoundingClientRect().height || 0) > 0; }, par);
    if (!inline) {
      // Phone: the module opens its own page of cards (Activity and Reports tabs) instead of a submenu.
      await p.waitForTimeout(900); const cards = [];
      const grab = async tab => { for (const c of await p.evaluate(() => [...document.querySelectorAll('.stage [data-module-action-id]')].filter(e => e.getBoundingClientRect().width > 0).map(e => (e.querySelector('strong,h3,b:not(:first-child)')?.textContent || e.textContent).trim().replace(/\s+/g, ' ').replace(/^\d+/, '').slice(0, 50)))) if (!cards.some(x => x[1] === c)) cards.push([tab, c]); };
      await grab(null);
      for (const tb of await p.evaluate(() => [...document.querySelectorAll('.stage [role=tab]')].filter(x => x.getBoundingClientRect().width > 0 && x.getAttribute('aria-selected') !== 'true').map(x => x.textContent.trim()))) { await p.locator('.stage [role=tab]').filter({hasText: tb}).first().click().catch(() => {}); await p.waitForTimeout(600); await grab(tb); }
      out.push([par, null]); for (const [tab, c] of cards) out.push([par, {card: c, tab}]);
      continue;
    }
    const items = await p.evaluate(par => { const el = document.querySelector(`aside.sidebar nav .srp-nav-parent[data-srp-label="${par}"]`); const sub = el?.nextElementSibling; return sub ? [...sub.querySelectorAll('button')].filter(x => !x.hidden && getComputedStyle(x).display !== 'none').map(x => x.textContent.trim().replace(/\s+/g, ' ')) : []; }, par);
    if (!items.length) out.push([par, null]); else for (const it of items) out.push([par, it]);
  }
  return out;
}
async function clickSide(par, it) {
  await openDrawer();
  const loc = p.locator(`aside.sidebar nav .srp-nav-parent[data-srp-label="${par}"]`);
  if (it === null) { await loc.click({timeout: 5000}); return; }
  if (typeof it === 'object') { await loc.click({timeout: 5000}); await p.waitForTimeout(900); if (it.tab) { await p.locator('.stage [role=tab]').filter({hasText: it.tab}).first().click({timeout: 4000}); await p.waitForTimeout(500); } const card = p.locator('.stage [data-module-action-id]').filter({hasText: it.card}).filter({visible: true}).first(); await card.scrollIntoViewIfNeeded({timeout: 3000}).catch(() => {}); await card.click({timeout: 5000}); return; }
  if (await loc.getAttribute('aria-expanded') !== 'true') { await loc.click({timeout: 5000}); await p.waitForTimeout(300); }
  const btn = loc.locator('xpath=following-sibling::*[1]').locator('button').filter({hasText: it}).first();
  await btn.scrollIntoViewIfNeeded({timeout: 3000}).catch(() => {}); await btn.click({timeout: 5000});
}
async function topModules() { return p.evaluate(() => [...document.querySelectorAll('.tegh-top-menubar > * button, .tegh-top-menubar button')].filter(x => x.getBoundingClientRect().width > 0).map(x => x.textContent.trim().replace(/\s+/g, ' ')).filter((v, i, a) => v && a.indexOf(v) === i)); }
async function openTop(mod) {
  await closeOverlays();
  const rx = s => new RegExp('^\\s*' + s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$');
  const btn = p.locator('.tegh-top-menubar button').filter({hasText: rx(mod)}).filter({visible: true}).first();
  if (await btn.count() && await btn.isVisible()) { await btn.click({timeout: 5000}); }
  else { await p.locator('.tegh-top-menubar button', {hasText: 'More'}).first().click({timeout: 5000}); await p.waitForTimeout(400); await p.locator('button,[role=menuitem]').filter({hasText: new RegExp('^\\s*' + mod.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))}).filter({visible: true}).first().click({timeout: 5000}); }
  await p.waitForTimeout(500);
  return p.evaluate(() => [...document.querySelectorAll('[role=menu] button,[role=menu] [role=menuitem],.tegh-top-menu-panel button')].filter(x => x.getBoundingClientRect().width > 0).map(x => x.textContent.trim().replace(/\s+/g, ' ')).filter((v, i, a) => v && a.indexOf(v) === i));
}

// On each screen: run a report form once, then open each tab, like a person exploring the page.
async function extras(base) {
  const gen = p.locator('.stage form[data-report-period] button[type=submit]').filter({visible: true}).first();
  if (await gen.count()) { cur = base + ' › Generate Report'; const t0 = Date.now(); await gen.click({timeout: 4000}).catch(() => {}); const s = await settle(t0); await inspect(cur, s.ms, s.stuck); count++; }
  const tabs = await p.evaluate(() => [...document.querySelectorAll('.stage [role=tab]')].filter(x => x.getBoundingClientRect().width > 0 && x.getAttribute('aria-selected') !== 'true').map(x => x.textContent.trim().replace(/\s+/g, ' ')).slice(0, 8));
  for (const tb of tabs) { cur = base + ' › tab ' + tb; try { const t0 = Date.now(); await p.locator('.stage [role=tab]').filter({hasText: tb}).filter({visible: true}).first().click({timeout: 4000}); const s = await settle(t0); await inspect(cur, s.ms, s.stuck); count++; } catch (e) { note('tab could not be opened', cur, String(e.message).split('\n')[0].slice(0, 160)); } }
}
const t0all = Date.now(); let count = 0;
if (layout === 'side' || gotLayout !== 'top') {
  if (layout === 'top' && gotLayout !== 'top') note('top bar layout not applied', 'start', `page layout ${gotLayout}`);
  const items = await sideItems(); fs.writeFileSync(`${OUT}/${tagRun}-menu.json`, JSON.stringify(items));
  for (const [par, it] of items) {
    cur = `${par} › ${it === null ? '(module page)' : typeof it === 'object' ? (it.tab ? it.tab + ' › ' : '') + it.card : it}`; errs.length = 0;
    try { const t0 = Date.now(); await clickSide(par, it); const s = await settle(t0); await inspect(cur, s.ms, s.stuck); count++; if (SWEEP && !s.stuck && par !== 'Reports') await sweepScreen(cur, () => clickSide(par, it)); await extras(cur); }
    catch (e) { note('menu item could not be opened', cur, String(e.message).split('\n')[0].slice(0, 200)); }
    await closeOverlays();
  }
  // Every report in the Reports catalogue.
  const rep = items.find(([par]) => par === 'Reports');
  if (rep && SWEEP) { /* R224: a clean start, not a reload that reopens the last swept screen from its #tegh= link */ await p.goto(ORIGIN + '/app.html', {waitUntil: 'networkidle'}).catch(() => {}); await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar'), null, {timeout: 60000}).catch(() => {}); await p.waitForTimeout(2000); }
  if (rep) {
    await clickSide('Reports', rep[1]); await settle(Date.now());
    const cards = await p.evaluate(() => [...document.querySelectorAll('.stage [data-report]')].filter(x => !x.hidden).map(x => [x.dataset.report, (x.querySelector('h3,strong,b')?.textContent || x.textContent).trim().replace(/\s+/g, ' ').slice(0, 60)]));
    for (const [idx, name] of cards) {
      cur = `Reports › ${name}`; errs.length = 0;
      try { const go = async () => { await p.evaluate(() => TeghPortal.openReports()); await settle(Date.now()); await p.locator(`.stage [data-report="${idx}"]`).filter({visible: true}).first().click({timeout: 8000}); }; const t0 = Date.now(); await go(); const s = await settle(t0); await inspect(cur, s.ms, s.stuck); count++; if (SWEEP && !s.stuck) await sweepScreen(cur, go); await extras(cur); }
      catch (e) { const shot = `${SHOTS}/${tagRun}-report-fail-${String(visited.length).padStart(3, '0')}.png`; await p.screenshot({path: shot}).catch(() => {}); const top = await p.evaluate(() => { const c = document.querySelector('.stage [data-report]'); if (!c) return 'no card'; const r = c.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e ? (e.closest('[class]')?.className || e.tagName).toString().slice(0, 80) : 'nothing'; }).catch(() => ''); note('report could not be opened', cur, String(e.message).split('\n')[0].slice(0, 160) + ' | on top: ' + top, {shot}); }
      await closeOverlays();
    }
  }
} else {
  const mods = (await topModules()).filter(m => !/^More/.test(m));
  const all = [...mods]; await p.locator('.tegh-top-menubar button', {hasText: 'More'}).first().click({timeout: 3000}).then(async () => { await p.waitForTimeout(400); const extra = await p.evaluate(() => [...document.querySelectorAll('[role=menu] button,[role=menu] [role=menuitem]')].filter(x => x.getBoundingClientRect().width > 0).map(x => x.textContent.trim().replace(/\s+/g, ' '))); for (const x of extra) if (!all.includes(x)) all.push(x); }).catch(() => {});
  await closeOverlays();
  for (const mod of all) {
    let items = []; try { items = await openTop(mod); } catch (e) { note('top bar module could not be opened', mod, String(e.message).split('\n')[0].slice(0, 200)); continue; }
    await closeOverlays();
    for (const it of items) {
      cur = `top: ${mod} › ${it}`; errs.length = 0;
      try { await openTop(mod); const t0 = Date.now(); await p.locator('[role=menu] button,[role=menu] [role=menuitem],.tegh-top-menu-panel button').filter({hasText: it}).filter({visible: true}).first().click({timeout: 5000}); const s = await settle(t0); await inspect(cur, s.ms, s.stuck); count++; }
      catch (e) { note('menu item could not be opened', cur, String(e.message).split('\n')[0].slice(0, 200)); }
      await closeOverlays();
    }
  }
}
// R224: screens the source defines but no menu reached are opened directly by their route (the app's own deep links,
// #tegh=<route>), the way a bookmarked or shared link opens them. Writes stay blocked by the safety net above.
if (process.env.DEEP !== '0') {
  let st = null; try { st = JSON.parse(fs.readFileSync(process.env.GATE_STATIC || '/srv/gate/inventory/static.json', 'utf8')); } catch {}
  const got = new Set(screensInv.map(x => x.key).filter(Boolean)); const skip = /^(company-delete|platform-|system-incidents|qa-guardian|site-release-settings)/;
  for (const sc of (st?.screens || [])) {
    if (got.has(sc.key) || skip.test(sc.key)) continue;
    cur = `route: ${sc.key}`; errs.length = 0;
    try {
      await closeOverlays(); const t0 = Date.now();
      await p.evaluate(k => { history.replaceState({...(history.state || {}), teghRoute: k}, '', location.pathname + location.search + '#tegh=' + encodeURIComponent(k)); window.dispatchEvent(new PopStateEvent('popstate', {state: {teghRoute: k}})); }, sc.key);
      const s = await settle(t0); const opened = await p.evaluate(() => [...document.querySelectorAll('.srp-page')].pop()?.dataset.srpPage || '');
      if (opened === sc.key || opened.startsWith(sc.key)) { await inspect(cur, s.ms, s.stuck); count++; got.add(sc.key); }
      else screensInv.push({where: cur, key: '', deepLink: {route: sc.key, opened: opened || '(none)'}});
    } catch (e) { note('route could not be opened', cur, String(e.message).split('\n')[0].slice(0, 200)); }
  }
}
await api.call('agent/interface-preferences', {method: 'PUT', json: {navigationLayout: 'side'}});
const slowest = [...visited].sort((a, b) => b.ms - a.ms).slice(0, 5).map(v => `${v.where} ${v.ms}ms`);
fs.writeFileSync(`${OUT}/${tagRun}-findings.json`, JSON.stringify({findings, visited}, null, 1)); if (SWEEP) fs.writeFileSync(`${OUT}/${tagRun}-sweep.json`, JSON.stringify(sweepLog, null, 1)); fs.writeFileSync(`${OUT}/${tagRun}-inventory.json`, JSON.stringify({config: {company: C, country: COUNTRY_TAG, role, mode, layout, theme, width: +W, height: +H}, screens: screensInv}, null, 1));
console.log(JSON.stringify({run: tagRun, company: C, screens: count, minutes: Math.round((Date.now() - t0all) / 60000), slowest, findings: findings.map(f => ({kind: f.kind, where: f.where, detail: f.detail.slice(0, 300), shot: f.shot}))}));
await b.close();
