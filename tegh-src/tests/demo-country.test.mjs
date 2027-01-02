// Stage 5: Client Dashboard Demo in the viewer's country (portal/dashboard/0131-openClientDashboardDemo.js).
// The localised sample must stay internally consistent (totals = their parts) and keep every amount in whole units.
// usage: node tests/demo-country.test.mjs
import fs from 'fs'; import vm from 'vm'; import path from 'path'; import { fileURLToPath } from 'url';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'portal');
const src = fs.readFileSync(path.join(dir, 'dashboard/0131-openClientDashboardDemo.js'), 'utf8');
const head = src.slice(0, src.indexOf('  function openClientDashboardDemo(){'));
let n = 0, fails = 0; const eq = (label, got, want) => { n++; const g = JSON.stringify(got), w = JSON.stringify(want); if (g !== w) { fails++; console.log(`FAIL ${label}\n  got  ${g}\n  want ${w}`); } };
const ctx = { Math, Object, Array, String, Set, JSON, navigator: { languages: ['en-CA'] }, authCache: null, company: null,
  companyAccess: () => ctx.company, countryCodeOf: v => ({ Canada: 'CA', India: 'IN', Germany: 'DE', Japan: 'JP', 'United Kingdom': 'GB' })[v] || 'CA' };
vm.createContext(ctx); vm.runInContext(head + '\n;globalThis.__d={R240_DEMO_COUNTRIES,r240DemoCountry,r240LocaliseDemo};', ctx);
const d = ctx.__d;

// A sample with the same shape as TeghDashboardDemo.sample('established') (assets/tegh-dashboard-demo-r178.js).
const k = v => Math.round(v * 100000);
const trend = [4.8, 3.3, 7.1, 11.9].map(k);
const sample = () => ({
  company: { id: 'demo', name: 'Cedar & Co. (Sample)', currency: 'CAD', asOf: '2026-12-29' },
  headline: { bankBalanceCents: 4821000, bankAccounts: [{ currency: 'CAD', bookBalanceCents: 4187000 }, { currency: 'CAD', bookBalanceCents: 634000 }], receivablesCents: 1294000, payablesCents: 732000, netIncomeYtdCents: trend[3] },
  cash: { weeks: [{ weekEnding: '2026-12-29', balanceCents: k(48.21), forecast: false }, { weekEnding: '2027-01-05', balanceCents: k(46.5), forecast: true }, { weekEnding: '2027-01-12', balanceCents: k(42.3), forecast: true }, { weekEnding: '2027-01-19', balanceCents: k(49.9), forecast: true }], minimumProjectedCents: k(42.3), minimumProjectedDate: '2027-01-12' },
  cashFlow: { months: [{ month: '2026-12', inCents: k(42.1), outCents: k(33.0) }] },
  profit: { ytdCents: trend[3], incomeCents: Math.round(trend[3] / 0.15), expenseCents: Math.round(trend[3] / 0.15) - trend[3], marginPct: 15, trend },
  receivables: { agingTotalCents: 1294000, lateParties: ['Northwind Physio', 'Harbourfront Dental'], buckets: [['Not overdue', 642000], ['1–30 days', 318000], ['31–60 days', 194000], ['61–90 days', 82000], ['Over 90 days', 58000]].map(([label, cents]) => ({ label, cents })) },
  expenses: { totalCents: Math.round(trend[3] / 0.15) - trend[3], items: [{ label: 'Rent', cents: 3456000, other: false }, { label: 'Software', cents: 1248000, other: false }, { label: 'Everything else', cents: Math.round(trend[3] / 0.15) - trend[3] - 4704000, other: true }] },
  todo: [{ icon: 'alert', route: 'aged-ar', title: '3 invoices more than 30 days late', detail: 'Northwind Physio, Harbourfront Dental and 1 more', amountCents: 334000 },
    { icon: 'bill', route: 'bills', title: '2 bills due', detail: 'Metro Hydro, Bayview Property Management', amountCents: 261300 },
    { icon: 'tax', route: 'tax', title: 'GST/HST you owe', detail: 'Collected less paid on purchases, from your books', amountCents: 418000 }]
});

