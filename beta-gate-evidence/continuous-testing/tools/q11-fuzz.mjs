// Q11: random (seeded, reproducible) journal entries on gate2 plus invalid ones, then ledger invariants.
// usage: . gate2-env.sh; . test-creds.env; node q11-fuzz.mjs <companyId> <count> <seed> <out.json>
import fs from 'fs';
import { S } from './lib.mjs';
import { execFileSync } from 'child_process';
// UTF-8 client, so memos with accents and currency signs are found (the shared helper uses the server default, latin1)
const sql = q => execFileSync('mysql', ['--default-character-set=utf8mb4', process.env.GATE_DB || 'tegh_gate2', '-N', '-B', '-e', q], { encoding: 'utf8' }).trim();
const [CID, N = '150', SEED = '1', OUT = '/srv/gate2/q8/q11.json'] = process.argv.slice(2);
let seed = Number(SEED) >>> 0; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const pick = a => a[Math.floor(rnd() * a.length)], int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
const amount = () => pick([1, 2, 99, 100, 101, 999, 12345, int(1, 5000000), int(1, 99), 99999999, 1000000000]);
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW); o.cid = CID;
const accounts = sql(`SELECT id FROM accounts WHERE company_id='${CID}' AND active=1`).split('\n').filter(Boolean);
const other = sql(`SELECT id FROM accounts WHERE company_id<>'${CID}' LIMIT 1`);
const dates = ['2026-09-30', '2026-09-15', '2026-08-31', '2026-07-01'].filter(d => !Number(sql(`SELECT COUNT(*) FROM period_locks WHERE company_id='${CID}' AND locked=1 AND '${d}' BETWEEN period_start AND period_end`)));
const before = Number(sql(`SELECT COUNT(*) FROM journal_entries WHERE company_id='${CID}'`));
const res = { company: CID, seed: SEED, valid: { posted: 0, refused: {} }, invalid: {}, problems: [] };
const posted = [];
for (let i = 0; i < Number(N); i++) {
  const n = int(2, 6), lines = [];
  for (let k = 0; k < n - 1; k++) { const a = amount(); lines.push(rnd() < .5 ? { accountId: pick(accounts), debitCents: a, creditCents: 0 } : { accountId: pick(accounts), debitCents: 0, creditCents: a }); }
  const d = lines.reduce((s, l) => s + l.debitCents - l.creditCents, 0);
  if (d === 0) lines.push({ accountId: pick(accounts), debitCents: 1, creditCents: 0 }, { accountId: pick(accounts), debitCents: 0, creditCents: 1 });
  else lines.push(d > 0 ? { accountId: pick(accounts), debitCents: 0, creditCents: d } : { accountId: pick(accounts), debitCents: -d, creditCents: 0 });
  const memo = `Q11 ${SEED}-${i} ${pick(['', '<b>x</b>', 'Ünïcødé ₹ € £', "O'Brien & Co", 'x'.repeat(200)])}`;
  const r = await o.call('journals', { method: 'POST', json: { date: pick(dates), memo, lines } });
  if (r.s === 200 || r.s === 201) { res.valid.posted++; posted.push({ memo, lines }); }
  else { const k = `${r.s} ${String(r.b?.error || r.b?.code || '').slice(0, 80)}`; res.valid.refused[k] = (res.valid.refused[k] || 0) + 1; }
}
// invalid entries: each must be refused (4xx) and leave nothing behind
const a1 = accounts[0], a2 = accounts[1];
const bad = {
  unbalanced: [{ accountId: a1, debitCents: 100, creditCents: 0 }, { accountId: a2, debitCents: 0, creditCents: 99 }],
  zero: [{ accountId: a1, debitCents: 0, creditCents: 0 }, { accountId: a2, debitCents: 0, creditCents: 0 }],
  negative: [{ accountId: a1, debitCents: -100, creditCents: 0 }, { accountId: a2, debitCents: -100, creditCents: 0 }],
  bothSides: [{ accountId: a1, debitCents: 100, creditCents: 100 }, { accountId: a2, debitCents: 0, creditCents: 0 }],
  fraction: [{ accountId: a1, debitCents: 100.5, creditCents: 0 }, { accountId: a2, debitCents: 0, creditCents: 100.5 }],
  string: [{ accountId: a1, debitCents: '100', creditCents: 0 }, { accountId: a2, debitCents: 0, creditCents: '1e2' }],
  oneLine: [{ accountId: a1, debitCents: 100, creditCents: 0 }],
  otherCompanyAccount: [{ accountId: other, debitCents: 100, creditCents: 0 }, { accountId: a2, debitCents: 0, creditCents: 100 }],
  unknownAccount: [{ accountId: 'account_doesnotexist', debitCents: 100, creditCents: 0 }, { accountId: a2, debitCents: 0, creditCents: 100 }],
  huge: [{ accountId: a1, debitCents: 9.3e18, creditCents: 0 }, { accountId: a2, debitCents: 0, creditCents: 9.3e18 }],
};
for (const [k, lines] of Object.entries(bad)) {
  const memo = `Q11 invalid ${k} ${SEED}`;
  const r = await o.call('journals', { method: 'POST', json: { date: '2026-09-30', memo, lines } });
  const left = Number(sql(`SELECT COUNT(*) FROM journal_entries WHERE company_id='${CID}' AND memo='${memo.replace(/'/g, "''")}'`));
  res.invalid[k] = { status: r.s, left };
  if (!(r.s >= 400 && r.s < 500) || left) res.problems.push(`invalid ${k}: status ${r.s}, entries left ${left}`);
}
for (const [k, date] of Object.entries({ badDate: '2026-02-30', noDate: '', farFuture: '2099-01-01' })) {
  const memo = `Q11 date ${k} ${SEED}`;
  const r = await o.call('journals', { method: 'POST', json: { date, memo, lines: bad.unbalanced.map((l, i) => i ? { ...l, creditCents: 100 } : l) } });
  res.invalid[k] = { status: r.s };
  if (k !== 'farFuture' && !(r.s >= 400 && r.s < 500)) res.problems.push(`date ${k}: status ${r.s}`);
}
// each accepted entry is stored exactly as sent
for (const p of posted) {
  const id = sql(`SELECT id FROM journal_entries WHERE company_id='${CID}' AND memo='${p.memo.replace(/'/g, "''")}' ORDER BY created_at DESC LIMIT 1`);
  if (!id) { res.problems.push(`posted but not stored: ${p.memo.slice(0, 40)}`); continue; }
  const got = sql(`SELECT account_id,debit_cents,credit_cents FROM journal_lines WHERE journal_entry_id='${id}' ORDER BY account_id,debit_cents,credit_cents`).split('\n').sort().join('|');
  const want = p.lines.map(l => `${l.accountId}\t${l.debitCents}\t${l.creditCents}`).sort().join('|');
  if (got !== want) res.problems.push(`stored lines differ for ${p.memo.slice(0, 40)}`);
}
// ledger invariants for this company
const inv = {
  unbalancedEntries: `SELECT COUNT(*) FROM (SELECT e.id FROM journal_entries e JOIN journal_lines l ON l.journal_entry_id=e.id WHERE e.company_id='${CID}' GROUP BY e.id HAVING SUM(l.debit_cents)<>SUM(l.credit_cents)) x`,
  trialBalanceOff: `SELECT ABS(COALESCE(SUM(l.debit_cents)-SUM(l.credit_cents),0)) FROM journal_entries e JOIN journal_lines l ON l.journal_entry_id=e.id WHERE e.company_id='${CID}'`,
  bothSides: `SELECT COUNT(*) FROM journal_lines l JOIN journal_entries e ON e.id=l.journal_entry_id WHERE e.company_id='${CID}' AND l.debit_cents<>0 AND l.credit_cents<>0`,
  negative: `SELECT COUNT(*) FROM journal_lines l JOIN journal_entries e ON e.id=l.journal_entry_id WHERE e.company_id='${CID}' AND (l.debit_cents<0 OR l.credit_cents<0)`,
  crossCompany: `SELECT COUNT(*) FROM journal_lines l JOIN journal_entries e ON e.id=l.journal_entry_id JOIN accounts a ON a.id=l.account_id WHERE e.company_id='${CID}' AND a.company_id<>e.company_id`,
};
res.invariants = {};
for (const [k, q] of Object.entries(inv)) { const v = Number(sql(q)); res.invariants[k] = v; if (v) res.problems.push(`invariant ${k} = ${v}`); }
res.entriesAdded = Number(sql(`SELECT COUNT(*) FROM journal_entries WHERE company_id='${CID}'`)) - before;
if (res.entriesAdded !== res.valid.posted) res.problems.push(`entries added ${res.entriesAdded} but ${res.valid.posted} accepted`);
fs.writeFileSync(OUT, JSON.stringify(res, null, 1));
console.log(JSON.stringify({ posted: res.valid.posted, refusedValid: res.valid.refused, invalid: res.invalid, invariants: res.invariants, problems: res.problems }, null, 1));
