<?php
declare(strict_types=1);

/*
 * R211: every General Ledger line records its transaction currency, the rate to the home currency and the
 * transaction-currency debit or credit, beside the home-currency amounts it always had.
 *
 * - New postings: add_journal_entry() fills the fields from the source document (invoice, bill, payment, bank line,
 *   expense, debit/credit note). Manual journals, payroll, depreciation and opening balances are in the home currency.
 * - Lines that exist only in the home currency (realized exchange differences, account 6850, and FX rounding) are
 *   recorded as home-currency lines, whatever the document currency.
 * - Payments carry two rates: the bank line is at the payment rate and the receivable or payable line at the
 *   document's own rate, so both show the same transaction amount.
 * - The transaction amount of a line is its home amount divided by its rate, rounded to the cent. Any cent left over
 *   is put on the largest line of that side, so the transaction-currency debits and credits of an entry also balance.
 *   The receivable or payable line of an invoice, bill or note takes the document's exact foreign total.
 * - Reversals copy the original lines' transaction fields with debit and credit swapped.
 * - Existing lines are back-filled the same way (tegh_r211_backfill), a batch at a time; a NULL currency means
 *   "not back-filled yet" and readers treat it as the home currency.
 * Home-currency amounts are never changed by any of this.
 */

function tegh_r211_schema_ready(): bool
{
    static $ready = null;
    if ($ready !== null) return $ready;
    try {
        $have = db()->query("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='journal_lines' AND column_name IN ('txn_currency','txn_rate_micros','txn_debit_cents','txn_credit_cents')")->fetchColumn();
        if ((int)$have === 4) return $ready = true;
        if (db()->inTransaction()) return $ready = false;
        foreach (['txn_currency' => 'CHAR(3) NULL', 'txn_rate_micros' => 'BIGINT NULL', 'txn_debit_cents' => 'BIGINT NULL', 'txn_credit_cents' => 'BIGINT NULL'] as $col => $def) {
            schema_add_column('journal_lines', $col, $def); // R228 V-58
        }
        return $ready = true;
    } catch (Throwable $e) {
        error_log('R211 schema: ' . $e->getMessage());
        return $ready = false;
    }
}

function tegh_r211_home_currency(string $companyId): string
{
    static $cache = [];
    if (!isset($cache[$companyId])) {
        $st = db()->prepare('SELECT currency FROM companies WHERE id=?');
        $st->execute([$companyId]);
        $cache[$companyId] = strtoupper((string)($st->fetchColumn() ?: 'CAD'));
    }
    return $cache[$companyId];
}

/** Optional hint set by a caller just before add_journal_entry() for a source the resolver cannot look up. */
function tegh_r211_hint(?array $hint): void { $GLOBALS['tegh_r211_hint'] = $hint; }

/**
 * Currency facts of a posting source: ['currency','rate','docRate','docForeignTotal','controlCodes'].
 * Returns null for home-currency sources (manual journals, payroll, opening balances...).
 */
