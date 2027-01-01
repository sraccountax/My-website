// Stage A proof tool: the computed style of every element (and its ::before / ::after) on every menu screen, so a style-sheet
// change can be shown to change nothing (or exactly what was intended). Stricter than Q7 pictures: it sees elements below
// the fold, colours a picture rounds away and properties that only show on hover-free layout.
// usage: . gate2-env.sh; . test-creds.env; node style-snapshot.mjs <companyId> <menu.json> <out.json.gz> [light|dark] [width]
// compare: node style-snapshot.mjs --diff <a.json.gz> <b.json.gz> [maxLines]
import fs from 'fs';
import zlib from 'zlib';
const args = process.argv.slice(2);
if (args[0] === '--diff') {
  const [, fa, fb, maxS = '40'] = args, max = +maxS;
  const A = JSON.parse(zlib.gunzipSync(fs.readFileSync(fa))), Bv = JSON.parse(zlib.gunzipSync(fs.readFileSync(fb)));
  const props = A.props;
  const style = (D, h) => (D.styles[h] || '').split('\u0001');
  let screens = 0, same = 0, lines = 0; const diffScreens = [];
  for (const sa of A.screens) {
    const sb = Bv.screens.find(x => x.where === sa.where); screens++;
    if (!sb) { diffScreens.push({ where: sa.where, missing: true }); continue; }
    if (sa.skipped || sb.skipped) { diffScreens.push({ where: sa.where, skipped: true }); continue; }
    const mb = new Map(sb.els.map(e => [e[0], e]));
    const ma = new Map(sa.els.map(e => [e[0], e]));
    const d = { where: sa.where, onlyA: 0, onlyB: 0, changed: 0, props: {} };
    for (const ea of sa.els) {
      const eb = mb.get(ea[0]); if (!eb) { d.onlyA++; continue; }
      for (let k = 1; k <= 3; k++) {
        if (ea[k] === eb[k]) continue;
        const va = style(A, ea[k]), vb = style(Bv, eb[k]); d.changed++;
        va.forEach((v, i) => { if (v !== vb[i]) { const key = (k === 1 ? '' : k === 2 ? '::before ' : '::after ') + props[i]; (d.props[key] ||= { n: 0, ex: [] }).n++; if (d.props[key].ex.length < 2) d.props[key].ex.push(`${ea[0]} ${ea[4] || ''}: ${v} → ${vb[i]}`); } });
      }
    }
    for (const eb of sb.els) if (!ma.has(eb[0])) d.onlyB++;
    if (!d.onlyA && !d.onlyB && !d.changed) same++; else diffScreens.push(d);
  }
  console.log(JSON.stringify({ screens, same, differ: diffScreens.length }));
  for (const d of diffScreens) {
    if (lines++ >= max) break;
    console.log(`- ${d.where}: ${d.missing ? 'missing in B' : d.skipped ? 'skipped' : `${d.changed} element styles changed, ${d.onlyA} only in A, ${d.onlyB} only in B`}`);
    for (const [k, v] of Object.entries(d.props || {}).slice(0, 6)) console.log(`    ${k} ×${v.n}  e.g. ${v.ex.join(' | ')}`);
  }
  process.exit(diffScreens.length ? 1 : 0);
}
const { openItem } = await import('/srv/gate/t/open-item.mjs');
const { signInStates, appStates } = await import(new URL('./extra-states.mjs', import.meta.url));
const { chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const [cid, menuFile, outFile, scheme = 'light', width = '1440'] = args;
const B = 'https://gate.test:8445', W = +width, H = W < 600 ? 844 : 900;
const menu = process.env.ROUTES_ONLY === '1' ? [] : JSON.parse(fs.readFileSync(menuFile, 'utf8')).filter(([m, a]) => a);
const label = a => typeof a === 'object' ? (a.tab ? a.tab + ' › ' : '') + String(a.card).replace(/([a-z])([A-Z])/, '$1 ¦ $2').split(' ¦ ')[0] : a;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1', '--font-render-hinting=none', '--disable-lcd-text'] });
const ctx = await b.newContext({ viewport: { width: W, height: H }, ignoreHTTPSErrors: true, colorScheme: scheme, reducedMotion: 'reduce', ...(W < 600 ? { isMobile: true, hasTouch: true } : {}) });
if (process.env.CSS_DIR) await ctx.route(/\/assets\/[^/?]+\.css(\?|$)/, async route => { // candidate style sheets, served without touching the server
  const f = `${process.env.CSS_DIR}/${new URL(route.request().url()).pathname.split('/').pop()}`;
  return fs.existsSync(f) ? route.fulfill({ status: 200, contentType: 'text/css', body: fs.readFileSync(f) }) : route.continue();
});
if (process.env.JS_DIR) await ctx.route(/\/assets\/[^/?]+\.js(\?|$)/, route => { // candidate scripts (bug-fix copies), served without touching the server
  const f = `${process.env.JS_DIR}/${new URL(route.request().url()).pathname.split('/').pop()}`;
  return fs.existsSync(f) ? route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(f) }) : route.continue();
});
if (process.env.APP_HTML) await ctx.route(/\/app\.html(\?|$)/, route => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fs.readFileSync(process.env.APP_HTML) })); // candidate app.html (its inline <style>), served without touching the server
// A4 L3: INLINE_TRACE=<file> records every inline style the app sets (style attribute or element.style from script, with the
// script line) and every [style] element present at each captured state, so each !important flag can be checked against them.
const TRACE = {}; if (process.env.INLINE_TRACE) await ctx.addInitScript(() => { const own = new WeakMap(), log = new Map();
  for (const P of [HTMLElement.prototype, SVGElement.prototype]) { const d = Object.getOwnPropertyDescriptor(P, 'style'); if (!d || !d.get) continue;
    Object.defineProperty(P, 'style', { ...d, get() { const s = d.get.call(this); own.set(s, this); return s; } }); }
  const rec = (decl, prop) => { const el = own.get(decl); const st = (new Error().stack || '').split('\n').slice(3).join(' ');
    const m = st.match(/\/(assets\/[^?:)\s]+|app\.html)[^:\s]*:(\d+):(\d+)/); const site = m ? `${m[1]}:${m[2]}` : '?';
    const k = `js|${site}|${prop}|${el ? el.tagName.toLowerCase() + [...el.classList].map(c => '.' + c).join('') : '?'}`; log.set(k, (log.get(k) || 0) + 1); };
  const C = CSSStyleDeclaration.prototype; for (const n of Object.getOwnPropertyNames(C)) { const d = Object.getOwnPropertyDescriptor(C, n); if (!d || !d.set) continue;
    Object.defineProperty(C, n, { ...d, set(v) { rec(this, n === 'cssText' ? 'cssText:' + String(v).replace(/\s+/g, '').slice(0, 160) : n); return d.set.call(this, v); } }); }
  const sp = C.setProperty; C.setProperty = function (p, ...a) { rec(this, p); return sp.call(this, p, ...a); };
  window.__inlLog = () => [...log.entries()]; });
