// P3.1: the ui/ building blocks must return exactly the markup the screens write by hand. The hand-written fragments are
// found in the screen sources, run as template literals with test values, and compared with the block output.
// usage: node tests/ui-blocks.test.mjs
import fs from 'fs'; import vm from 'vm'; import path from 'path'; import { fileURLToPath } from 'url';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'portal');
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');
const ctx = { String }; vm.createContext(ctx);
vm.runInContext(`${read('core/0002-_.js').split('\n').find(l => /const esc =/.test(l))}\n${read('ui/0004b-uiBlocks.js')}\n;globalThis.__t={esc,uiDateRange,uiPeriodSelect,uiGenerateButton,uiField};`, ctx);
const t = ctx.__t;
const sources = []; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.js') && !p.includes(`${path.sep}ui${path.sep}`)) sources.push(p); } })(dir);
let n = 0, fails = 0;
const eq = (label, got, want) => { n++; if (got !== want) { fails++; console.log(`FAIL ${label}\n  got  ${got}\n  want ${want}`); } };
const values = [['2026-01-01', '2026-12-31'], ['', ''], ['a"b<c>&\'d', '2026-02-28'], [undefined, null]];
const sites = { dateRange: 0, period: 0, button: 0 };
const run = (tpl, scope) => vm.runInNewContext('`' + tpl + '`', { ...scope, esc: t.esc });
for (const file of sources) {
  const src = fs.readFileSync(file, 'utf8'), rel = path.relative(dir, file);
  for (const m of src.matchAll(/<label>From<input name="(\w+)" type="date" value="\$\{esc\(([\w.]+)\)\}"( required)?><\/label><label>To<input name="(\w+)" type="date" value="\$\{esc\(([\w.]+)\)\}"( required)?><\/label>/g)) {
    if (!!m[3] !== !!m[6]) continue; // a mixed pair is not a block case
    sites.dateRange++;
    for (const [a, b] of values) {
      const scope = {}; const set = (expr, v) => { const k = expr.split('.'); let o = scope; for (const x of k.slice(0, -1)) o = o[x] ??= {}; o[k.at(-1)] = v; };
      set(m[2], a); set(m[5], b);
      eq(`${rel} date range ${JSON.stringify([a, b])}`, t.uiDateRange({ start: a, end: b, required: !!m[3], startName: m[1], endName: m[4] }), run(m[0], scope));
    }
  }
  for (const m of src.matchAll(/<label>(Standard [Pp]eriod)<select name="preset">\$\{periodOptions\(fiscalEnd\)\}<\/select><\/label>/g)) {
    sites.period++;
    const opts = '<option value="this-month">This month</option><option value="q&amp;1">Q1</option>';
    eq(`${rel} period list`, t.uiPeriodSelect(opts, m[1]), run(m[0], { periodOptions: () => opts, fiscalEnd: '12-31' }));
  }
  for (const m of src.matchAll(/<button class="srp-btn">(Generate Report|Update)<\/button>/g)) { sites.button++; eq(`${rel} button`, t.uiGenerateButton(m[1]), m[0]); }
}
// Stage 4: the screenBlocks switch is gone; the shared parts are the only path. The switched sites as they were before the
// removal (tests/fixtures/p3-switched-sites.json) keep proving that each shared part draws exactly the old markup.
const fixture = JSON.parse(fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'p3-switched-sites.json'), 'utf8'));
for (const file of sources) { const left = (fs.readFileSync(file, 'utf8').match(/uiBlocksOn\(\)/g) || []).length; eq(`${path.relative(dir, file)} has no switch left`, left, 0); }
// P3.2: every switched site gives the same markup with the shared parts on and off
const switched = { n: 0 };
for (const site of fixture.sites) {
  const src = site.text, rel = site.file;
  for (const m of src.matchAll(/\$\{uiBlocksOn\(\)\?(ui(?:DateRange|PeriodSelect)\([^`]*?\)):`([^`]*)`\}/g)) {
    switched.n++;
    for (const [a, b] of values) {
      const scope = { periodOptions: () => '<option value="ytd">Year to date</option>', fiscalEnd: '12-31', uiDateRange: t.uiDateRange, uiPeriodSelect: t.uiPeriodSelect };
      const names = [...m[2].matchAll(/esc\(([\w.]+)\)/g)].map(x => x[1]);
      names.forEach((expr, i) => { const k = expr.split('.'); let o = scope; for (const x of k.slice(0, -1)) o = o[x] ??= {}; o[k.at(-1)] = i ? b : a; });
      const on = vm.runInNewContext(m[1], { ...scope, esc: t.esc }), off = run(m[2], scope);
      eq(`${rel} switched site ${m[1]} ${JSON.stringify([a, b])}`, on, off);
    }
  }
}
console.log(`switched sites: ${switched.n}`);
// P3.3: each switched field draws what applyRequiredMarkers (core/0049) makes of the old markup: the label text and the
// dot in one .srp-label-text wrapper, unless the control is disabled
const marker = '<span class="srp-required-marker" title="Mandatory field" aria-label="Mandatory field">•</span>';
const afterMarkers = html => html.replace(/^(<label(?: class="[^"]*")?>)([^<]+)(<(input|select|textarea)\b[^>]*>)/, (all, open, text, tag) => /\srequired\b/.test(tag) && !/\sdisabled\b/.test(tag) ? `${open}<span class="srp-label-text">${text}${marker}</span>${tag}` : all);
let fields = 0;
for (const site of fixture.sites) {
  const src = site.text, rel = site.file;
  for (const m of src.matchAll(/\$\{uiBlocksOn\(\)\?(uiField\((?:"[^"]*"),`(?:[^`])*?`(?:,"[^"]*")?\)):`([^`]*)`\}/g)) {
    fields++;
    for (const v of values) {
      const scope = new Proxy({ esc: t.esc, uiField: t.uiField, todayIso: () => '2026-12-27', index: 1, editing: null, catOptions: () => '<option>x</option>', fy: () => '2026-27' }, { has: () => true, get: (o, k) => k in o ? o[k] : k === Symbol.unscopables ? undefined : new Proxy(() => v[0], { get: (f, kk) => kk === Symbol.toPrimitive ? () => String(v[0] ?? '') : f }) });
      let on, off; try { on = vm.runInNewContext(`with(scope){${m[1]}}`, { scope }); off = vm.runInNewContext('with(scope){`' + m[2] + '`}', { scope }); } catch (e) { eq(`${rel} field ${m[1].slice(0, 40)} evaluates`, String(e), ''); continue; }
      eq(`${rel} field ${m[1].slice(0, 50)} ${JSON.stringify(v)}`, on, afterMarkers(off));
    }
  }
}
console.log(`switched fields: ${fields}`);
if (!fields) { fails++; console.log('FAIL no switched fields found'); }

if (!switched.n) { fails++; console.log('FAIL no switched sites found'); }
eq('default label', t.uiPeriodSelect('x'), '<label>Standard period<select name="preset">x</select></label>');
eq('default button', t.uiGenerateButton(), '<button class="srp-btn">Generate Report</button>');
eq('not required', t.uiDateRange({ start: 'a', end: 'b', required: false }), '<label>From<input name="start" type="date" value="a"></label><label>To<input name="end" type="date" value="b"></label>');
console.log(`screen sites: ${sites.dateRange} date ranges, ${sites.period} period lists, ${sites.button} buttons`);
console.log(`${n} checks, ${fails} failures`); if (fails) process.exitCode = 1; // Stage 4: hand-written date ranges and period lists were only in the old branches; 0 now means every screen draws them with the shared parts