function tegh_r211_source(string $companyId, string $sourceType, string $sourceId): ?array
{
    $hint = $GLOBALS['tegh_r211_hint'] ?? null;
    if (is_array($hint) && !empty($hint['currency'])) {
        $GLOBALS['tegh_r211_hint'] = null;
        return ['currency' => strtoupper((string)$hint['currency']), 'rate' => (int)($hint['rate'] ?? 1_000_000), 'docRate' => null, 'docForeignTotal' => isset($hint['foreignTotal']) ? (int)$hint['foreignTotal'] : null, 'controlCodes' => (array)($hint['controlCodes'] ?? [])];
    }
    $one = static function (string $sql, array $args): ?array {
        try { $st = db()->prepare($sql); $st->execute($args); $r = $st->fetch(PDO::FETCH_ASSOC); return $r ?: null; } catch (Throwable) { return null; }
    };
    $base = preg_replace('/_(reversal|void|voided)$/', '', $sourceType);
    if ($base === 'invoice_correction') {
        // A correction posts under its revision id; its reversing entry points at the entry it replaced, whose source
        // leads back to the invoice. The invoice's current rate is used; the exact foreign total is not assumed.
        $prev = $one("SELECT r.source_type, r.source_id FROM journal_entries c JOIN journal_entries r ON r.id=c.reversal_of_id WHERE c.company_id=? AND c.source_type='invoice_correction_reversal' AND c.source_id=? LIMIT 1", [$companyId, $sourceId]);
        for ($hop = 0; $prev && $prev['source_type'] === 'invoice_correction' && $hop < 20; $hop++) {
            $prev = $one("SELECT r.source_type, r.source_id FROM journal_entries c JOIN journal_entries r ON r.id=c.reversal_of_id WHERE c.company_id=? AND c.source_type='invoice_correction_reversal' AND c.source_id=? LIMIT 1", [$companyId, (string)$prev['source_id']]);
        }
        if (!$prev || $prev['source_type'] !== 'invoice') return null;
        $r = $one('SELECT currency, exchange_rate_micros rate FROM invoices WHERE id=? AND company_id=?', [(string)$prev['source_id'], $companyId]);
        return $r ? ['currency' => (string)$r['currency'], 'rate' => (int)$r['rate'], 'docRate' => null, 'docForeignTotal' => null, 'controlCodes' => ['1200']] : null;
    }
    switch ($base) {
        case 'invoice':
        case 'opening_customer_invoices':
            $r = $one('SELECT currency, exchange_rate_micros rate, foreign_total_cents ft FROM invoices WHERE id=? AND company_id=?', [$sourceId, $companyId]);
            return $r ? ['currency' => (string)$r['currency'], 'rate' => (int)$r['rate'], 'docRate' => null, 'docForeignTotal' => (int)$r['ft'], 'controlCodes' => ['1200']] : ['pending' => true];
        case 'bill':
        case 'opening_vendor_bills':
            $r = $one('SELECT currency, exchange_rate_micros rate, foreign_total_cents ft FROM bills WHERE id=? AND company_id=?', [$sourceId, $companyId]);
            return $r ? ['currency' => (string)$r['currency'], 'rate' => (int)$r['rate'], 'docRate' => null, 'docForeignTotal' => (int)$r['ft'], 'controlCodes' => ['2050']] : ['pending' => true];
        case 'expense':
            $r = $one('SELECT currency, exchange_rate_micros rate FROM expenses WHERE id=? AND company_id=?', [$sourceId, $companyId]);
            return $r ? ['currency' => (string)$r['currency'], 'rate' => (int)$r['rate'], 'docRate' => null, 'docForeignTotal' => null, 'controlCodes' => []] : ['pending' => true];
        case 'accounting_note':
            $r = $one('SELECT currency, exchange_rate_micros rate, foreign_total_cents ft FROM accounting_notes WHERE id=? AND company_id=?', [$sourceId, $companyId]);
            return $r ? ['currency' => (string)$r['currency'], 'rate' => (int)$r['rate'], 'docRate' => null, 'docForeignTotal' => (int)$r['ft'], 'controlCodes' => ['1200', '2050']] : ['pending' => true];
        case 'bank_transaction':
        case 'bank_payment_match':
        case 'bank_transaction_correction':
            $r = $one('SELECT currency, exchange_rate_micros rate FROM bank_transactions WHERE id=? AND company_id=?', [$sourceId, $companyId]);
            return $r ? ['currency' => (string)$r['currency'], 'rate' => (int)$r['rate'], 'docRate' => null, 'docForeignTotal' => null, 'controlCodes' => []] : ['pending' => true];
    }
    if (preg_match('/^(customer|vendor)_(payment|payment_application|advance_application|payment_initial_unapply)$/', $base, $m)) {
        $r = $one('SELECT p.currency, p.exchange_rate_micros rate, p.document_id, p.payment_type FROM party_payments p WHERE p.id=? AND p.company_id=?', [$sourceId, $companyId]);
        if (!$r) {
            $r = $one('SELECT p.currency, p.exchange_rate_micros rate, a.document_id, p.payment_type FROM party_payment_applications a JOIN party_payments p ON p.id=a.payment_id WHERE a.id=? AND a.company_id=?', [$sourceId, $companyId]);
        }
        if (!$r) return ['pending' => true];
        $docRate = null;
        if (!empty($r['document_id'])) {
            $table = $m[1] === 'customer' ? 'invoices' : 'bills';
            $d = $one("SELECT exchange_rate_micros rate FROM $table WHERE id=? AND company_id=?", [(string)$r['document_id'], $companyId]);
            if ($d) $docRate = (int)$d['rate'];
        }
        return ['currency' => (string)$r['currency'], 'rate' => (int)$r['rate'], 'docRate' => $docRate, 'docForeignTotal' => null, 'controlCodes' => [$m[1] === 'customer' ? '1200' : '2050']];
    }
    return null;
}

