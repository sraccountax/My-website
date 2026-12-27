// Q1: amount entry and display (core/0004-money.js, core/0220-addDaysIso.js). usage: node tests/money.test.mjs
import fs from 'fs'; import vm from 'vm'; import path from 'path'; import { fileURLToPath } from 'url';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'portal');
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');
function load(locale) {
  const ctx = { Intl, Number, String, Math, BigInt, Map, WeakMap, Array, Object, JSON, Error, isNaN, localStorage: { getItem: () => null }, authCache: {}, companyId: () => '' };
  ctx.numberLocale = () => locale; ctx.baseCur = () => 'CAD';
  vm.createContext(ctx);
  vm.runInContext(`const moneyFormats=new Map();\n${read('core/0004-money.js')}\n${read('core/0220-addDaysIso.js')}\n;globalThis.__t={money,formatCanadianAmount,parseCanadianAmountCents,centsFromInput,decimalTextToCents};`, ctx);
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
console.log(`${n} checks, ${fails} failures`); process.exit(fails ? 1 : 0);
