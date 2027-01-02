// First-time user journey (every round): a brand-new person, invited to their own workspace, goes from the
// invitation email to a first financial statement using only the screens. Each step records the clicks it took,
// the time, a screenshot and what the person saw, for the visual and usability review. Writes /srv/gate/ev/journey-ftux.json.
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import {S, sql, rec, save, mails, waitMail} from '../lib.mjs'; import fs from 'fs'; import {contrastReview} from '../inventory/capture.mjs';
const A = 'FTUX', stamp = Date.now().toString(36), EMAIL = `ftux-${stamp}@gate.test`, PW = process.env.FTUX_OWNER_PW, SH = process.env.FTUX_SHOTS || '/srv/gate/ev/shots/ftux'; fs.mkdirSync(SH, {recursive: true});
const steps = []; let clicks = 0, n = 0;
const owner = new S(); await owner.login('owner@gate.test', process.env.GATE_OWNER_PW);
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const ctx = await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true});
const shift = Number(process.env.GATE_CLOCK_SHIFT_SECONDS || 0) * 1000; if (shift > 0) { await ctx.clock.install({time: Date.now() - shift}); await ctx.clock.resume(); }
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message.slice(0, 200) + (process.env.FTUX_STACK ? ' @@ ' + String(e.stack || '').slice(0, 600) + ' @@ ' + p.url() : '')));
const posts = []; p.on('request', r => { if (/invite-(accept|details)/.test(r.url())) posts.push(r.url().replace(/^.*route=/, '') + ' ' + (r.postData() || '').replace(/"password":"[^"]*"/g, '"password":"*"').replace(/"confirmPassword":"[^"]*"/g, '"confirmPassword":"*"').slice(0, 400)); }); p.on('response', async r => { if (/invite-(accept|details)/.test(r.url())) { let t = ''; try { t = (await r.text()).slice(0, 300); } catch {} posts.push('  -> ' + r.status() + ' ' + t); } });
const fails = []; p.on('response', r => { if (/\/api\//.test(r.url()) && r.status() >= 500) fails.push(r.status() + ' ' + decodeURIComponent(r.url()).replace(/^.*route=/, '').slice(0, 80)); });
await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
const click = async (loc, opt = {}) => { clicks++; await loc.click({timeout: 15000, ...opt}); };
const fill = async (loc, v) => { await loc.fill(v, {timeout: 15000}); };
const step = async (id, title, fn) => {
  const c0 = clicks, t0 = Date.now(), e0 = errs.length, f0 = fails.length; let ok = false, info = '';
  try { const r = await fn(); ok = r?.ok !== false; info = r?.info || ''; } catch (e) { info = String(e.message || e).split('\n')[0].slice(0, 300); }
  await p.waitForTimeout(600); const shot = `${SH}/${String(++n).padStart(2, '0')}-${id}.png`; await p.screenshot({path: shot, fullPage: true}).catch(() => {});
  const seen = await p.evaluate(() => { const v = e => e.getBoundingClientRect().width > 0; return {heading: [...document.querySelectorAll('h1,h2')].filter(v).map(h => h.innerText.trim()).slice(0, 3), toasts: [...document.querySelectorAll('.srp-toast,[role=status],[role=alert]')].filter(v).map(t => t.innerText.trim().slice(0, 120)).filter(Boolean).slice(0, 3)}; }).catch(() => ({}));
  const contrast = await p.evaluate(contrastReview).catch(() => []); rec('FV-' + id, A, `Readable text on the screen after: ${title}`, contrast.length ? 'FAIL' : 'PASS', contrast.slice(0, 6).map(c => `"${c.text}" ${c.ratio}:1 (needs ${c.need}) ${c.fg} on ${c.bg}`).join(' | '));
  const s = {id, title, contrast, ok: ok && errs.length === e0 && fails.length === f0, clicks: clicks - c0, seconds: Math.round((Date.now() - t0) / 100) / 10, info, seen, browserErrors: errs.slice(e0), serverErrors: fails.slice(f0), shot};
  steps.push(s); rec('FT-' + id, A, title, s.ok ? 'PASS' : 'FAIL', `${s.clicks} clicks, ${s.seconds}s; ${info}${s.browserErrors.length ? ' | browser: ' + s.browserErrors.join('; ') : ''}${s.serverErrors.length ? ' | server: ' + s.serverErrors.join('; ') : ''}`);
  return s.ok;
};
try {
  // 1. The invitation (sent by Tegh to a new customer: their own workspace, no company yet)
  let code = '';
  await step('01-invite', 'The invitation email arrives with a code and a clear next step', async () => {
    const before = mails().length;
    const r = await owner.call('platform/invitations', {method: 'POST', company: false, json: {action: 'create_account', email: EMAIL, scope: 'workspace', assignments: [], operationKey: 'gate-ftux-journey-' + stamp}});
    if (r.s >= 300) return {ok: false, info: `${r.s} ${r.b?.code} ${r.b?.error}`};
    const m = await waitMail(x => x.t.includes(EMAIL), before, 30000); code = m?.t.match(/invitation code:\s*([A-Z0-9]{5}-[A-Z0-9]{5})/i)?.[1] || '';
    return {ok: !!code, info: code ? 'code received' : 'no code in the email'};
  });
  // 2. Accept the invitation in the browser
  await step('02-accept', 'Accept the invitation: email + code, then name, password and terms', async () => {
    await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts; DELETE FROM invitation_attempts');
    const reg = p.locator('#sr-choose-register'); if (await reg.count()) await click(reg);
    await fill(p.locator('#sr-invite-needed input[name=inviteEmail]'), EMAIL); await fill(p.locator('#sr-invite-needed input[name=inviteCode]'), code); await click(p.locator('#sr-invite-needed button[type=submit]'));
    await p.locator('#sr-invite-form').waitFor({state: 'visible', timeout: 20000});
    const nm = p.locator('#sr-invite-form input[name=displayName]'); if (await nm.isVisible()) await fill(nm, 'Priya Fresh');
    await fill(p.locator('#sr-invite-form input[name=password]'), PW); const cf = p.locator('#sr-invite-form input[name=confirm]'); if (await cf.isVisible()) await fill(cf, PW);
    await click(p.locator('#sr-invite-form input[name=acceptTerms]')); await click(p.locator('#sr-invite-form button[type=submit]'));
    await p.waitForFunction(() => document.querySelector('#sr-mfa-form:not([hidden])') || document.querySelector('#sr-login-form:not([hidden])') || document.querySelector('[data-r210-first-country],.sr-first-owner-setup') || window.TeghPortal, null, {timeout: 30000});
    return {info: await p.evaluate(() => document.querySelector('#sr-mfa-form:not([hidden])') ? 'asked for an emailed sign-in code' : document.querySelector('#sr-login-form:not([hidden])') ? 'sent back to sign in' : document.querySelector('[data-r210-first-country],.sr-first-owner-setup') ? 'signed in; first-company set-up shown' : 'signed in')};
  });
  // 3. First company, as the signed-in screen offers it: country, then the owner questions
  await step('03-country', 'Choose where the business is (Canada) and continue', async () => {
    if (await p.locator('#sr-mfa-form:not([hidden])').count()) { const m = await waitMail(x => x.t.includes(EMAIL) && /\b\d{6}\b/.test(x.t) && !/invitation code/i.test(x.t), Math.max(0, mails().length - 5), 30000); const c = m?.t.match(/\b(\d{6})\b/)?.[1]; if (!c) return {ok: false, info: 'no sign-in code email'}; await fill(p.locator('#sr-mfa-form input[name=code]'), c); await click(p.locator('#sr-mfa-form button[type=submit]')); }
    const f = p.locator('[data-r210-country-form]'); await f.waitFor({timeout: 30000}); { /* R224 FT-U1/FT-U2: the onboarding bar does not ask for a time zone before the country, and the question card sits close under it */ await p.waitForTimeout(400); const L = await p.evaluate(() => { const bar = document.querySelector('.r157-first-steps'), card = document.querySelector('[data-r210-country-form]')?.closest('section') || document.querySelector('[data-r210-country-form]'); const br = bar?.getBoundingClientRect(), cr = card?.getBoundingClientRect(); return {barTimeZone: !!bar?.querySelector('select'), gap: br && cr ? Math.round(cr.top - br.bottom) : null}; }).catch(() => ({})); rec('FL-01', A, 'First company: no time zone question before the country, and no large gap between the onboarding bar and the question card (at most 40 px)', !L.barTimeZone && L.gap !== null && L.gap <= 40 ? 'PASS' : 'FAIL', JSON.stringify(L)); } await f.locator('select[name=country]').selectOption('Canada'); await click(f.locator('button[type=submit]'));
    await p.waitForTimeout(1500);
    return {info: (await p.evaluate(() => [...document.querySelectorAll('.sr-first-owner-setup h2,.sr-first-owner-setup strong, form label strong')].filter(e => e.getBoundingClientRect().width > 0).map(e => e.innerText.trim()).slice(0, 8).join(' | ')))};
  });
  if (process.env.FTUX_DOM) console.log('DOM', JSON.stringify(await p.evaluate(() => ['Accounting and payroll','Company workspace','Hosted securely','Signed in as','Where is the business','How would you like'].map(t => { const e = [...document.querySelectorAll('body *')].find(x => [...x.childNodes].some(n => n.nodeType === 3 && n.textContent.includes(t))); if (!e) return t + ': -'; const chain = []; for (let x = e; x && x !== document.body && chain.length < 5; x = x.parentElement) chain.push(x.tagName.toLowerCase() + (x.className ? '.' + String(x.className).trim().split(/\s+/).join('.') : '')); return t + ': ' + chain.join(' < '); }))));
  await step('04-experience', 'Choose how to keep the books: Guided (a business owner)', async () => {
    const g = p.locator('button,a').filter({hasText: /Start Guided/i}).filter({visible: true}).first(); await g.waitFor({timeout: 20000}); await click(g); await p.waitForTimeout(1500);
    return {info: (await p.evaluate(() => [...document.querySelectorAll('.sr-first-owner-setup h2,.sr-first-owner-question strong')].filter(e => e.getBoundingClientRect().width > 0).map(e => e.innerText.trim()).join(' | '))).slice(0, 300)};
  });
  if (process.env.FTUX_Q5) console.log('Q5', JSON.stringify(await p.evaluate(() => { const q = [...document.querySelectorAll('.sr-first-owner-question')][4]; if (!q) return null; return [...q.querySelectorAll('*')].slice(0, 8).map(e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return `${e.tagName}.${e.className} ${Math.round(r.width)}x${Math.round(r.height)} disp=${s.display} gc=${s.gridColumnStart}/${s.gridColumnEnd} hidden=${e.hidden}`; }); })));
  await step('05-owner-questions', 'Answer the first-company questions (name, type, province, start date, sales tax) and create the company', async () => {
    const f = p.locator('form[data-first-owner-company-form], form[data-r210-general-form]').filter({visible: true}).first(); await f.waitFor({timeout: 20000});
    const fields = await f.evaluate(form => [...form.querySelectorAll('input,select,textarea')].map(e => ({name: e.name, type: e.type, req: e.required, vis: e.getBoundingClientRect().width > 0})));
    const set = async (name, v) => { const l = f.locator(`[name="${name}"]`).first(); if (!await l.count() || !await l.isVisible()) return false; const tag = await l.evaluate(e => e.tagName); if (tag === 'SELECT') await l.selectOption(v); else if ((await l.getAttribute('type')) === 'checkbox') { if (v && !await l.isChecked()) await click(l); } else await fill(l, v); return true; };
    await set('name', 'Maple Fresh Bakery Ltd ' + stamp) || await set('companyName', 'Maple Fresh Bakery Ltd ' + stamp);
    await set('businessType', 'corporation'); await set('province', 'ON'); await set('booksStartDate', '2026-01-01');
    await set('taxRegistered', true); await set('taxNumber', '123456789RT0001');
    await click(f.locator('button[type=submit]').first());
    await p.waitForFunction(() => window.TeghPortal && document.querySelector('.stage') || document.querySelector('.sr-first-owner-error:not(:empty),.sr-gate-error:not(:empty)'), null, {timeout: 60000}).catch(() => {}); await p.waitForTimeout(3000);
    const cid = sql(`SELECT c.id FROM companies c JOIN company_members m ON m.company_id=c.id JOIN users u ON u.id=m.user_id WHERE u.email='${EMAIL}' LIMIT 1`);
    const err = await p.evaluate(() => [...document.querySelectorAll('.sr-first-owner-error,.sr-gate-error')].map(e => e.innerText.trim()).filter(Boolean).join(' '));
    return {ok: !!cid, info: `fields: ${fields.filter(x => x.vis).map(x => x.name + (x.req ? '*' : '')).join(', ')}; company ${cid ? 'created' : 'NOT created'}${err ? '; error: ' + err : ''}`};
  });
  // 6. What the new company asks for next
  await step('06-setup-page', 'After creating the company, the next screen loads and says what to do next', async () => {
    await p.waitForFunction(() => window.TeghPortal && document.querySelector('.srp-page'), null, {timeout: 60000});
    const t0 = Date.now(); let busy = true; while (Date.now() - t0 < 30000) { busy = await p.evaluate(() => [...document.querySelectorAll('.srp-skeleton,[aria-busy="true"],.r22-skeleton,.srp-loading')].some(e => e.getBoundingClientRect().width > 0)); if (!busy) break; await p.waitForTimeout(500); }
    const info = await p.evaluate(() => { const st = document.querySelector('.stage'); const v = e => e.getBoundingClientRect().width > 0; return {title: [...st.querySelectorAll('h1,h2')].filter(v).map(h => h.innerText.trim()).slice(0, 3), actions: [...st.querySelectorAll('button,a[href]')].filter(v).map(b => b.innerText.trim().replace(/\s+/g, ' ')).filter(Boolean).slice(0, 20), text: st.innerText.replace(/\s+/g, ' ').slice(0, 400)}; });
    return {ok: !busy, info: `${busy ? 'STILL LOADING after 30 s; ' : `loaded in ${Math.round((Date.now() - t0) / 100) / 10}s; `}${JSON.stringify(info).slice(0, 900)}`};
  });
  // 7. The six onboarding steps, the way a new owner would do them
  const stepCard = () => p.evaluate(() => { const st = document.querySelector('.stage'); const v = e => e.getBoundingClientRect().width > 0; return {step: (st.innerText.match(/STEP \d OF \d/i) || [''])[0], heading: [...st.querySelectorAll('h2,h3')].filter(v).map(h => h.innerText.trim()).slice(0, 6), links: [...st.querySelectorAll('button,a')].filter(v).map(b => b.innerText.trim().replace(/\s+/g, ' ')).filter(t => t && t.length < 50).slice(0, 25)}; });
  await step('07-chart', 'Onboarding step 2: use Tegh\'s standard chart and mark the step complete', async () => {
    const before = await stepCard();
    const cid0 = sql(`SELECT c.id FROM companies c JOIN company_members m ON m.company_id=c.id JOIN users u ON u.id=m.user_id WHERE u.email='${EMAIL}' LIMIT 1`);
    if (sql(`SELECT JSON_UNQUOTE(JSON_EXTRACT(steps_json,'$.chart.status')) FROM company_onboarding WHERE company_id='${cid0}'`) === 'complete') return {ok: Number(sql(`SELECT COUNT(*) FROM accounts WHERE company_id='${cid0}'`)) > 30, info: `Guided: the standard chart was set up with the company (${sql(`SELECT COUNT(*) FROM accounts WHERE company_id='${cid0}'`)} accounts), step already complete; screen: ${JSON.stringify(before.heading)}`};
    const tpl = p.locator('button,a').filter({hasText: /Apply the template/i}).filter({visible: true}).first(); await click(tpl); await p.waitForTimeout(2500);
    const conf = p.locator('dialog[open] button, [role=dialog] button').filter({hasText: /^(Apply|Continue|Confirm|Yes|Use)/}).filter({visible: true}).first(); if (await conf.count()) { await click(conf); await p.waitForTimeout(2500); }
    const mid = await stepCard();
    const mark = p.locator('button').filter({hasText: /Mark Step 2 Complete/i}).filter({visible: true}).first(); if (await mark.count()) { await click(mark); await p.waitForTimeout(2000); }
    const cid = sql(`SELECT c.id FROM companies c JOIN company_members m ON m.company_id=c.id JOIN users u ON u.id=m.user_id WHERE u.email='${EMAIL}' LIMIT 1`);
    const n = sql(`SELECT COUNT(*) FROM accounts WHERE company_id='${cid}'`), st = sql(`SELECT JSON_UNQUOTE(JSON_EXTRACT(steps_json,'$.chart.status')) FROM company_onboarding WHERE company_id='${cid}'`);
    return {ok: Number(n) > 30 && st === 'complete', info: `accounts ${n}; chart step ${st}; after template: ${JSON.stringify(mid.heading)}; now: ${JSON.stringify((await stepCard()).heading)}`};
  });
  for (const [k, label] of [[3, 'Sales tax codes'], [4, 'Bank and card accounts'], [5, 'Bring in your data'], [6, 'Team and invoices']]) {
    await step(`0${k + 5}-step${k}`, `Onboarding step ${k} (${label}): what it offers, then mark it complete`, async () => {
      const card = await stepCard();
      if (k === 3) { const add = p.locator('button,a').filter({hasText: /Add the starter codes/i}).filter({visible: true}).first(); if (await add.count()) { await click(add); await p.waitForTimeout(2500); const conf = p.locator('dialog[open] button, [role=dialog] button').filter({hasText: /^(Add|Apply|Continue|Confirm|Yes)/}).filter({visible: true}).first(); if (await conf.count()) { await click(conf); await p.waitForTimeout(2500); } } }
      const mark = p.locator('button').filter({hasText: new RegExp(`Mark Step ${k} Complete`, 'i')}).filter({visible: true}).first();
      if (!await mark.count()) return {ok: false, info: `no "Mark Step ${k} Complete" on ${JSON.stringify(card)}`};
      await click(mark); await p.waitForTimeout(2200);
      const msg = await p.evaluate(() => [...document.querySelectorAll('.srp-toast,[role=alert],[role=status],.srp-alert')].filter(e => e.getBoundingClientRect().width > 0).map(e => e.innerText.trim()).filter(Boolean).slice(0, 2).join(' | '));
      const cid = sql(`SELECT c.id FROM companies c JOIN company_members m ON m.company_id=c.id JOIN users u ON u.id=m.user_id WHERE u.email='${EMAIL}' LIMIT 1`);
      const key = ['', '', '', 'tax', 'banks', 'imports', 'team'][k]; const st = sql(`SELECT JSON_UNQUOTE(JSON_EXTRACT(steps_json,'$.${key}.status')) FROM company_onboarding WHERE company_id='${cid}'`);
      return {ok: st === 'complete', info: `offers ${JSON.stringify(card.links.filter(t => !/Mark Step|Back|Next Step|Private beta|⌄/.test(t)).slice(0, 8))}; step ${st}${msg ? '; said: ' + msg.slice(0, 200) : ''}`};
    });
  }
  await step('12-mode', 'After set-up, the owner who chose Guided is in Guided mode (as the set-up screen promised)', async () => {
    const m = await p.evaluate(() => ({ls: Object.keys(localStorage).filter(k => /experience|sr-accountax-company$/.test(k)).map(k => k + '=' + localStorage.getItem(k)), mode: document.documentElement.dataset.bookkeepingMode || '', nav: [...document.querySelectorAll('aside.sidebar nav .srp-nav-parent, aside.sidebar nav > button, aside.sidebar nav a')].map(x => (x.dataset.srpLabel || x.innerText || '').trim()).filter(Boolean).slice(0, 12)}));
    return {ok: m.mode === 'guided', info: `mode ${m.mode || '(none)'}; storage: ${m.ls.join(' ; ')}; sidebar: ${m.nav.join(', ')}`};
  });
  // R224: the first real bookkeeping, through the sidebar the way a new owner finds it: a customer, an invoice that posts
  // with sales tax, a bank statement brought in, and the first statement showing the sale. Every amount is checked in the books.
  const CID = await p.evaluate(() => localStorage.getItem('sr-accountax-company') || '');
  const side = async (parent, item) => {
    const par = p.locator('aside.sidebar nav button').filter({hasText: new RegExp('^\\s*' + parent)}).filter({visible: true}).first();
    if (await par.getAttribute('aria-expanded') !== 'true') { await click(par); await p.waitForTimeout(500); }
    await click(p.locator('aside.sidebar .srp-subnav.is-open button').filter({hasText: new RegExp('^\\s*' + item + '\\s*$')}).filter({visible: true}).first()); await p.waitForTimeout(2800);
  };
  const confirmDialog = async () => { for (let i = 0; i < 8; i++) { const d = p.locator('[role=dialog] button:visible,[role=alertdialog] button:visible').filter({hasText: /^(Continue|Confirm|Post|Issue|Yes|Import|OK)/}); if (await d.count()) { await click(d.first()); await p.waitForTimeout(800); return true; } await p.waitForTimeout(400); } return false; };
  const today = await p.evaluate(() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
  await step('13-first-customer', 'First customer: Money In › Customers › New Customer, fill name and email, save', async () => {
    await side('Money In', 'Customers'); await click(p.locator('.srp-page button:visible', {hasText: 'New Customer'}).first()); await p.waitForTimeout(2000); const f = p.locator('.srp-page').last().locator('[data-customer-form]'); await f.waitFor({timeout: 15000});
    await fill(f.locator('[name=name]'), 'Riverside Cafe'); await fill(f.locator('[name=email]'), 'riverside@example.test');
    const prov = f.locator('[name=province]'); if (await prov.count()) await prov.selectOption('ON').catch(() => {});
    await click(f.getByRole('button', {name: /Create Customer|Save/})); await p.waitForTimeout(2500);
    const n = sql(`SELECT COUNT(*) FROM customers WHERE company_id='${CID}' AND name='Riverside Cafe'`);
    return {ok: n === '1', info: `customer saved: ${n}`};
  });
  await step('14-first-invoice', 'First invoice: Money In › Invoices › New Invoice, one line of $500 × 2, issue it; it posts Dr AR $1,130 / Cr sales $1,000 / Cr HST $130', async () => {
    await side('Money In', 'Invoices'); await click(p.locator('.srp-page button:visible', {hasText: 'New Invoice'}).first()); await p.waitForTimeout(2500); const f = p.locator('.srp-page').last().locator('[data-r151-form]'); await f.waitFor({timeout: 15000});
    const party = f.locator('[name=partyId]'); const v = await party.evaluate(s => [...s.options].find(o => /Riverside Cafe/.test(o.text))?.value); if (!v) return {ok: false, info: 'the new customer is not offered on the invoice'}; await party.selectOption(v); await p.waitForTimeout(800);
    await fill(f.locator('[name=description]').first(), 'Catering, opening week'); await fill(f.locator('[name=qty]').first(), '2'); await fill(f.locator('[name=rate]').first(), '500'); await p.waitForTimeout(800);
    const shown = await f.evaluate(el => /1,130\.00/.test(el.textContent));
    await click(f.locator('[data-r151-save=post]')); await confirmDialog(); await p.waitForTimeout(2800);
    const inv = sql(`SELECT CONCAT(id,'|',total_cents,'|',status) FROM invoices WHERE company_id='${CID}' ORDER BY created_at DESC LIMIT 1`); const [id, total, status] = inv.split('|');
    const j = id ? sql(`SELECT CONCAT(SUM(jl.debit_cents),'|',SUM(jl.credit_cents),'|',GROUP_CONCAT(DISTINCT a.code ORDER BY a.code)) FROM journal_entries je JOIN journal_lines jl ON jl.journal_entry_id=je.id JOIN accounts a ON a.id=jl.account_id WHERE je.company_id='${CID}' AND je.source_id='${id}' AND je.status='posted'`) : '';
    const [dr, cr, codes] = (j || '||').split('|');
    return {ok: total === '113000' && dr === '113000' && cr === '113000' && /1200/.test(codes || '') && /2100/.test(codes || '') && /4000/.test(codes || ''), info: `total ${total} ${status}; journal Dr ${dr} Cr ${cr} accounts ${codes}; form showed $1,130.00: ${shown}`};
  });
  await step('15-first-statement-import', 'First bank statement: Banking › Upload Statement › this month, a CSV with the customer’s $1,130 deposit, preview, import', async () => {
    const csv = `/tmp/ftux-${stamp}.csv`; fs.writeFileSync(csv, `Date,Description,Reference,Amount,Balance,Currency\n${today},"E-TRANSFER RIVERSIDE CAFE",ET-${stamp},1130.00,1130.00,CAD\n`);
    await side('Banking', 'Upload Statement');
    const month = await p.evaluate(() => new Date().toLocaleString('en-CA', {month: 'long', year: 'numeric'}));
    const row = p.locator('.srp-page').last().locator('*').filter({hasText: new RegExp('^\\s*' + month)}).filter({has: p.locator('button', {hasText: 'Upload Statement'})}).last();
    await click(row.locator('button', {hasText: 'Upload Statement'}).first()); await p.waitForTimeout(1500);
    const f = p.locator('.srp-page').last().locator('[data-r163-upload-form]'); await f.waitFor({timeout: 15000});
    await f.locator('[name=file]').setInputFiles(csv); await click(f.locator('button', {hasText: /Upload and Check|Upload and Preview/})); 
    const go = p.locator('button:visible', {hasText: 'Continue with import'}); await go.waitFor({timeout: 20000}); await click(go); await p.waitForTimeout(1200); await confirmDialog(); await p.waitForTimeout(2500);
    const n = sql(`SELECT COUNT(*) FROM bank_transactions WHERE company_id='${CID}' AND amount_cents=113000`);
    return {ok: n === '1', info: `bank lines with $1,130.00: ${n}`};
  });
  await step('16-first-profit-and-loss', 'First statement: Reports › Profit and Loss shows the $1,000 sale as income', async () => {
    const rep = p.locator('aside.sidebar nav button').filter({hasText: /^\s*Reports/}).filter({visible: true}).first(); await click(rep); await p.waitForTimeout(2500);
    const card = p.locator('.srp-page,.stage').last().locator('button,a,[data-report]').filter({hasText: /Profit (and|&) Loss/i}).filter({visible: true}).first(); await click(card); await p.waitForTimeout(4500);
    const r = await p.evaluate(() => { const pg = [...document.querySelectorAll('.srp-page')].pop(); const t = [...pg.querySelectorAll('table')].find(x => x.getBoundingClientRect().width > 0); const body = t ? [...t.querySelectorAll('tbody tr')].map(tr => tr.innerText) : []; return {monthly: !!t && [...t.querySelectorAll('thead th')].some(h => /Jan \d{4}/.test(h.textContent)), netLabels: (body.join('\n').match(/net profit/gi) || []).length, income: body.some(x => /1,000\.00/.test(x))}; });
    /* R224 V-31: a Guided owner sees the sale in the table itself (one total column), and the net profit row is labelled once */
    return {ok: r.income && !r.monthly && r.netLabels === 1, info: JSON.stringify(r)};
  });
} finally {
  fs.writeFileSync(process.env.FTUX_OUT || '/srv/gate/ev/journey-ftux.json', JSON.stringify({email: EMAIL, steps, inviteRequests: posts}, null, 1)); if (process.env.FTUX_DEBUG) console.log(posts.join('\n')); save('journey-ftux-checks.json'); await b.close();
}