/** Account codes by id for a company (cached per request). */
function tegh_r211_account_codes(string $companyId): array
{
    static $cache = [];
    if (!isset($cache[$companyId])) {
        $st = db()->prepare('SELECT id, code FROM accounts WHERE company_id=?');
        $st->execute([$companyId]);
        $cache[$companyId] = array_column($st->fetchAll(PDO::FETCH_ASSOC), 'code', 'id');
    }
    return $cache[$companyId];
}

/**
 * Transaction-currency fields for each line: list of [currency, rateMicros, txnDebit, txnCredit].
 * $lines use the add_journal_entry() shape (accountId, debitCents, creditCents, fxRoundingCents, and optionally
 * txnCurrency / txnRateMicros / txnDebitCents / txnCreditCents given by the caller).
 */
function tegh_r211_line_fields(string $companyId, string $sourceType, string $sourceId, array $lines, ?string $reversalOfId = null, int $depth = 0, bool $posting = true): ?array
{
    $home = tegh_r211_home_currency($companyId);
    $lines = array_values($lines);
    // Reversal: mirror the original entry's lines, matched by account and swapped home amounts (line ids are random,
    // so storage order is not the order the reversal was built in).
    if ($reversalOfId !== null) {
        $orig = tegh_r211_entry_lines($companyId, $reversalOfId, $depth);
        if ($orig !== null && count($orig) === count($lines)) {
            $out = []; $used = [];
            foreach ($lines as $line) {
                $hd = (int)($line['debitCents'] ?? 0); $hc = (int)($line['creditCents'] ?? 0); $match = null;
                foreach ($orig as $j => $o) if (!isset($used[$j]) && $o['account'] === (string)($line['accountId'] ?? '') && $o['debit'] === $hc && $o['credit'] === $hd) { $match = $j; break; }
                if ($match === null) { $out = null; break; }
                $used[$match] = true; $o = $orig[$match];
                $out[] = [$o['cur'], $o['rate'], $o['tc'], $o['td']];
            }
            if ($out !== null) return $out;
        }
    }
    $src = tegh_r211_source($companyId, $sourceType, $sourceId);
    if (!empty($src['pending'])) {
        if ($posting) return null; // the document row is saved after its entry: filled after the request
        $src = null;               // back-fill of an entry whose document no longer exists: home currency
    }
    $foreign = $src !== null && $src['currency'] !== '' && strtoupper($src['currency']) !== $home && (int)$src['rate'] > 0;
    $codes = $foreign ? tegh_r211_account_codes($companyId) : [];
    $out = [];
    foreach ($lines as $line) {
        $hd = (int)($line['debitCents'] ?? 0); $hc = (int)($line['creditCents'] ?? 0);
        if (!empty($line['txnCurrency'])) {
            $out[] = [strtoupper((string)$line['txnCurrency']), (int)($line['txnRateMicros'] ?? 1_000_000), (int)($line['txnDebitCents'] ?? 0), (int)($line['txnCreditCents'] ?? 0)];
            continue;
        }
        $code = (string)($codes[(string)($line['accountId'] ?? '')] ?? '');
        $homeOnly = !$foreign || $code === '6850' || (int)($line['fxRoundingCents'] ?? 0) !== 0;
        if ($homeOnly) { $out[] = [$home, 1_000_000, $hd, $hc]; continue; }
        $rate = (int)$src['rate'];
        if ($src['docRate'] && in_array($code, $src['controlCodes'], true)) $rate = (int)$src['docRate'];
        $conv = static fn(int $v): int => $v === 0 ? 0 : (int)round($v * 1_000_000 / $rate);
        $out[] = [strtoupper($src['currency']), $rate, $conv($hd), $conv($hc), $code];
    }
    if ($foreign) {
        $cur = strtoupper($src['currency']);
        // The document's own control line takes its exact foreign total.
        if ($src['docForeignTotal'] !== null && $src['docForeignTotal'] > 0) {
            foreach ($out as $i => $f) {
                if (($f[4] ?? '') !== '' && in_array($f[4], $src['controlCodes'], true) && $f[0] === $cur) {
                    // Only a rounding difference is corrected: an entry made before a later correction keeps its own amount.
                    $amt = $f[2] > 0 ? $f[2] : $f[3];
                    if (abs($amt - (int)$src['docForeignTotal']) <= max(2, count($out))) { if ($f[2] > 0) $out[$i][2] = (int)$src['docForeignTotal']; else $out[$i][3] = (int)$src['docForeignTotal']; }
                    break;
                }
            }
        }
        // Balance the transaction-currency side: a cent of rounding goes to the largest line of the other kind.
        $dr = 0; $cr = 0;
        foreach ($out as $f) if ($f[0] === $cur) { $dr += $f[2]; $cr += $f[3]; }
        $diff = $dr - $cr;
        if ($diff !== 0 && abs($diff) <= max(2, count($out))) {
            $best = null;
            foreach ($out as $i => $f) {
                if ($f[0] !== $cur || in_array($f[4] ?? '', $src['controlCodes'], true)) continue;
                $side = $diff > 0 ? 3 : 2; // too many debits: add to the largest credit, or reduce the largest debit
                if ($f[$side] > 0 && ($best === null || $f[$side] > $out[$best][$side])) $best = $i;
            }
            if ($best !== null) { if ($diff > 0) $out[$best][3] += $diff; else $out[$best][2] += -$diff; }
        }
    }
    return array_map(static fn(array $f): array => array_slice($f, 0, 4), $out);
}