const p = await ctx.newPage();
// A4 L3: CONFLICTS=<layerize report.json> lists, at every captured state, each element whose inline style sets a property
// (longhands compared) that a converted declaration matching that element also sets: the cases where conversion changes
// the winner. Dynamic pseudo-classes are dropped from selectors (so :hover rules count), pseudo-element rules are skipped.
const CONF = {}; const CDECLS = process.env.CONFLICTS ? JSON.parse(fs.readFileSync(process.env.CONFLICTS, 'utf8')).decls : null;
const conflictScan = async where => { if (!CDECLS) return; const r = await p.evaluate(decls => {
    const probe = document.createElement('div'), longs = new Map();
    const longhands = (prop, value) => { const k = prop + ':' + value; if (longs.has(k)) return longs.get(k); probe.removeAttribute('style'); probe.style.setProperty(prop, value);
      const l = probe.style.length ? [...Array(probe.style.length)].map((_, i) => probe.style[i]) : [prop]; longs.set(k, l); return l; };
    const ctxOk = at => { for (const m of at.matchAll(/@(media|supports) ([^@]+?)(?= @|$)/g)) { try { if (m[1] === 'media' ? !matchMedia(m[2]).matches : !CSS.supports(m[2])) return false; } catch { return false; } } return true; };
    const DYN = /:(hover|focus-visible|focus-within|focus|active|visited|target)\b/g;
    const ready = decls.map(d => ({ ...d, sels: d.selector.split(/,(?![^(]*\))/).map(x => x.trim()).filter(x => !/::?(before|after|placeholder|marker|selection|-webkit-[a-z-]+|backdrop|file-selector-button|first-line|first-letter)\b/.test(x)).map(x => x.replace(DYN, '')), longs: longhands(d.prop, d.value) }))
      .filter(d => d.sels.length && ctxOk(d.at));
    const out = [];
    for (const e of document.querySelectorAll('[style]')) { const inl = new Set([...Array(e.style.length)].map((_, i) => e.style[i]).filter(n => !e.style.getPropertyPriority(n)));
      if (!inl.size) continue; const who = e.tagName.toLowerCase() + [...e.classList].map(c => '.' + c).join('');
      for (const d of ready) { const hit = d.longs.filter(l => inl.has(l)); if (!hit.length) continue;
        let m = false; for (const s of d.sels) { try { if (e.matches(s)) { m = true; break; } } catch {} }
        if (m) out.push(`${d.file}|${d.selector}|${d.prop}|${hit.join(',')}|${who}|${e.style.getPropertyValue(hit[0])}`); } }
    return out; }, CDECLS).catch(e => ['ERR ' + e.message]);
  for (const k of r) (CONF[k] ||= []).length < 3 && CONF[k].push(where); };
