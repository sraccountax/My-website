// R214: review fixes 3 (year-end), 4 (party credit balances), 6 (inventory), 7 (void on a date), 8 (depreciation and impairment).
import {S, sql, rec, save, need} from './lib.mjs';

const A = 'R214';
const t = async (id, title, fn) => { try { const r = await fn(); rec(id, A, title, r.ok ? 'PASS' : 'FAIL', r.info); return r.ok; } catch (e) { rec(id, A, title, 'FAIL', String(e.message || e).slice(0, 600)); return false; } };
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const tag = Date.now().toString(36);
let k = 0; const key = p => `r214-${p}-${tag}-${++k}`.padEnd(24, 'x');
const acct = (co, code) => sql(`SELECT id FROM accounts WHERE company_id='${co}' AND code='${code}'`);
const gl = (co, code, to = '2026-12-31') => Number(sql(`SELECT COALESCE(SUM(jl.debit_cents-jl.credit_cents),0) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id JOIN accounts a ON a.id=jl.account_id WHERE je.company_id='${co}' AND je.status='posted' AND a.code='${code}' AND je.entry_date<='${to}'`));
const out = async (kk, q) => need(kk, await o.call(`professional-output/v5980/${kk}?${q}`)).output;
const company = async (name, extra = {}) => { const c = need('company', await o.call('companies', {method: 'POST', company: false, json: {businessType: 'corporation', country: 'Canada', province: 'ON', taxRegistered: false, moduleMode: 'accounting', fiscalYearEnd: '12-31', booksStartDate: '2025-01-01', chartTemplate: 'default', currency: 'CAD', name: name + ' ' + tag, accountingBasis: 'accrual', ...extra}})).company.id; o.cid = c; return c; };
const tm = async () => (await o.call('invoice-templates')).b.templates?.[0]?.id;
const customer = async n => need('cust', await o.call('customers', {method: 'POST', json: {name: n + ' ' + tag, email: '', phone: '', billingAddress: '1 Ave', country: 'Canada', province: 'ON'}})).customer.id;
const vendor = async n => { const r = need('vendor', await o.call('vendors', {method: 'POST', json: {name: n + ' ' + tag, email: '', address: '', defaultTermsDays: 30, currency: 'CAD', defaultExpenseAccountId: null}})); return r.vendor?.id || r.id; };
const row = (m, pred) => (m.rows || []).find(pred);