/** Lines of an entry with their transaction fields (back-filled first when needed). */
function tegh_r211_entry_lines(string $companyId, string $entryId, int $depth = 0): ?array
{
    if (!tegh_r211_schema_ready()) return null;
    $st = db()->prepare('SELECT jl.account_id, jl.debit_cents, jl.credit_cents, jl.txn_currency, jl.txn_rate_micros, jl.txn_debit_cents, jl.txn_credit_cents FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.id=? AND je.company_id=?');
    $st->execute([$entryId, $companyId]);
    $rows = $st->fetchAll(PDO::FETCH_NUM);
    if (!$rows) return null;
    foreach ($rows as $r) if ($r[3] === null) {
        if ($depth > 3 || !tegh_r211_backfill_entry($companyId, $entryId, $depth + 1)) return null;
        return tegh_r211_entry_lines($companyId, $entryId, $depth + 1);
    }
    return array_map(static fn(array $r): array => ['account' => (string)$r[0], 'debit' => (int)$r[1], 'credit' => (int)$r[2], 'cur' => (string)$r[3], 'rate' => (int)$r[4], 'td' => (int)$r[5], 'tc' => (int)$r[6]], $rows);
}

/** Fill the transaction fields of one existing entry. Home-currency amounts are not touched. */
function tegh_r211_backfill_entry(string $companyId, string $entryId, int $depth = 0): bool
{
    $e = db()->prepare('SELECT source_type, source_id, reversal_of_id FROM journal_entries WHERE id=? AND company_id=?');
    $e->execute([$entryId, $companyId]);
    $entry = $e->fetch(PDO::FETCH_ASSOC);
    if (!$entry) return false;
    $l = db()->prepare('SELECT id, account_id, debit_cents, credit_cents, fx_rounding_cents FROM journal_lines WHERE journal_entry_id=? ORDER BY id');
    $l->execute([$entryId]);
    $rows = $l->fetchAll(PDO::FETCH_ASSOC);
    if (!$rows) return false;
    $lines = array_map(static fn(array $r): array => ['accountId' => (string)$r['account_id'], 'debitCents' => (int)$r['debit_cents'], 'creditCents' => (int)$r['credit_cents'], 'fxRoundingCents' => (int)$r['fx_rounding_cents']], $rows);
    $rev = $entry['reversal_of_id'] !== null && (string)$entry['reversal_of_id'] !== '' && (string)$entry['reversal_of_id'] !== $entryId ? (string)$entry['reversal_of_id'] : null;
    $fields = tegh_r211_line_fields($companyId, (string)$entry['source_type'], (string)$entry['source_id'], $lines, $rev, $depth, $depth === 0 && !empty($GLOBALS['tegh_r211_posting_fill']));
    if ($fields === null) return false;
    $u = db()->prepare('UPDATE journal_lines SET txn_currency=?, txn_rate_micros=?, txn_debit_cents=?, txn_credit_cents=? WHERE id=? AND txn_currency IS NULL');
    foreach ($rows as $i => $r) $u->execute([$fields[$i][0], $fields[$i][1], $fields[$i][2], $fields[$i][3], (string)$r['id']]);
    return true;
}

