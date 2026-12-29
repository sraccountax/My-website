// R241 V-77: the new dashboard's charts format rupees with the Indian grouping and lakh/crore short labels; Canadian
// dollars and other currencies keep their R177/R181 output exactly. Reads the shipped asset tegh-app/assets/tegh-charts-r177.js.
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
console.log(`${n} checks, ${fails} failures`); process.exit(fails ? 1 : 0);