try {
  // ---------- 3 and 4: balance sheet ----------
  const C1 = await company('R214 Balance');
  const bank1 = acct(C1, '1000'), rev1 = acct(C1, '4000');
  need('j2025', await o.call('journals', {method: 'POST', json: {date: '2025-06-30', memo: 'Prior year sale', lines: [{accountId: bank1, debitCents: 100000, creditCents: 0}, {accountId: rev1, debitCents: 0, creditCents: 100000}]}}));
  need('j2026', await o.call('journals', {method: 'POST', json: {date: '2026-03-31', memo: 'This year sale', lines: [{accountId: bank1, debitCents: 30000, creditCents: 0}, {accountId: rev1, debitCents: 0, creditCents: 30000}]}}));
  const cu1 = await customer('R214 Deposit Customer'), cu2 = await customer('R214 Owing Customer');
  need('advance', await o.call('payments', {method: 'POST', json: {type: 'customer', partyId: cu1, paymentDate: '2026-09-10', reference: 'Deposit', foreignAmountCents: 20000, paymentAccountId: bank1, currency: 'CAD', operationKey: key('adv')}}));
  need('inv owing', await o.call('invoices', {method: 'POST', json: {customerId: cu2, issueDate: '2026-09-12', dueDate: '2026-10-12', currency: 'CAD', templateId: await tm(), issue: true, lines: [{description: 'Work', quantity: 1, unitPriceCents: 50000, taxable: false}]}}));

  await t('R214-01', 'Balance sheet: profit of earlier fiscal years is in Retained Earnings and only this fiscal year\'s profit is current earnings (1,000.00 in 2025, 800.00 in 2026); total equity and the balance are unchanged', async () => {
    const m = await out('balance-sheet', 'asOf=2026-09-30');
    const re = row(m, r => r.accountCode === '3200'), cur = row(m, r => /Current year earnings/.test(r.accountName));
    return {ok: re?.amountCents === 100000 && cur?.amountCents === 80000 && (m.totals?.differenceCents ?? 0) === 0, info: JSON.stringify({re, cur, totals: m.totals})};
  });
  await t('R214-02', 'Balance sheet: a customer deposit (200.00) is shown as a liability and Accounts Receivable is shown before it (500.00), while the ledger keeps 1200 at 300.00', async () => {
    const m = await out('balance-sheet', 'asOf=2026-09-30');
    const ar = row(m, r => r.accountCode === '1200'), dep = row(m, r => /Customer deposits/.test(r.accountName));
    return {ok: ar?.amountCents === 50000 && dep?.amountCents === 20000 && gl(C1, '1200') === 30000 && (m.totals?.differenceCents ?? 0) === 0, info: JSON.stringify({ar, dep, ledger: gl(C1, '1200')})};
  });

  // ---------- 7: void on a date ----------
  const inv7 = need('inv7', await o.call('invoices', {method: 'POST', json: {customerId: cu2, issueDate: '2026-09-15', dueDate: '2026-10-15', currency: 'CAD', templateId: await tm(), issue: true, lines: [{description: 'Cancelled later', quantity: 1, unitPriceCents: 7000, taxable: false}]}})).invoice;
  await t('R214-03', 'Void "reverse on a date": the September invoice stays in September, a reversing entry is posted on 1 October, the receivables subledger agrees with the ledger on both dates, and restoring it is refused', async () => {
    const r = await o.call('voids/apply', {method: 'POST', json: {entityType: 'invoice', entityId: inv7.id, reason: 'Customer cancelled the order after month-end', confirmed: true, mode: 'reverse_on_date', voidDate: '2026-10-01'}});
    const sep = gl(C1, '4000', '2026-09-30'), oct = gl(C1, '4000', '2026-10-01');
    const orig = sql(`SELECT status FROM journal_entries WHERE id=(SELECT issued_journal_entry_id FROM invoices WHERE id='${inv7.id}')`);
    const tb1 = await out('ar-trial-balance', 'start=2026-09-01&end=2026-09-30'), tb2 = await out('ar-trial-balance', 'start=2026-09-01&end=2026-10-01');
    const restore = await o.call('voids/restore', {method: 'POST', json: {entityType: 'invoice', entityId: inv7.id, reason: 'Trying to restore it again'}});
    const ok1 = tb1.controlTotals?.control?.status ?? tb1.controlTotals?.status ?? JSON.stringify(tb1.controlTotals).includes('"difference"') ? 'diff' : 'ok';
    const sepAr = JSON.stringify(tb1.controlTotals || {}), octAr = JSON.stringify(tb2.controlTotals || {});
    return {ok: r.s === 200 && orig === 'posted' && sep === -187000 && oct === -180000 && !/"differenceCents":-?[1-9]/.test(sepAr) && !/"differenceCents":-?[1-9]/.test(octAr) && restore.s === 409,
      info: JSON.stringify({void: [r.s, r.b?.mode, r.b?.error], orig, sep, oct, restore: [restore.s, restore.b?.code], sepAr: sepAr.slice(0, 200), octAr: octAr.slice(0, 200), ok1})};
  });

  // ---------- 8: declining balance and impairment ----------
  const assetBody = (name, method, extra = {}) => ({name: name + ' ' + tag, acquisitionDate: '2026-10-01', inServiceDate: '2026-10-01', originalCostCents: 1000000, salvageValueCents: 0, usefulLifeMonths: 60, assetAccountId: acct(C1, '1500'), depreciationExpenseAccountId: acct(C1, '6810'), accumulatedDepreciationAccountId: acct(C1, '1590'), method, ...extra});
  await t('R214-04', 'Declining balance (200%): the first month is 333.33 on 10,000.00 over 60 months, later months fall, and the schedule ends exactly at the residual value', async () => {
    const r = need('asset', await o.call('advanced/assets', {method: 'POST', json: assetBody('R214 Truck', 'declining_balance', {decliningFactorBps: 20000})}), [200, 201]);
    const id = r.asset.id;
    const lines = sql(`SELECT GROUP_CONCAT(depreciation_cents ORDER BY sequence_number) FROM asset_depreciation_lines WHERE asset_id='${id}'`).split(',').map(Number);
    const sum = lines.reduce((a, b) => a + b, 0);
    return {ok: lines[0] === 33333 && lines[1] < lines[0] && lines[11] < lines[1] && sum === 1000000 && lines.length === 60 && sql(`SELECT method FROM fixed_assets WHERE id='${id}'`) === 'declining_balance', info: JSON.stringify({first: lines.slice(0, 3), last: lines.slice(-3), sum, n: lines.length})};
  });
  await t('R214-05', 'Impairment: writing a straight-line asset down to a recoverable 6,000.00 posts a 4,000.00 loss against accumulated depreciation and re-plans the remaining depreciation to 6,000.00', async () => {
    const id = need('asset2', await o.call('advanced/assets', {method: 'POST', json: assetBody('R214 Machine', 'straight_line')}), [200, 201]).asset.id;
    const r = await o.call('advanced/assets/impair', {method: 'POST', json: {assetId: id, date: '2026-10-01', recoverableAmountCents: 600000, lossAccountId: acct(C1, '6810'), reason: 'Market value fell after a newer model launched'}});
    const future = Number(sql(`SELECT COALESCE(SUM(depreciation_cents),0) FROM asset_depreciation_lines WHERE asset_id='${id}' AND status='planned'`));
    return {ok: r.s === 201 && r.b.impairment?.lossCents === 400000 && future === 600000 && gl(C1, '1590') <= -400000, info: JSON.stringify({s: r.s, b: r.b?.impairment || r.b, future, accum: gl(C1, '1590')})};
  });

  // ---------- 6: inventory ----------
  const invCo = async (method, framework) => {
    const c = await company('R214 Stock ' + method, framework ? {reportingFramework: framework} : {});
    return c;
  };
  const setup = async (co, method) => {
    const s = await o.call('inventory/settings', {method: 'POST', json: {enabled: true, method}});
    if (s.s !== 200) return {s};
    const p = need('product', await o.call('portal/products', {method: 'POST', json: {kind: 'product', code: 'W-' + method.slice(0, 4) + tag.slice(-4), name: 'Widget ' + method + ' ' + tag, description: '', unitPriceCents: 1000}}), [200, 201]);
    const pid = p.item?.id || p.id || p.product?.id;
    need('track', await o.call('inventory/items', {method: 'POST', json: {productServiceId: pid, unit: 'each', reorderLevel: 3}}));
    const v = await vendor('R214 Supplier'), c = await customer('R214 Buyer');
    const bill = async (n, unit, date) => need('bill', await o.call('bills', {method: 'POST', json: {vendorId: v, number: 'B' + n + '-' + tag, billDate: date, dueDate: '2026-10-30', currency: 'CAD', taxEntryMode: 'exclusive', memo: 'Stock', issue: true, lines: [{description: 'Widgets', quantity: 10, unitPriceCents: unit, accountId: acct(co, '6000'), productServiceId: pid, taxCodeId: ''}]}}));
    await bill(1, 500, '2026-09-01'); await bill(2, 700, '2026-09-05');
    return {pid, cust: c, vend: v};
  };
  const sell = async (cust, pid, q, date = '2026-09-10') => o.call('invoices', {method: 'POST', json: {customerId: cust, issueDate: date, dueDate: '2026-10-30', currency: 'CAD', templateId: await tm(), issue: true, lines: [{description: 'Widgets', quantity: q, unitPriceCents: 1000, taxable: false, productServiceId: pid}]}});

  const WA = await invCo('weighted'); const wa = await setup(WA, 'weighted_average'); const waSale = await sell(wa.cust, wa.pid, 15);
  const FI = await invCo('fifo'); const fi = await setup(FI, 'fifo'); const fiSale = await sell(fi.cust, fi.pid, 15);
  await t('R214-06', 'Inventory costs a sale of 15 after buying 10 at 5.00 and 10 at 7.00: weighted average 90.00, FIFO 85.00; Inventory keeps the rest (30.00 and 35.00) and bills moved the cost from Cost of Sales to Inventory', async () => {
    return {ok: [200, 201].includes(waSale.s) && [200, 201].includes(fiSale.s) && gl(WA, '6000') === 9000 && gl(WA, '1400') === 3000 && gl(FI, '6000') === 8500 && gl(FI, '1400') === 3500,
      info: JSON.stringify({wa: [waSale.s, gl(WA, '6000'), gl(WA, '1400')], fifo: [fiSale.s, gl(FI, '6000'), gl(FI, '1400'), fiSale.b?.error]})};
  });
  await t('R214-07', 'LIFO is refused for a company that does not report under US GAAP (IFRS, ASPE, Ind AS prohibit it); a US GAAP company gets LIFO cost 95.00 for the same sale and a LIFO reserve of 10.00', async () => {
    const IF = await invCo('ifrs', 'ifrs');
    const refused = await o.call('inventory/settings', {method: 'POST', json: {enabled: true, method: 'lifo'}});
    const LI = await invCo('lifo'); const r = await o.call('inventory/settings', {method: 'POST', json: {enabled: true, method: 'lifo', reportingFramework: 'us_gaap'}});
    const li = await setup(LI, 'lifo'); const sale = await sell(li.cust, li.pid, 15);
    const ws = need('ws', await o.call('inventory')); const item = ws.items[0];
    return {ok: refused.s === 422 && refused.b?.code === 'inventory_lifo_not_permitted' && r.s === 200 && [200, 201].includes(sale.s) && gl(LI, '6000') === 9500 && item?.lifoReserveCents === 1000 && item?.valueCents === 2500,
      info: JSON.stringify({refused: [refused.s, refused.b?.code], lifo: [r.s, sale.s, gl(LI, '6000'), item]})};
  });
  o.cid = FI;
  await t('R214-08', 'Selling more than is on hand refuses the whole invoice: no invoice, no entry, no stock movement', async () => {
    const before = sql(`SELECT COUNT(*) FROM invoices WHERE company_id='${FI}'`);
    const r = await sell(fi.cust, fi.pid, 50);
    return {ok: r.s === 409 && r.b?.code === 'inventory_insufficient_stock' && sql(`SELECT COUNT(*) FROM invoices WHERE company_id='${FI}'`) === before, info: JSON.stringify([r.s, r.b?.code, r.b?.error])};
  });
  await t('R214-09', 'A credit note returning 2 widgets puts them back at the cost they left at on that sale (85.00 / 15 = 5.67 each): Inventory +11.33, Cost of Sales -11.33', async () => {
    const invId = sql(`SELECT id FROM invoices WHERE company_id='${FI}' ORDER BY created_at LIMIT 1`), line = sql(`SELECT id FROM invoice_lines WHERE invoice_id='${invId}' LIMIT 1`);
    const inv0 = gl(FI, '1400'), cogs0 = gl(FI, '6000');
    const cn = need('cn', await o.call('accounting-notes', {method: 'POST', json: {kind: 'customer_credit', sourceId: invId, date: '2026-09-20', subtotalCents: 2000, taxCents: 0, memo: 'Return of 2', operationKey: key('cn'), lines: [{description: 'Widgets returned', quantityMilli: 2000, foreignUnitPriceCents: 1000, sourceLineId: line}]}}));
    const post = await o.call('accounting-notes', {method: 'PATCH', json: {noteId: cn.note?.id || cn.id, action: 'post'}});
    return {ok: post.s === 200 && gl(FI, '1400') - inv0 === 1133 && gl(FI, '6000') - cogs0 === -1133, info: JSON.stringify({post: [post.s, post.b?.error], inv: gl(FI, '1400') - inv0, cogs: gl(FI, '6000') - cogs0})};
  });
  await t('R214-10', 'Voiding an invoice that moved stock: "remove" is refused; "reverse on a date" brings the stock back and reverses its cost on that date', async () => {
    const s2 = need('sale2', await sell(fi.cust, fi.pid, 1, '2026-09-21')).invoice;
    const inv0 = gl(FI, '1400');
    const bad = await o.call('voids/apply', {method: 'POST', json: {entityType: 'invoice', entityId: s2.id, reason: 'Entered for the wrong customer', confirmed: true}});
    const good = await o.call('voids/apply', {method: 'POST', json: {entityType: 'invoice', entityId: s2.id, reason: 'Entered for the wrong customer', confirmed: true, mode: 'reverse_on_date', voidDate: '2026-09-22'}});
    return {ok: bad.s === 409 && bad.b?.code === 'inventory_void_mode_required' && good.s === 200 && gl(FI, '1400') - inv0 === 700, info: JSON.stringify({bad: [bad.s, bad.b?.code], good: [good.s, good.b?.error], inv: gl(FI, '1400') - inv0})};
  });
  await t('R214-11', 'Count, transfer and write-down: a count short by 1 posts the shortage at cost; a transfer moves quantity only; a write-down to 3.00 a unit expenses the difference; the stock records agree with the Inventory account', async () => {
    let ws = need('ws', await o.call('inventory')); const item = ws.items[0], main = ws.locations[0].id;
    need('loc', await o.call('inventory/locations', {method: 'POST', json: {name: 'Back room'}}));
    ws = need('ws2', await o.call('inventory')); const back = ws.locations.find(l => l.name === 'Back room').id;
    const onHand = ws.items[0].quantity;
    const cnt = need('count', await o.call('inventory/counts', {method: 'POST', json: {locationId: main, date: '2026-09-25', lines: [{itemId: item.id, counted: onHand - 1}]}}), [201]);
    const adj0 = gl(FI, '6010');
    need('postcount', await o.call('inventory/counts/post', {method: 'POST', json: {countId: cnt.countId}}));
    const shortage = gl(FI, '6010') - adj0;
    need('xfer', await o.call('inventory/transfers', {method: 'POST', json: {itemId: item.id, fromLocationId: main, toLocationId: back, quantity: 2, date: '2026-09-26'}}));
    const wd = need('wd', await o.call('inventory/writedowns', {method: 'POST', json: {itemId: item.id, date: '2026-09-30', nrvPerUnitCents: 300, reason: 'Newer model released; dealers quote 3.00'}}), [201]);
    const check = need('check', await o.call('inventory/check'));
    ws = need('ws3', await o.call('inventory'));
    return {ok: shortage === 700 && ws.items[0].byLocation[back] === 2 && wd.writedown.nrvCents === Math.round(300 * (onHand - 1)) && check.status === 'ok' && check.ledgerDifferenceCents === 0,
      info: JSON.stringify({shortage, byLoc: ws.items[0].byLocation, wd: wd.writedown, check})};
  });
  await t('R214-12', 'Inventory reports: valuation agrees with the Inventory account; movement history and cost of goods sold with gross margin come from the same records', async () => {
    const v = await out('inventory-valuation', 'asOf=2026-09-30'), mv = await out('inventory-movements', 'start=2026-09-01&end=2026-09-30'), cg = await out('inventory-cogs', 'start=2026-09-01&end=2026-09-30');
    const sale = (cg.rows || [])[0];
    return {ok: v.controlTotals?.inventoryAccount?.status === 'reconciled' && (mv.rows || []).length >= 6 && sale?.cogsCents === 8500 && sale?.revenueCents === 15000 && sale?.marginCents === 6500,
      info: JSON.stringify({v: v.controlTotals, moves: (mv.rows || []).map(r => r.kind), sale})};
  });
  await t('R214-13', 'Stock keeper role: counts and transfers are allowed, costs are hidden, and valuation reports and adjustments are refused', async () => {
    const other = sql(`SELECT id FROM users WHERE email='otherowner@gate.test'`);
    sql(`INSERT INTO company_members (company_id,user_id,role,status) VALUES ('${FI}','${other}','stock_keeper','active') ON DUPLICATE KEY UPDATE role='stock_keeper',status='active'`);
    const kp = new S(); await kp.login('otherowner@gate.test', process.env.GATE_MEMBER_PW); kp.cid = FI;
    const ws = await kp.call('inventory');
    const adj = await kp.call('inventory/adjustments', {method: 'POST', json: {itemId: ws.b.items?.[0]?.id, direction: 'out', quantity: 1, reasonCode: 'damage', date: '2026-09-30'}});
    const rep = await kp.call('professional-output/v5980/inventory-valuation?asOf=2026-09-30');
    const inv = await kp.call('documents/trade?direction=sale');
    return {ok: ws.s === 200 && ws.b.access === 'keeper' && ws.b.items?.[0] && !('valueCents' in ws.b.items[0]) && adj.s === 403 && rep.s === 403 && inv.s === 403,
      info: JSON.stringify({ws: [ws.s, ws.b?.access, Object.keys(ws.b?.items?.[0] || {})], adj: adj.s, rep: rep.s, inv: inv.s})};
  });
} finally {
  save('r214.json');
}
