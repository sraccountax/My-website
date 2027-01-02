// R241 V-77: the new dashboard's charts format rupees with the Indian grouping and lakh/crore short labels; Canadian
// dollars and other currencies keep their R177/R181 output exactly. Reads the shipped assets in tegh-app/assets and portal/core/0004-money.js.
// usage: node tests/v77-inr-format.test.mjs
import fs from 'fs'; import vm from 'vm'; import path from 'path'; import { fileURLToPath } from 'url';
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'tegh-app', 'assets', 'tegh-charts-r177.js');
const ctx = { window: {}, Intl, Math, Number, String, Object, Array, matchMedia: () => ({ matches: false }) };
ctx.window = ctx; vm.createContext(ctx); vm.runInContext(fs.readFileSync(file, 'utf8'), ctx);
const C = ctx.TeghCharts; let n = 0, fails = 0;
const eq = (label, got, want) => { n++; if (got !== want) { fails++; console.log(`FAIL ${label}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); } };

eq('CAD money (R177 output)', C.format.money(48210), '$48,210');
eq('CAD short millions', C.format.moneyShort(3200000), '$3.2M');
eq('CAD short thousands', C.format.moneyShort(42300), '$42k');
C.setCurrency('INR');
eq('INR Indian grouping', C.format.money(2892600), '₹28,92,600');
eq('INR negative', C.format.money(-125000), '−₹1,25,000');
eq('INR short lakh', C.format.moneyShort(2892600), '₹29L');
eq('INR short lakh, one decimal under 10 L', C.format.moneyShort(250000), '₹2.5L');
eq('INR short crore', C.format.moneyShort(25000000), '₹2.5Cr');
eq('INR short crore, whole from 10 Cr', C.format.moneyShort(123000000), '₹12Cr');
eq('INR under a lakh stays k', C.format.moneyShort(42300), '₹42k');
C.setCurrency('EUR');
eq('EUR unchanged grouping', C.format.money(2892600), '€2,892,600');
eq('EUR short millions', C.format.moneyShort(2892600), '€2.9M');
C.setCurrency('CAD');
eq('back to CAD', C.format.money(48210), '$48,210');
// Portal money (core/0004-money.js): an Indian company outside the India Edition (number locale en-CA) still shows
// rupees with Indian grouping; other currencies keep the company's locale.
const portal = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'portal');
const loadMoney = locale => { const c = { Intl, Number, String, Math, BigInt, Map, WeakMap, Array, Object, JSON, Error, isNaN, localStorage: { getItem: () => null }, authCache: {}, companyId: () => '', numberLocale: () => locale, baseCur: () => 'INR', countryValue: () => undefined };
  vm.createContext(c); vm.runInContext(`const moneyFormats=new Map(),dateFormats=new Map();\n${fs.readFileSync(path.join(portal, 'core/0004-money.js'), 'utf8')}\n;globalThis.__m=money;`, c); return c.__m; };
const caMoney = loadMoney('en-CA'), inMoney = loadMoney('en-IN');
eq('portal INR, standard edition', caMoney(28850000, 'INR'), '₹2,88,500.00');
eq('portal INR default currency', caMoney(28850000), '₹2,88,500.00');
eq('portal CAD unchanged', caMoney(28850000, 'CAD'), '$288,500.00');
eq('portal USD in a Canadian company unchanged', caMoney(28850000, 'USD'), 'US$288,500.00');
eq('portal USD in the India Edition keeps en-IN', inMoney(28850000, 'USD'), '$2,88,500.00');
// The feed, the Client Viewing Link page and the forecast format rupees the same way.
const assets = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'tegh-app', 'assets');
const grab = (file, re) => { const m = re.exec(fs.readFileSync(path.join(assets, file), 'utf8')); if (!m) throw new Error('formatter not found in ' + file); return m[0]; };
const feedMoney = vm.runInNewContext(grab('tegh-feed-r171.js', /const money = amount => \{[\s\S]*?\n  \};/).replace('const money = ', '(').replace(/;$/, '') + ')', { Intl, Math, Number });
eq('feed INR', feedMoney({ cents: 23600000, currency: 'INR' }), '₹2,36,000.00');
eq('feed CAD unchanged', feedMoney({ cents: 23600000, currency: 'CAD' }), '$236,000.00');
const cvMoney = vm.runInNewContext('(' + grab('tegh-client-view-r133.js', /const money=\(cents,cur=currency\)=>[^\n]*\}\};/).replace('const money=', '').replace('cur=currency', 'cur').replace(/;$/, '') + ')', { Intl, Math, Number });
eq('client view INR', cvMoney(23600000, 'INR'), '₹2,36,000.00');
eq('client view CAD unchanged', cvMoney(23600000, 'CAD'), '$236,000.00');
const fcMoney = vm.runInNewContext('(' + grab('tegh-forecast-v5300.js', /const money = \(value, currency = 'CAD'\) => [^\n]*;/).replace('const money = ', '').replace(/;$/, '') + ')', { Intl, Math, Number, cents: v => Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0 });
eq('forecast INR', fcMoney(23600000, 'INR'), '₹2,36,000.00');
eq('forecast CAD unchanged', fcMoney(23600000, 'CAD'), '$236,000.00');
// The ledger studio bundle (dashboard cards) uses its own formatter.
const studio = vm.runInNewContext('(' + grab('index-BsxPiq85-v2817.js', /\(e,t=!1,n=ze\)=>\{let r=new Intl\.NumberFormat\([\s\S]*?:r\}/) + ')', { Intl, Math, ze: 'CAD' });
eq('studio INR', studio(28850000, false, 'INR'), '₹2,88,500.00');
eq('studio INR negative in brackets', studio(-28850000, true, 'INR'), '(₹2,88,500.00)');
eq('studio CAD unchanged', studio(28850000), '$288,500.00');
// The PDF statement review shows the account's currency; the invoice reader also looks for Indian-grouped amounts.
const signedSrc = grab('tegh-bank-converter-v5990.js', /const signedText = cents => [^\n]*;/).replace('const signedText = ', '').replace(/;$/, '');
const signed = cur => vm.runInNewContext('(' + signedSrc + ')', { Math, statementCurrency: cur });
eq('statement review INR', signed('INR')(-28850000), '-₹2,88,500.00');
eq('statement review CAD unchanged', signed('CAD')(-28850000), '-$288,500.00');
const ms = vm.runInNewContext('(' + grab('tegh-invoice-intel-r170.js', /cents => \{\n\s*const abs = Math\.abs\(cents\)[\s\S]*?\n  \}/) + ')', { Math, String });
eq('invoice reader finds 2,88,500.00', ms(28850000).includes('2,88,500.00'), true);
eq('invoice reader still finds 288,500.00', ms(28850000).includes('288,500.00'), true);
eq('invoice reader small amount', ms(99999).includes('999.99'), true);
console.log(`${n} checks, ${fails} failures`); process.exit(fails ? 1 : 0);