/** Entries posted before their document row existed are filled once the request's transaction has committed. */
function tegh_r211_queue(string $companyId, string $entryId): void
{
    static $registered = false;
    $GLOBALS['tegh_r211_queue'][] = [$companyId, $entryId];
    if ($registered) return;
    $registered = true;
    register_shutdown_function(static function (): void {
        foreach ($GLOBALS['tegh_r211_queue'] ?? [] as [$c, $e]) {
            try { if (!db()->inTransaction()) { $GLOBALS['tegh_r211_posting_fill'] = true; tegh_r211_backfill_entry($c, $e); $GLOBALS['tegh_r211_posting_fill'] = false; } } catch (Throwable $x) { error_log('R211 fill: ' . $x->getMessage()); }
        }
    });
}

/** Back-fill up to $limit entries of a company that still have lines without transaction fields. Returns how many remain. */
function tegh_r211_backfill(string $companyId, int $limit = 500): int
{
    if (!tegh_r211_schema_ready()) return -1;
    $st = db()->prepare('SELECT DISTINCT je.id FROM journal_entries je JOIN journal_lines jl ON jl.journal_entry_id=je.id WHERE je.company_id=? AND jl.txn_currency IS NULL ORDER BY je.created_at, je.id LIMIT ' . max(1, min(5000, $limit)));
    $st->execute([$companyId]);
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $id) tegh_r211_backfill_entry($companyId, (string)$id);
    $left = db()->prepare('SELECT COUNT(DISTINCT jl.journal_entry_id) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id=? AND jl.txn_currency IS NULL');
    $left->execute([$companyId]);
    return (int)$left->fetchColumn();
}

/** GET ledger-currency/status, POST ledger-currency/backfill (accountants and above). */
function handle_ledger_currency_r211(string $sub): never
{
    $user = require_user();
    $company = require_company($user);
    require_company_permission($company, 'reports.view');
    if (!tegh_r211_schema_ready()) fail('The ledger currency fields are not ready yet.', 503, 'r211_not_ready');
    $companyId = (string)$company['id'];
    if ($sub === 'backfill') {
        require_method('POST'); require_csrf();
        require_company_permission($company, 'company.settings');
        $left = db_transaction_retry(static fn(): int => tegh_r211_backfill($companyId, 1000));
        json_response(['remainingEntries' => $left]);
    }
    if ($sub === 'status') {
        $st = db()->prepare('SELECT COUNT(DISTINCT jl.journal_entry_id) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id=? AND jl.txn_currency IS NULL');
        $st->execute([$companyId]);
        $c = db()->prepare("SELECT jl.txn_currency currency, SUM(jl.txn_debit_cents) txnDebit, SUM(jl.txn_credit_cents) txnCredit, SUM(jl.debit_cents) homeDebit, SUM(jl.credit_cents) homeCredit FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id=? AND je.status='posted' AND jl.txn_currency IS NOT NULL GROUP BY jl.txn_currency ORDER BY jl.txn_currency");
        $c->execute([$companyId]);
        json_response(['homeCurrency' => tegh_r211_home_currency($companyId), 'entriesToBackfill' => (int)$st->fetchColumn(), 'byCurrency' => array_map(static fn(array $r): array => array_map(static fn($v) => is_numeric($v) ? (int)$v : $v, $r), $c->fetchAll(PDO::FETCH_ASSOC))]);
    }
    fail('Not found.', 404, 'route_not_found');
}

/* ---------- R212: the currency columns every ledger report shows ---------- */