const traceScan = async () => { if (!process.env.INLINE_TRACE) return; const r = await p.evaluate(() => { const o = [];
  for (const e of document.querySelectorAll('[style]')) for (let i = 0; i < e.style.length; i++) o.push(`attr|-|${e.style[i]}|${e.tagName.toLowerCase()}${[...e.classList].map(c => '.' + c).join('')}`);
  return o.concat((window.__inlLog ? window.__inlLog() : []).map(([k]) => k)); }).catch(() => []); for (const k of r) TRACE[k] = 1; };
let grabLater;
let props, cdp;
const FREEZE = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';
const styles = {}; const screens = [];
props = await (async () => { await p.goto(B + '/app.html'); await p.waitForSelector('#sr-login-form'); return p.evaluate(() => [...getComputedStyle(document.body)].filter(n => !n.startsWith('--')).sort()); })();
cdp = await ctx.newCDPSession(p);
const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };
const grab = async () => {
  await traceScan(); await conflictScan(grab.where || '?');
  const snap = await cdp.send('DOMSnapshot.captureSnapshot', { computedStyles: props });
  const S = snap.strings, d = snap.documents[0], N = d.nodes, str = i => i < 0 ? '' : S[i];
  const styleOf = new Map(); d.layout.nodeIndex.forEach((ni, k) => { if (!styleOf.has(ni)) styleOf.set(ni, d.layout.styles[k]); });
  const pseudo = new Map(); (N.pseudoType?.index || []).forEach((ni, k) => pseudo.set(ni, str(N.pseudoType.value[k])));
  const dict = {}, els = [], path = new Map(), kids = new Map(), byPath = new Map();
  const ser = ni => { const st = styleOf.get(ni); if (!st) return ''; const s = st.map(str).join('\u0001'); const h = fnv(s) + s.length.toString(36); dict[h] = s; return h; };
  const classIdx = new Map();
  for (let i = 0; i < N.parentIndex.length; i++) {
    const type = N.nodeType[i], par = N.parentIndex[i];
    if (pseudo.has(i)) { const e = byPath.get(path.get(par)); const ps = pseudo.get(i); if (e && (ps === 'before' || ps === 'after')) e[ps === 'before' ? 2 : 3] = ser(i); continue; }
    if (type !== 1) continue;
    const name = str(N.nodeName[i]).toLowerCase();
    let pth; if (!path.has(par)) pth = '0'; else { const k = kids.get(par) || 0; kids.set(par, k + 1); pth = path.get(par) + '.' + k; }
    path.set(i, pth);
    const attrs = N.attributes[i] || []; let cls = ''; for (let k = 0; k < attrs.length; k += 2) if (str(attrs[k]) === 'class') cls = str(attrs[k + 1]);
    const e = [pth, ser(i), '', '', name + (cls ? '.' + cls.trim().split(/\s+/).slice(0, 3).join('.') : '')];
    els.push(e); byPath.set(pth, e);
  }
  return { dict, els };
};
grabLater = grab;
const pre = []; // sign-in states, grabbed once grab() exists
await signInStates(p, B, () => p.addStyleTag({ content: FREEZE }), async where => { const g = await grabLater(); Object.assign(styles, g.dict); screens.push({ where, els: g.els }); });
await p.goto(B + '/app.html');
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW);
await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 60000 });
const uidOwner = (await import('child_process')).execSync(`mysql -N -e "SELECT id FROM ${process.env.GATE_DB || 'tegh_gate2'}.users WHERE email='owner@gate.test'"`).toString().trim();
const wantMode = process.env.MODE === 'guided' ? 'owner' : 'accountant'; // the same experience-mode key the crawl sets
await p.evaluate(([id, k, g]) => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); localStorage.setItem(k, g); }, [cid, `tegh-experience-mode-v2:${uidOwner}:${cid}`, wantMode]);
await p.goto(B + '/app.html'); await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 60000 });
{ const got = await p.evaluate(() => document.documentElement.dataset.bookkeepingMode); if ((process.env.MODE === 'guided') !== (got === 'guided')) { console.error(`mode not applied: wanted ${process.env.MODE || 'full'}, page ${got}`); process.exit(3); } }
await p.waitForTimeout(1500);
// the same freeze as Q7 (animations, transitions, caret); added identically to both builds
await p.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}' });
if (process.env.EXTRA_CSS) await p.addStyleTag({ content: process.env.EXTRA_CSS }); // only for testing the tool itself