// Canada: the sample is returned exactly as it was.
eq('Canada unchanged', d.r240LocaliseDemo(sample(), 'CA'), sample());

const allCents = (v, acc = []) => { if (Array.isArray(v)) v.forEach(x => allCents(x, acc)); else if (v && typeof v === 'object') for (const [key, x] of Object.entries(v)) { if ((key === 'cents' || /Cents$/.test(key)) && typeof x === 'number') acc.push(x); else allCents(x, acc); } return acc; };
for (const code of ['IN', 'GB', 'US', 'AU', 'EU']) {
  const c = d.R240_DEMO_COUNTRIES[code], out = d.r240LocaliseDemo(sample(), code);
  eq(`${code} currency everywhere`, [out.company.currency, ...out.headline.bankAccounts.map(a => a.currency)], [c.currency, c.currency, c.currency]);
  eq(`${code} company name`, out.company.name, c.company);
  eq(`${code} whole units only`, allCents(out).every(x => x % 100 === 0), true);
  eq(`${code} bank balance = accounts`, out.headline.bankBalanceCents, out.headline.bankAccounts.reduce((a, x) => a + x.bookBalanceCents, 0));
  eq(`${code} receivables = ageing buckets`, [out.headline.receivablesCents, out.receivables.agingTotalCents], [out.receivables.buckets.reduce((a, b) => a + b.cents, 0), out.receivables.buckets.reduce((a, b) => a + b.cents, 0)]);
  eq(`${code} profit = last trend point`, [out.profit.ytdCents, out.headline.netIncomeYtdCents], [out.profit.trend.at(-1), out.profit.trend.at(-1)]);
  eq(`${code} income − expenses = profit`, out.profit.incomeCents - out.profit.expenseCents, out.profit.ytdCents);
  eq(`${code} expense items add up`, out.expenses.items.reduce((a, x) => a + x.cents, 0), out.expenses.totalCents);
  eq(`${code} lowest forecast week`, [out.cash.minimumProjectedCents, out.cash.minimumProjectedDate], [Math.min(...out.cash.weeks.filter(w => w.forecast).map(w => w.balanceCents)), '2027-01-12']);
  eq(`${code} tax wording`, out.todo.find(t => t.icon === 'tax').title, c.tax);
  eq(`${code} local names`, [out.receivables.lateParties, out.todo.find(t => t.route === 'bills').detail], [c.late, c.bills]);
  eq(`${code} scale applied`, out.headline.payablesCents, Math.round(732000 * c.scale / 100) * 100);
  eq(`${code} ageing and expense items scaled too`, [Math.abs(out.receivables.agingTotalCents - 1294000 * c.scale) <= 500, Math.abs(out.expenses.items[0].cents - 3456000 * c.scale) <= 100], [true, true]);
}
eq('India bank balance about ₹28.9 lakh', d.r240LocaliseDemo(sample(), 'IN').headline.bankBalanceCents, 289260000);

// Default country: the open company's country, then the browser region, then Canada.
const pick = (country, lang) => { ctx.company = country ? { country } : null; ctx.navigator.languages = [lang]; return d.r240DemoCountry(); };
eq('company in India', pick('India', 'en-CA'), 'IN');
eq('company in Germany → Eurozone', pick('Germany', 'en-US'), 'EU');
eq('company in Japan → browser region (GB)', pick('Japan', 'en-GB'), 'GB');
eq('no company, browser en-US', pick(null, 'en-US'), 'US');
eq('no company, browser fr-FR → Eurozone', pick(null, 'fr-FR'), 'EU');
eq('nothing known → Canada', pick(null, 'en'), 'CA');
console.log(`${n} checks, ${fails} failures`); process.exit(fails ? 1 : 0);