/** Fill any lines still without transaction fields before a report reads them (outside the report's read snapshot). */
function tegh_r211_ensure_filled(string $companyId, int $limit = 3000): void
{
    if (!tegh_r211_schema_ready() || db()->inTransaction()) return;
    // R215: checked once per request, and through an index on txn_currency, so the check reads only unfilled lines
    // instead of every line of the company (it was about 90 ms on a company with 31,000 lines, twice per report).
    static $done = [];
    if (isset($done[$companyId])) return;
    $done[$companyId] = true;
    static $indexed = null;
    if ($indexed === null) {
        try {
            $indexed = (bool)db()->query("SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='journal_lines' AND index_name='journal_lines_txn_currency_idx' LIMIT 1")->fetchColumn();
            if (!$indexed) { db()->exec('ALTER TABLE journal_lines ADD INDEX journal_lines_txn_currency_idx (txn_currency)'); $indexed = true; }
        } catch (Throwable $e) { $indexed = false; error_log('R215 txn index: ' . $e->getMessage()); }
    }
    try {
        $st = db()->prepare('SELECT 1 FROM journal_lines jl' . ($indexed ? ' FORCE INDEX (journal_lines_txn_currency_idx)' : '') . ' JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id=? AND jl.txn_currency IS NULL LIMIT 1');
        $st->execute([$companyId]);
        if ($st->fetchColumn()) db_transaction_retry(static fn(): int => tegh_r211_backfill($companyId, $limit));
    } catch (Throwable $e) { error_log('R212 fill: ' . $e->getMessage()); }
}

/** SELECT fragment: the line's transaction currency, rate and amounts (home values for any line not yet filled). */
function tegh_r212_txn_sql(string $alias, string $home): string
{
    $home = preg_match('/^[A-Z]{3}$/', $home) ? $home : 'CAD';
    if (!tegh_r211_schema_ready()) return "'$home' txn_currency,1000000 txn_rate_micros,$alias.debit_cents txn_debit_cents,$alias.credit_cents txn_credit_cents";
    return "COALESCE($alias.txn_currency,'$home') txn_currency,COALESCE($alias.txn_rate_micros,1000000) txn_rate_micros,COALESCE($alias.txn_debit_cents,$alias.debit_cents) txn_debit_cents,COALESCE($alias.txn_credit_cents,$alias.credit_cents) txn_credit_cents";
}

function tegh_r212_rate_text(int $micros): string
{
    return number_format($micros / 1_000_000, 6, '.', '');
}

/** Row fields for a ledger line read with tegh_r212_txn_sql(). */
function tegh_r212_row_fields(array $r, string $home): array
{
    return ['txnCurrency' => (string)$r['txn_currency'], 'txnDebitCents' => (int)$r['txn_debit_cents'], 'txnCreditCents' => (int)$r['txn_credit_cents'],
        'rate' => tegh_r212_rate_text((int)$r['txn_rate_micros']), 'homeCurrency' => $home];
}

/** Blank currency fields for rows that are not ledger lines (opening balances, drafts). */
function tegh_r212_blank_fields(string $home): array
{
    return ['txnCurrency' => '', 'txnDebitCents' => null, 'txnCreditCents' => null, 'rate' => '', 'homeCurrency' => $home];
}

/** Column specs (tegh_report_columns_5980 shape) placed before the home Debit and Credit columns. */
function tegh_r212_column_spec(): array
{
    return [['txnCurrency', 'Transaction Currency', 'identifier', 12], ['txnDebitCents', 'Transaction Debit', 'money', 16], ['txnCreditCents', 'Transaction Credit', 'money', 16],
        ['rate', 'Rate to Home', 'text', 12], ['homeCurrency', 'Home Currency', 'identifier', 11]];
}

/** Marks the transaction-amount columns so every output formats them in the row's own currency. */
function tegh_r212_mark_model(array $m): array
{
    $m['rowCurrencyKey'] = 'txnCurrency';
    $m['foreignColumns'] = ['txnDebitCents', 'txnCreditCents'];
    return $m;
}

/* ---------- R212: currency fields in the Report Builder catalogue ---------- */

/** Measures in a document's or line's own currency: a summary must be split by currency to add them up. */
const TEGH_R212_TXN_MEASURES = ['txnDebit', 'txnCredit', 'txnNet', 'foreignTotal', 'foreignBalance', 'foreignAmount'];