// DOMSnapshot gives the computed style of every rendered node (and ::before/::after) in one call; elements that are not
// rendered (display:none subtrees) have no box and are recorded with an empty style, so showing or hiding one is still seen.

for (const [m, a] of menu) {
  const where = `${m} › ${label(a)}`;
  await p.evaluate(() => document.querySelectorAll('.srp-page').forEach(pg => pg.dataset.q7old = '1'));
  if (!(await openItem(p, m, a).catch(() => false))) { screens.push({ where, skipped: true }); continue; }
  await p.waitForFunction(() => { const pg = [...document.querySelectorAll('.srp-page')].pop(); return pg && !pg.querySelector('[aria-busy=true],.srp-loading,.srp-report-loading') && !/Loading…/.test(pg.innerText) }, null, { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(700);
  await p.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
  await p.waitForTimeout(300); await p.evaluate(() => document.activeElement?.blur?.());
  grab.where = where; const g = await grab(); Object.assign(styles, g.dict);
  screens.push({ where, els: g.els });
}
// V-95: screens opened only by route (no menu item) were never in the L5 fold probe; open each by its deep link too.
if (process.env.ROUTES) for (const k of JSON.parse(fs.readFileSync(process.env.ROUTES, 'utf8'))) {
  const where = `route: ${k}`;
  await p.keyboard.press('Escape').catch(() => {});
  await p.evaluate(() => document.querySelectorAll('.srp-page').forEach(pg => pg.dataset.q7old = '1'));
  await p.evaluate(k => { history.replaceState({...(history.state || {}), teghRoute: k}, '', location.pathname + location.search + '#tegh=' + encodeURIComponent(k)); window.dispatchEvent(new PopStateEvent('popstate', {state: {teghRoute: k}})); }, k);
  await p.waitForTimeout(600);
  await p.waitForFunction(() => { const pg = [...document.querySelectorAll('.srp-page')].pop(); return pg && !pg.querySelector('[aria-busy=true],.srp-loading,.srp-report-loading') && !/Loading…/.test(pg.innerText) }, null, { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(700);
  const opened = await p.evaluate(() => [...document.querySelectorAll('.srp-page')].pop()?.dataset.srpPage || '');
  if (!(opened === k || opened.startsWith(k))) { screens.push({ where, skipped: true }); continue; }
  await p.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
  await p.waitForTimeout(300);
  grab.where = where; const g = await grab(); Object.assign(styles, g.dict); screens.push({ where, els: g.els });
}
if (process.env.ROUTES_ONLY !== '1') await appStates(p, async where => { grab.where = where; const g = await grab(); Object.assign(styles, g.dict); screens.push({ where, els: g.els }); });
if (CDECLS) fs.writeFileSync(process.env.CONFLICTS_OUT || outFile.replace(/\.json\.gz$/, '') + '.conflicts.json', JSON.stringify(CONF, null, 0));
if (process.env.INLINE_TRACE) fs.writeFileSync(process.env.INLINE_TRACE, JSON.stringify(Object.keys(TRACE).sort()));
fs.writeFileSync(outFile, zlib.gzipSync(JSON.stringify({ company: cid, scheme, width: W, props, styles, screens })));
console.log(`${screens.length} screens (${screens.filter(s => s.skipped).length} skipped), ${screens.reduce((n, s) => n + (s.els?.length || 0), 0)} elements, ${Object.keys(styles).length} distinct styles → ${outFile}`);
await b.close();
