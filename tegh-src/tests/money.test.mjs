// Q1: amount entry and display (core/0004-money.js, core/0220-addDaysIso.js). usage: node tests/money.test.mjs
import fs from 'fs'; import vm from 'vm'; import path from 'path'; import { fileURLToPath } from 'url';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'portal');
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');
function load(locale) {
  const ctx = { Intl, Number, String, Math, BigInt, Map, WeakMap, Array, Object, JSON, Error, isNaN, localStorage: { getItem: () => null }, authCache: {}, companyId: () => '' };
  ctx.numberLocale = () => locale; ctx.baseCur = () => 'CAD';
  // R232 V-70: browser stand-ins for the number-field check and the refusal message
  class HTMLInputElement { constructor(type, value) { this.type = type; this.value = value; this.dataset = {}; this.validity = ''; } setCustomValidity(m) { this.validity = m; } }
  ctx.HTMLInputElement = HTMLInputElement; ctx.handlers = {}; ctx.toasts = [];
  ctx.document = { addEventListener: (type, fn) => { ctx.handlers['document:' + type] = fn; } };
  ctx.window = { addEventListener: (type, fn) => { ctx.handlers['window:' + type] = fn; } };
  ctx.toast = (...a) => ctx.toasts.push(a);
  vm.createContext(ctx);
  vm.runInContext(`const moneyFormats=new Map();\n${read('core/0004-money.js')}\n${read('core/0220-addDaysIso.js')}\n;globalThis.__t={ctx:globalThis,inclusiveNetCents,money,formatCanadianAmount,parseCanadianAmountCents,centsFromInput,decimalTextToCents};`, ctx);
  return ctx.__t;
}
let fails = 0, n = 0;
const eq = (label, got, want) => { n++; if (!Object.is(got, want) && !(Number.isNaN(got) && Number.isNaN(want))) { fails++; console.log(`FAIL ${label}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); } };
const ca = load('en-CA'), inr = load('en-IN');
// typed amounts -> cents
const cases = [
  ['', 0], ['0', 0], ['12', 1200], ['12.3', 1230], ['12.34', 1234], ['.5', 50], ['5.', 500], ['1,234.56', 123456], ['$1,234.56', 123456],
  [' 1 000 ', 100000], ['1,00,000.50', 10000050], ['-0.01', -1], ['-12.34', -1234], ['+3', 300], ['-0', 0], ['-0.004', 0],
  ['1.005', 101], ['0.145', 15], ['2.675', 268], ['10.015', 1002], ['-1.005', -101], ['0.994', 99], ['0.995', 100], ['1.0049', 100],
  ['99999999.99', 9999999999], ['1e3', NaN], ['0x10', NaN], ['12abc', NaN], ['1.2.3', NaN], ['--1', NaN], ['.', NaN], ['Infinity', NaN], ['NaN', NaN],
];
for (const [text, want] of cases) eq(`parse "${text}"`, ca.parseCanadianAmountCents(text), want);
for (const [text, want] of cases) {
  let got; try { got = ca.centsFromInput(text); } catch (e) { got = NaN; }
  eq(`centsFromInput "${text}"`, got, want);
}
eq('centsFromInput number 12.5', ca.centsFromInput(12.5), 1250);
eq('centsFromInput null', ca.centsFromInput(null), 0);
// display
eq('format en-CA', ca.formatCanadianAmount(123456), '1,234.56');
eq('format en-CA negative', ca.formatCanadianAmount(-5), '-0.05');
eq('format en-IN lakh', inr.formatCanadianAmount(12345678), '1,23,456.78');
eq('money CAD', ca.money(123456, 'CAD'), '$1,234.56');
eq('money JPY keeps 2 decimals', /1,234\.56/.test(ca.money(123456, 'JPY')), true);
eq('money INR in en-IN', inr.money(12345678, 'INR'), '₹1,23,456.78');
// round trip: every cent value from -10.00 to 10.00 survives format -> parse
for (let c = -1000; c <= 1000; c++) eq(`round trip ${c}`, ca.parseCanadianAmountCents(ca.formatCanadianAmount(c)), c);
// R232 V-70: a number field holding "1e3" is marked invalid with a message (so the form check stops it), cleared when fixed;
// other fields and other validity messages are left alone; a refusal nobody caught becomes a visible message
{
  const g = ca.ctx, onInput = g.handlers['document:input'], onReject = g.handlers['window:unhandledrejection'];
  const field = new g.HTMLInputElement('number', '1e3'); onInput({ target: field });
  eq('V-70 1e3 marked', field.validity, 'Enter the amount as digits, for example 1000.00.');
  field.value = '1000'; onInput({ target: field }); eq('V-70 cleared when fixed', field.validity, '');
  const hours = new g.HTMLInputElement('number', '800'); hours.setCustomValidity('Hours must be a number from 0 to 744.'); onInput({ target: hours });
  eq('V-70 leaves other messages', hours.validity, 'Hours must be a number from 0 to 744.');
  const text = new g.HTMLInputElement('text', 'e-mail'); onInput({ target: text }); eq('V-70 text fields untouched', text.validity, '');
  let prevented = 0; onReject({ reason: new Error('Enter a valid amount.'), preventDefault: () => prevented++ });
  eq('V-70 refusal shown', JSON.stringify(g.toasts.at(-1)), JSON.stringify(['Amount not accepted', 'Enter the amount as digits, for example 1000.00.', 'error'])); eq('V-70 refusal handled', prevented, 1);
  onReject({ reason: new Error('Network down'), preventDefault: () => prevented++ }); eq('V-70 other errors untouched', prevented, 1);
}
// R237 V-75: tax-inclusive net, exact and half away from zero (the server's rounding), including amounts past 2^53 / 100000
{
  const f = ca.inclusiveNetCents, rh = (n, d) => { const s = n < 0n ? -1n : 1n, a = n < 0n ? -n : n, q = a / d + ((a % d) * 2n >= d ? 1n : 0n); return Number(s * q); };
  eq('V-75 113.00 at 13 %', f(11300, 13000), 10000); eq('V-75 credit -113.00', f(-11300, 13000), -10000); eq('V-75 zero', f(0, 13000), 0);
  eq('V-75 large case from the server test', f(29669143897, 6047), 27977353340);
  let seed = 7; const rnd = m => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % m; };
  for (let i = 0; i < 20000; i++) { const a = (rnd(2) ? -1 : 1) * (rnd(100000) * 1000000 + rnd(1000000)), t = rnd(28001); eq(`V-75 random ${a} ${t}`, f(a, t), rh(BigInt(a) * 100000n, 100000n + BigInt(t))); }
}
console.log(`${n} checks, ${fails} failures`); process.exit(fails ? 1 : 0);