function tegh_r212_rb_currency_fields(array $sources): array
{
    $home = static fn(string $companyCol): string => "(SELECT co.currency FROM companies co WHERE co.id=$companyCol)";
    $rate = static fn(string $expr): string => "CAST(ROUND(($expr)/1000000,6) AS CHAR)";
    if (isset($sources['gl']) && tegh_r211_schema_ready()) {
        $h = $home('je.company_id');
        $sources['gl']['fields'] += [
            'txnCurrency' => ['Transaction currency', "COALESCE(jl.txn_currency,$h)", 'text', 'dim'],
            'homeCurrency' => ['Home currency', $h, 'text', 'dim'],
            'txnRate' => ['Rate to home', $rate('COALESCE(jl.txn_rate_micros,1000000)'), 'text', 'dim'],
            'txnDebit' => ['Transaction debit (own currency)', 'COALESCE(jl.txn_debit_cents,jl.debit_cents)', 'money', 'measure'],
            'txnCredit' => ['Transaction credit (own currency)', 'COALESCE(jl.txn_credit_cents,jl.credit_cents)', 'money', 'measure'],
            'txnNet' => ['Transaction net (own currency)', 'COALESCE(jl.txn_debit_cents,jl.debit_cents)-COALESCE(jl.txn_credit_cents,jl.credit_cents)', 'money', 'measure'],
        ];
        foreach (['debit' => 'Debit (home currency)', 'credit' => 'Credit (home currency)', 'net' => 'Net (debit − credit, home currency)'] as $k => $label) if (isset($sources['gl']['fields'][$k])) $sources['gl']['fields'][$k][0] = $label;
    }
    foreach (['invoices' => 'i', 'bills' => 'b', 'notes' => 'n', 'expenses' => 'e'] as $src => $a) {
        if (!isset($sources[$src])) continue;
        $f = &$sources[$src]['fields'];
        $f['currency'] ??= ['Currency', "$a.currency", 'text', 'dim'];
        $f['currency'][0] = 'Transaction currency';
        $f['homeCurrency'] = ['Home currency', $home("$a.company_id"), 'text', 'dim'];
        $f['txnRate'] = ['Rate to home', $rate("$a.exchange_rate_micros"), 'text', 'dim'];
        $f['foreignTotal'] = ['Total (own currency)', "COALESCE($a.foreign_total_cents,$a.total_cents)", 'money', 'measure'];
        if ($src === 'invoices' || $src === 'bills') $f['foreignBalance'] = ['Open balance (own currency)', "COALESCE($a.foreign_balance_cents,$a.balance_cents)", 'money', 'measure'];
        foreach (['total' => 'Total (home currency)', 'balance' => 'Open balance (home currency)', 'subtotal' => 'Subtotal (home currency)'] as $k => $label) if (isset($f[$k])) $f[$k][0] = $label;
        unset($f);
    }
    foreach (['payments' => 'p', 'bank' => 'bt'] as $src => $a) {
        if (!isset($sources[$src])) continue;
        $f = &$sources[$src]['fields'];
        $f['currency'] ??= ['Currency', "$a.currency", 'text', 'dim'];
        $f['currency'][0] = 'Transaction currency';
        $f['homeCurrency'] = ['Home currency', $home("$a.company_id"), 'text', 'dim'];
        $f['txnRate'] = ['Rate to home', $rate("$a.exchange_rate_micros"), 'text', 'dim'];
        $f['foreignAmount'] = ['Amount (own currency)', "COALESCE($a.foreign_amount_cents,$a.amount_cents)", 'money', 'measure'];
        if (isset($f['amount'])) $f['amount'][0] = 'Amount (home currency)';
        unset($f);
    }
    return $sources;
}

/** A summary that adds up own-currency amounts must keep the currencies apart (rows or columns by currency). */
function tegh_r212_rb_check_spec(array $spec): void
{
    if (($spec['mode'] ?? '') !== 'summary') return;
    if (!array_intersect($spec['values'] ?? [], TEGH_R212_TXN_MEASURES)) return;
    $split = array_merge($spec['rows'] ?? [], [(string)($spec['columns'] ?? '')]);
    if (!array_intersect($split, ['txnCurrency', 'currency'])) {
        fail('Amounts in their own currency can only be added up per currency. Add "Transaction currency" to the rows or columns, or use the home-currency amount.', 422, 'report_builder_currency_split_required');
    }
}
