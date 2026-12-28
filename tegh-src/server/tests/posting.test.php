<?php
// P6 (Q1): journal posting rules, run on the real add_journal_entry / assert_period_open against an in-memory SQLite
// database (synthetic companies only). usage: php tegh-src/server/tests/posting.test.php
declare(strict_types=1);
final class TeghTestFail extends RuntimeException { public string $errCode = ''; }
function fail(string $message, int $status = 422, string $code = 'error', mixed $_ = null): never { $e = new TeghTestFail($message); $e->errCode = $code; throw $e; }
require __DIR__ . '/load.php';
tegh_test_load('accounting.php', ['add_journal_entry', 'journal_entry_content_hash', 'journal_line_document_reference', 'fiscal_period_start']);
tegh_test_load('books.php', ['assert_period_open', 'period_lock_for_date']);
tegh_test_load('bootstrap.php', ['new_id']);
function db(): PDO { static $pdo = null; if ($pdo === null) { $pdo = new PDO('sqlite::memory:'); $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION); $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC); } return $pdo; }
function schema_table_exists(string $t): bool { return $t === 'period_locks'; }
function company_materiality_threshold_cents(string $companyId): int { return PHP_INT_MAX; }
db()->exec("CREATE TABLE accounts (id TEXT PRIMARY KEY, company_id TEXT, code TEXT, is_control INT DEFAULT 0, active INT DEFAULT 1);
CREATE TABLE journal_entries (id TEXT PRIMARY KEY, company_id TEXT, entry_date TEXT, source_type TEXT, source_id TEXT, memo TEXT, status TEXT, reversal_of_id TEXT, content_hash TEXT, created_by TEXT);
CREATE TABLE journal_lines (id TEXT PRIMARY KEY, journal_entry_id TEXT, account_id TEXT, debit_cents INT, credit_cents INT, memo TEXT, fx_rounding_cents INT);
CREATE TABLE period_locks (id TEXT, company_id TEXT, period_start TEXT, period_end TEXT, locked INT, reason TEXT);
CREATE TABLE accounting_controls (company_id TEXT, closed_through_date TEXT);
CREATE TABLE invoices (id TEXT, company_id TEXT, number TEXT, customer_id TEXT); CREATE TABLE customers (id TEXT, company_id TEXT, name TEXT);");
$a = db()->prepare('INSERT INTO accounts (id,company_id,code,active) VALUES (?,?,?,?)');
foreach ([['a_cash','co_A','1000',1],['a_ar','co_A','1200',1],['a_rev','co_A','4000',1],['a_old','co_A','4999',0],['a_obc','co_A','9999',1],['b_cash','co_B','1000',1]] as $r) $a->execute($r);
$user = ['id' => 'user_test'];
$L = fn(string $acc, int $dr, int $cr, string $memo = '') => ['accountId' => $acc, 'debitCents' => $dr, 'creditCents' => $cr, 'memo' => $memo];
function rejects(string $label, string $code, callable $fn): void {
    $before = (int)db()->query('SELECT COUNT(*) FROM journal_entries')->fetchColumn();
    try { $fn(); eq("$label rejected", 'posted', $code); } catch (TeghTestFail $e) { eq("$label code", $e->errCode, $code); }
    eq("$label leaves nothing posted", (int)db()->query('SELECT COUNT(*) FROM journal_entries')->fetchColumn(), $before);
}
function entryTotals(string $id): array { $q = db()->prepare('SELECT SUM(debit_cents) d, SUM(credit_cents) c, COUNT(*) n FROM journal_lines WHERE journal_entry_id=?'); $q->execute([$id]); $r = $q->fetch(); return [(int)$r['d'], (int)$r['c'], (int)$r['n']]; }

// 1. A balanced entry posts with its lines, status and content hash.
$id = add_journal_entry($user, 'co_A', '2026-06-15', 'journal', 'src1', 'Test sale', [$L('a_ar', 11300, 0), $L('a_rev', 0, 10000), $L('a_cash', 0, 1300)]);
eq('balanced entry totals', entryTotals($id), [11300, 11300, 3]);
$row = db()->query("SELECT * FROM journal_entries WHERE id='$id'")->fetch();
eq('status posted', $row['status'], 'posted');
eq('company kept', $row['company_id'], 'co_A');
eq('content hash', $row['content_hash'], journal_entry_content_hash('2026-06-15', 'Test sale', [$L('a_ar', 11300, 0), $L('a_rev', 0, 10000), $L('a_cash', 0, 1300)]));
eq('hash ignores line order', journal_entry_content_hash('2026-06-15', 'm', [$L('a_ar', 5, 0), $L('a_rev', 0, 5)]), journal_entry_content_hash('2026-06-15', 'm', [$L('a_rev', 0, 5), $L('a_ar', 5, 0)]));
eq('hash sees amount change', journal_entry_content_hash('2026-06-15', 'm', [$L('a_ar', 5, 0), $L('a_rev', 0, 5)]) === journal_entry_content_hash('2026-06-15', 'm', [$L('a_ar', 6, 0), $L('a_rev', 0, 6)]), false);

// 2. Shape and balance rules.
rejects('one line', 'error', fn() => add_journal_entry($user, 'co_A', '2026-06-15', 'journal', 's', 'm', [$L('a_ar', 100, 0)]));
rejects('501 lines', 'error', fn() => add_journal_entry($user, 'co_A', '2026-06-15', 'journal', 's', 'm', array_merge([$L('a_ar', 500, 0)], array_fill(0, 500, $L('a_rev', 0, 1)))));
eq('500 lines accepted', entryTotals(add_journal_entry($user, 'co_A', '2026-06-15', 'journal', 's', 'm', array_merge([$L('a_ar', 499, 0)], array_fill(0, 499, $L('a_rev', 0, 1))))), [499, 499, 500]);
rejects('off by one cent', 'error', fn() => add_journal_entry($user, 'co_A', '2026-06-15', 'journal', 's', 'm', [$L('a_ar', 10001, 0), $L('a_rev', 0, 10000)]));
rejects('debit and credit on one line', 'error', fn() => add_journal_entry($user, 'co_A', '2026-06-15', 'journal', 's', 'm', [$L('a_ar', 100, 100), $L('a_rev', 0, 0)]));
rejects('zero line', 'error', fn() => add_journal_entry($user, 'co_A', '2026-06-15', 'journal', 's', 'm', [$L('a_ar', 100, 0), $L('a_rev', 0, 100), $L('a_cash', 0, 0)]));
rejects('negative line', 'error', fn() => add_journal_entry($user, 'co_A', '2026-06-15', 'journal', 's', 'm', [$L('a_ar', -100, 0), $L('a_rev', 0, -100)]));
rejects('missing account', 'error', fn() => add_journal_entry($user, 'co_A', '2026-06-15', 'journal', 's', 'm', [$L('', 100, 0), $L('a_rev', 0, 100)]));

// 3. Company isolation and account state.
rejects('other company account', 'error', fn() => add_journal_entry($user, 'co_A', '2026-06-15', 'journal', 's', 'm', [$L('b_cash', 100, 0), $L('a_rev', 0, 100)]));
rejects('own accounts under other company', 'error', fn() => add_journal_entry($user, 'co_B', '2026-06-15', 'journal', 's', 'm', [$L('a_cash', 100, 0), $L('a_rev', 0, 100)]));
rejects('inactive account', 'error', fn() => add_journal_entry($user, 'co_A', '2026-06-15', 'journal', 's', 'm', [$L('a_old', 100, 0), $L('a_rev', 0, 100)]));
rejects('9999 in an ordinary entry', 'system_account_protected', fn() => add_journal_entry($user, 'co_A', '2026-06-15', 'journal', 's', 'm', [$L('a_obc', 100, 0), $L('a_rev', 0, 100)]));
eq('9999 allowed for opening balances', entryTotals(add_journal_entry($user, 'co_A', '2026-06-15', 'opening_balance', 's', 'm', [$L('a_cash', 100, 0), $L('a_obc', 0, 100)])), [100, 100, 2]);

// 4. Locked periods: both ends inclusive, an unlocked row does not block, the other company is unaffected.
db()->exec("INSERT INTO period_locks VALUES ('pl1','co_A','2026-01-01','2026-03-31',1,'Q1 closed'),('pl2','co_A','2026-04-01','2026-04-30',0,'reopened')");
foreach (['2026-01-01', '2026-02-14', '2026-03-31'] as $d) rejects("locked $d", 'period_locked', fn() => add_journal_entry($user, 'co_A', $d, 'journal', 's', 'm', [$L('a_ar', 100, 0), $L('a_rev', 0, 100)]));
foreach (['2025-12-31', '2026-04-01', '2026-04-30'] as $d) eq("open $d", entryTotals(add_journal_entry($user, 'co_A', $d, 'journal', 's', 'm', [$L('a_ar', 100, 0), $L('a_rev', 0, 100)]))[0], 100);
eq('lock is per company', entryTotals(add_journal_entry($user, 'co_B', '2026-02-14', 'journal', 's', 'm', [$L('b_cash', 100, 0), $L('b_cash', 0, 100)]))[0], 100);
rejects('reversal into locked period', 'period_locked', fn() => add_journal_entry($user, 'co_A', '2026-02-01', 'journal_reversal', 's', 'm', [$L('a_rev', 100, 0), $L('a_ar', 0, 100)], 'je_x'));
db()->exec("INSERT INTO accounting_controls VALUES ('co_B','2025-12-31')");
rejects('legacy close-through date', 'period_locked', fn() => add_journal_entry($user, 'co_B', '2025-12-31', 'journal', 's', 'm', [$L('b_cash', 100, 0), $L('b_cash', 0, 100)]));
eq('day after close-through', entryTotals(add_journal_entry($user, 'co_B', '2026-01-01', 'journal', 's', 'm', [$L('b_cash', 100, 0), $L('b_cash', 0, 100)]))[0], 100);

// 5. Invoice lines name the document and the customer.
db()->exec("INSERT INTO invoices VALUES ('inv1','co_A','INV-0042','cus1'); INSERT INTO customers VALUES ('cus1','co_A','Synthetic Retail Ltd')");
$id = add_journal_entry($user, 'co_A', '2026-06-15', 'invoice', 'inv1', 'Customer Synthetic Retail Ltd · Invoice INV-0042', [$L('a_ar', 100, 0), $L('a_rev', 0, 100, 'Consulting')]);
eq('line memo names invoice', db()->query("SELECT memo FROM journal_lines WHERE journal_entry_id='$id' AND credit_cents>0")->fetchColumn(), 'Consulting · Invoice INV-0042 · Synthetic Retail Ltd');
eq('blank line memo gets reference', db()->query("SELECT memo FROM journal_lines WHERE journal_entry_id='$id' AND debit_cents>0")->fetchColumn(), 'Invoice INV-0042 · Synthetic Retail Ltd');

// 6. Large amounts stay exact (whole cents as integers).
$big = 900_000_000_000_000;
eq('large amount exact', entryTotals(add_journal_entry($user, 'co_A', '2026-06-15', 'journal', 's', 'm', [$L('a_ar', $big, 0), $L('a_rev', 0, $big - 1), $L('a_cash', 0, 1)])), [$big, $big, 3]);

// 7. Random entries: every balanced one posts and keeps its totals; the same with one cent moved is refused.
mt_srand(20261228);
$posted = 0;
for ($i = 0; $i < 2000; $i++) {
    $n = mt_rand(1, 8); $lines = []; $total = 0;
    for ($k = 0; $k < $n; $k++) { $v = mt_rand(1, 50_000_000); $total += $v; $lines[] = $L(['a_ar', 'a_cash'][mt_rand(0, 1)], $v, 0); }
    $left = $total; $m = mt_rand(1, 6);
    for ($k = 0; $k < $m; $k++) { $v = $k === $m - 1 ? $left : mt_rand(1, max(1, intdiv($left, 2))); if ($v <= 0) break; $left -= $v; $lines[] = $L('a_rev', 0, $v); }
    if ($left !== 0) continue;
    shuffle($lines);
    $id = add_journal_entry($user, 'co_A', '2026-0' . mt_rand(5, 9) . '-1' . mt_rand(0, 9), 'journal', "r$i", "random $i", $lines);
    [$d, $c] = entryTotals($id); if ($d !== $total || $c !== $total) eq("random $i totals", [$d, $c], [$total, $total]);
    $posted++;
    $bad = $lines; $bad[0][$bad[0]['debitCents'] > 0 ? 'debitCents' : 'creditCents'] += 1;
    try { add_journal_entry($user, 'co_A', '2026-06-15', 'journal', "rb$i", 'bad', $bad); eq("random $i unbalanced refused", 'posted', 'refused'); } catch (TeghTestFail) {}
}
eq('random entries posted', $posted > 1500, true);
$q = db()->query("SELECT SUM(jl.debit_cents)-SUM(jl.credit_cents) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id='co_A'");
eq('company ledger balances', (int)$q->fetchColumn(), 0);

// 8. Fiscal year start.
foreach ([['2026-12-28', '12-31', '2026-01-01'], ['2026-12-31', '12-31', '2026-01-01'], ['2027-01-01', '12-31', '2027-01-01'], ['2026-03-31', '03-31', '2025-04-01'], ['2026-04-01', '03-31', '2026-04-01'], ['2026-07-01', '06-30', '2026-07-01']] as [$t, $f, $w]) eq("fiscal start $t $f", fiscal_period_start($t, $f), $w);
tegh_test_done();
