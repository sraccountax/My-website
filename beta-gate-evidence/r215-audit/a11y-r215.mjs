// R215 audit: automated accessibility check (axe-core, WCAG 2.1 A/AA rules) on the main screens, light and dark.
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import {sql} from './lib.mjs';
import fs from 'fs';
const AXE = fs.readFileSync(process.argv[2], 'utf8');
const co = sql(`SELECT c.id FROM companies c JOIN company_members m ON m.company_id=c.id JOIN users u ON u.id=m.user_id WHERE u.email='owner@gate.test' AND c.name LIKE 'R214 Balance%' ORDER BY c.created_at DESC LIMIT 1`);
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const screens = [['dashboard', 'TeghPortal.openDashboard()'], ['customers', 'TeghPortal.openCustomers()'], ['invoices', 'TeghPortal.openInvoices()'], ['newInvoice', "TeghPortal.invokeMenuAction('Receivables','Customer Invoices')"],
  ['matchPost', "TeghPortal.invokeMenuAction('Banking','Match And Post Transactions')"], ['journal', "TeghPortal.openJournalEntry('manual')"], ['dayBook', 'TeghPortal.openDayBook()'], ['reports', 'TeghPortal.openReportsDashboard()'],
  ['documents', 'TeghPortal.openTradeDocuments()'], ['inventory', 'TeghPortal.openInventory()'], ['company', 'TeghPortal.openCompanyDetails()']];
const out = {};
for (const scheme of ['light', 'dark']) {
  const ctx = await b.newContext({viewport: {width: 1440, height: 900}, colorScheme: scheme, ignoreHTTPSErrors: true}); const p = await ctx.newPage();
  await p.route(/clarity|cloudflare|googleapis|gstatic|bing/, r => r.abort());
  await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
  const login = await p.evaluate(AXE + ';axe.run(document,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}}).then(r=>r.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,help:v.help,target:v.nodes[0]?.target?.join(" ")})))');
  out[scheme + ':signin'] = login;
  await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, co);
  await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW); await p.click('#sr-login-form button[type=submit]');
  await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}); await p.waitForTimeout(2000);
  await p.evaluate(AXE);
  for (const [k, f] of screens) {
    await p.evaluate(`(async()=>{try{await ${f}}catch(e){}})()`); await p.waitForTimeout(2500);
    out[scheme + ':' + k] = await p.evaluate(() => axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']}}).then(r => r.violations.map(v => ({id: v.id, impact: v.impact, n: v.nodes.length, help: v.help, target: v.nodes[0]?.target?.join(' '), html: v.nodes[0]?.html?.slice(0, 160), why: v.nodes.slice(0,3).map(n=>n.failureSummary?.slice(0,200))}))));
  }
  await ctx.close();
}
await b.close();
fs.writeFileSync('/srv/gate/results/a11y-r215.json', JSON.stringify(out, null, 1));
const agg = {};
for (const [s, vs] of Object.entries(out)) for (const v of vs) { const k = v.id + ' (' + v.impact + ')'; agg[k] = agg[k] || {screens: [], nodes: 0, help: v.help, target: v.target, html: v.html}; agg[k].screens.push(s); agg[k].nodes += v.n; }
console.log(JSON.stringify(agg, null, 1).slice(0, 7000));
