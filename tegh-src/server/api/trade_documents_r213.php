<?php
declare(strict_types=1);

/* R213: one document model for sales and purchases.

   A trade document is an invoice, a vendor bill, or a credit or debit note
   against either. Each has a direction (sale or purchase) and an effect on
   the party balance (raises it or lowers it). The stored tables stay as they
   are; this file is the single reader every register, the combined document
   register, the documents API and the Report Builder use. Nothing here
   writes accounting records. */

const TEGH_R213_KINDS = [
    'invoice' => ['direction' => 'sale', 'effect' => 1, 'label' => 'Invoice', 'table' => 'invoices'],
    'customer_debit_document' => ['direction' => 'sale', 'effect' => 1, 'label' => 'Debit Note', 'table' => 'invoices'],
    'customer_credit' => ['direction' => 'sale', 'effect' => -1, 'label' => 'Credit Note', 'table' => 'accounting_notes'],
    'customer_debit' => ['direction' => 'sale', 'effect' => 1, 'label' => 'Debit Note', 'table' => 'accounting_notes'],
    'bill' => ['direction' => 'purchase', 'effect' => 1, 'label' => 'Vendor Invoice', 'table' => 'bills'],
    'vendor_credit' => ['direction' => 'purchase', 'effect' => -1, 'label' => 'Supplier Credit Note', 'table' => 'accounting_notes'],
    'vendor_debit' => ['direction' => 'purchase', 'effect' => -1, 'label' => 'Supplier Debit Note', 'table' => 'accounting_notes'],
];

/** Report parameters with safe defaults, for callers outside the report centre. */
function tegh_r213_params(array $in): array
{
    $date = static function (mixed $v, string $fallback): string {
        $v = trim((string)$v);
        return preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) && checkdate((int)substr($v, 5, 2), (int)substr($v, 8, 2), (int)substr($v, 0, 4)) ? $v : $fallback;
    };
    $start = $date($in['start'] ?? ($in['from'] ?? ''), '1900-01-01');
    $end = $date($in['end'] ?? ($in['to'] ?? ''), '2999-12-31');
    if ($end < $start) fail('The end date is before the start date.', 422, 'document_range_invalid');
    $status = strtolower(trim((string)($in['status'] ?? 'all')));
    if (!preg_match('/^[a-z_]{0,30}$/', $status)) $status = 'all';
    return ['start' => $start, 'end' => $end, 'asOf' => $end, 'status' => $status === '' ? 'all' : $status,
        'partyId' => substr(trim((string)($in['partyId'] ?? '')), 0, 64), 'q' => mb_substr(trim((string)($in['q'] ?? '')), 0, 200)];
}

/** Rows for one or both directions, newest last, each tagged with direction and kind. */
function tegh_r213_rows(array $company, string $direction, array $p): array
{
    $sides = $direction === 'all' ? ['sale', 'purchase'] : [$direction];
    $rows = [];
    foreach ($sides as $side) {
        // A status filter only applies where that side has the status.
        $sideStatus = $p['status'] === '' ? 'all' : $p['status'];
        $known = $side === 'sale' ? ['all', 'draft', 'sent', 'paid', 'void', 'overdue'] : ['all', 'draft', 'submitted_for_approval', 'approved', 'open', 'paid', 'void'];
        if (!in_array($sideStatus, $known, true)) { if ($direction === 'all') continue; fail('That status does not apply to these documents.', 422, 'document_status_invalid'); }
        foreach (tegh_r213_side_rows($company, $side, ['status' => $sideStatus] + $p) as $r) $rows[] = $r;
    }
    usort($rows, static fn(array $a, array $b): int => [(string)$a['date'], (string)$a['direction'], (string)$a['number'], (string)$a['id']] <=> [(string)$b['date'], (string)$b['direction'], (string)$b['number'], (string)$b['id']]);
    return $rows;
}

/** The combined Sales and Purchase Document Register (report centre, PDF, Excel, CSV). */
function tegh_r213_register_model(array $company, array $d, array $p): array
{
    $rows = tegh_r213_rows($company, 'all', $p);
    // Grouped output needs each direction together: sales first, then purchases, each by date.
    usort($rows, static fn(array $a, array $b): int => [$a['direction'] === 'sale' ? 0 : 1, (string)$a['date'], (string)$a['number'], (string)$a['id']] <=> [$b['direction'] === 'sale' ? 0 : 1, (string)$b['date'], (string)$b['number'], (string)$b['id']]);
    foreach ($rows as &$r) if ($r['direction'] === 'purchase' && ($r['documentKind'] ?? '') === 'Invoice') $r['documentKind'] = 'Vendor Invoice';
    unset($r);
    $labels = ['sale' => 'Sales (customers)', 'purchase' => 'Purchases (vendors)'];
    $zero = ['subtotalCents' => 0, 'taxCents' => 0, 'totalCents' => 0, 'balanceCents' => 0];
    $groupTotals = ['sale' => $zero, 'purchase' => $zero];
    foreach ($rows as &$r) {
        $r['directionLabel'] = $labels[$r['direction']];
        foreach ($zero as $k => $unused) $groupTotals[$r['direction']][$k] += (int)$r[$k];
    }
    unset($r);
    $m = tegh_report_model_5980($d, $company, $p, tegh_report_columns_5980([
        ['date', 'Date', 'date', 12], ['number', 'Document', 'identifier', 16], ['documentKind', 'Document Type', 'text', 18],
        ['originalNumber', 'Original Document', 'identifier', 16], ['party', 'Customer / Vendor', 'text', 27], ['dueDate', 'Due Date', 'date', 12],
        ['displayStatus', 'Status', 'text', 16], ['foreignTotalCents', 'Total (Transaction Currency)', 'money', 15],
        ['foreignBalanceCents', 'Outstanding (Transaction Currency)', 'money', 16], ['foreignCurrency', 'Transaction Currency', 'text', 12],
        ['rate', 'Rate to Home', 'text', 12], ['homeCurrency', 'Home Currency', 'identifier', 11],
        ['subtotalCents', 'Subtotal (Home)', 'money', 15], ['taxCents', 'Tax (Home)', 'money', 14], ['totalCents', 'Total (Home)', 'money', 15], ['balanceCents', 'Outstanding (Home)', 'money', 16],
    ]), $rows, []);
    $m['title'] = 'Sales & Purchase Document Register';
    $m['groupBy'] = 'direction';
    $m['groupOrder'] = ['sale', 'purchase'];
    $m['groupLabels'] = $labels;
    $m['groupTotals'] = $groupTotals;
    $m['totalsLabel'] = 'Totals are kept separate for sales and purchases; credit notes are negative.';
    $m['postingScope'] = 'Document dates · Outstanding is current · Draft and void rows are not posted.';
    $m['foreignColumns'] = ['foreignTotalCents', 'foreignBalanceCents'];
    $m['rowCurrencyKey'] = 'foreignCurrency';
    return $m;
}

/** Find one document of any kind; returns [kind, row] or fails with 404. */
function tegh_r213_find(string $companyId, string $id): array
{
    foreach (['invoices', 'bills', 'accounting_notes'] as $table) {
        if ($table === 'accounting_notes' && !schema_table_exists('accounting_notes')) continue;
        $q = db()->prepare("SELECT * FROM `$table` WHERE company_id=? AND id=?");
        $q->execute([$companyId, $id]);
        $row = $q->fetch(PDO::FETCH_ASSOC);
        if (!$row) continue;
        if ($table === 'bills') return ['bill', $row];
        if ($table === 'accounting_notes') return [(string)$row['note_kind'], $row];
        $kind = 'invoice';
        if (schema_table_exists('accounting_notes')) {
            $n = db()->prepare("SELECT id FROM accounting_notes WHERE company_id=? AND debit_document_id=? LIMIT 1");
            $n->execute([$companyId, $id]);
            if ($n->fetchColumn()) $kind = 'customer_debit_document';
        }
        return [$kind, $row];
    }
    fail('Document not found.', 404, 'document_not_found');
}

/** Document lines in one shape, whatever table holds them. */
function tegh_r213_lines(string $companyId, string $kind, array $doc): array
{
    $out = [];
    if (in_array($kind, ['invoice', 'customer_debit_document'], true)) {
        $q = db()->prepare('SELECT l.*, a.code account_code, a.name account_name FROM invoice_lines l LEFT JOIN accounts a ON a.id=l.income_account_id AND a.company_id=? WHERE l.invoice_id=? ORDER BY l.sort_order, l.id');
        $q->execute([$companyId, $doc['id']]);
        foreach ($q->fetchAll(PDO::FETCH_ASSOC) as $l) $out[] = ['description' => (string)$l['description'], 'quantityMilli' => (int)$l['quantity_milli'],
            'foreignUnitPriceCents' => (int)$l['foreign_unit_price_cents'], 'foreignAmountCents' => (int)$l['foreign_amount_cents'], 'foreignTaxCents' => (int)$l['foreign_tax_cents'],
            'amountCents' => (int)$l['amount_cents'], 'taxCents' => (int)$l['tax_cents'], 'account' => $l['account_code'] ? $l['account_code'] . ' ' . $l['account_name'] : null, 'productServiceId' => $l['product_service_id']];
        return $out;
    }
    if ($kind === 'bill') {
        if (schema_table_exists('bill_lines')) {
            $q = db()->prepare('SELECT l.*, a.code account_code, a.name account_name FROM bill_lines l LEFT JOIN accounts a ON a.id=l.account_id AND a.company_id=l.company_id WHERE l.company_id=? AND l.bill_id=? ORDER BY l.sort_order, l.id');
            $q->execute([$companyId, $doc['id']]);
            foreach ($q->fetchAll(PDO::FETCH_ASSOC) as $l) $out[] = ['description' => (string)$l['description'], 'quantityMilli' => (int)$l['quantity_milli'],
                'foreignUnitPriceCents' => (int)$l['foreign_unit_price_cents'], 'foreignAmountCents' => (int)$l['foreign_net_cents'], 'foreignTaxCents' => (int)$l['foreign_tax_cents'],
                'amountCents' => (int)$l['amount_cents'], 'taxCents' => (int)$l['tax_cents'], 'account' => $l['account_code'] ? $l['account_code'] . ' ' . $l['account_name'] : null, 'productServiceId' => $l['product_service_id']];
        }
        if (!$out) {
            // Bills saved before itemised lines: one line from the header.
            $a = db()->prepare('SELECT code, name FROM accounts WHERE company_id=? AND id=?');
            $a->execute([$companyId, $doc['category_account_id']]);
            $acct = $a->fetch(PDO::FETCH_ASSOC);
            $out[] = ['description' => (string)($doc['memo'] ?: 'Bill ' . $doc['number']), 'quantityMilli' => (int)$doc['quantity_milli'],
                'foreignUnitPriceCents' => null, 'foreignAmountCents' => (int)$doc['foreign_subtotal_cents'], 'foreignTaxCents' => (int)$doc['foreign_tax_cents'],
                'amountCents' => (int)$doc['subtotal_cents'], 'taxCents' => (int)$doc['tax_cents'], 'account' => $acct ? $acct['code'] . ' ' . $acct['name'] : null, 'productServiceId' => $doc['product_service_id']];
        }
        return $out;
    }
    if (schema_table_exists('accounting_note_lines')) {
        $q = db()->prepare('SELECT * FROM accounting_note_lines WHERE company_id=? AND note_id=? ORDER BY sort_order, id');
        $q->execute([$companyId, $doc['id']]);
        foreach ($q->fetchAll(PDO::FETCH_ASSOC) as $l) $out[] = ['description' => (string)$l['description'], 'quantityMilli' => (int)$l['quantity_milli'],
            'foreignUnitPriceCents' => (int)$l['foreign_unit_price_cents'], 'foreignAmountCents' => (int)$l['foreign_amount_cents'], 'foreignTaxCents' => null,
            'amountCents' => null, 'taxCents' => null, 'account' => null, 'productServiceId' => $l['product_service_id']];
    }
    if (!$out) $out[] = ['description' => (string)($doc['memo'] ?: 'Note ' . $doc['number']), 'quantityMilli' => 1000, 'foreignUnitPriceCents' => null,
        'foreignAmountCents' => (int)$doc['foreign_subtotal_cents'], 'foreignTaxCents' => (int)$doc['foreign_tax_cents'], 'amountCents' => (int)$doc['subtotal_cents'], 'taxCents' => (int)$doc['tax_cents'], 'account' => null, 'productServiceId' => null];
    return $out;
}

/** The posted ledger lines of one journal entry, with transaction-currency fields. */
function tegh_r213_journal(string $companyId, ?string $entryId): array
{
    if (!$entryId) return [];
    $txn = function_exists('tegh_r211_schema_ready') && tegh_r211_schema_ready() ? ', jl.txn_currency, jl.txn_rate_micros, jl.txn_debit_cents, jl.txn_credit_cents' : '';
    $q = db()->prepare("SELECT je.entry_date, je.status, je.source_type, a.id account_id, a.code, a.name, jl.debit_cents, jl.credit_cents$txn FROM journal_entries je JOIN journal_lines jl ON jl.journal_entry_id=je.id JOIN accounts a ON a.id=jl.account_id AND a.company_id=je.company_id WHERE je.company_id=? AND je.id=? ORDER BY jl.debit_cents DESC, a.code");
    $q->execute([$companyId, $entryId]);
    $out = [];
    foreach ($q->fetchAll(PDO::FETCH_ASSOC) as $l) $out[] = ['date' => $l['entry_date'], 'entryStatus' => $l['status'], 'sourceType' => $l['source_type'], 'accountId' => $l['account_id'],
        'account' => $l['code'] . ' ' . $l['name'], 'debitCents' => (int)$l['debit_cents'], 'creditCents' => (int)$l['credit_cents'],
        'txnCurrency' => $l['txn_currency'] ?? null, 'txnDebitCents' => isset($l['txn_debit_cents']) ? (int)$l['txn_debit_cents'] : null, 'txnCreditCents' => isset($l['txn_credit_cents']) ? (int)$l['txn_credit_cents'] : null];
    return $out;
}

/** Compare one document with its posting: the control account must move by the document total. */
function tegh_r213_check_one(array $company, string $kind, array $doc, ?array $control, ?array $netByEntry = null): array
{
    $meta = TEGH_R213_KINDS[$kind];
    $isNote = $meta['table'] === 'accounting_notes';
    $status = (string)$doc['status'];
    $posted = $isNote ? $status === 'posted' : ($meta['direction'] === 'sale' ? in_array($status, ['sent', 'paid'], true) : in_array($status, ['open', 'paid'], true));
    $entry = $isNote ? ($doc['journal_entry_id'] ?? null) : ($doc['issued_journal_entry_id'] ?? null);
    $base = ['kind' => $kind, 'id' => (string)$doc['id'], 'number' => (string)$doc['number'], 'status' => $status, 'totalCents' => (int)$doc['total_cents'], 'journalEntryId' => $entry];
    if (!$posted) return $base + ['result' => 'not_posted'];
    if (!empty($doc['is_opening_document'])) return $base + ['result' => 'opening_balance'];
    if ($kind === 'customer_debit') return $base + ['result' => 'carried_by_document', 'documentId' => $doc['debit_document_id']];
    // R215 (AUD-001): on the cash basis an invoice or bill posts nothing when issued; its income or cost posts with each payment.
    if (!$isNote && (string)($company['accounting_basis'] ?? 'accrual') !== 'accrual' && !$entry) return $base + ['result' => 'cash_basis'];
    if (!$entry) return $base + ['result' => 'missing_entry'];
    if (!$control) return $base + ['result' => 'no_control_account'];
    if ($netByEntry !== null) {
        // R215: the period check loads every entry's control-account movement in one query.
        if (!array_key_exists((string)$entry, $netByEntry)) return $base + ['result' => 'missing_entry'];
        $net = (int)$netByEntry[(string)$entry];
    } else {
        $lines = tegh_r213_journal((string)$company['id'], (string)$entry);
        if (!$lines) return $base + ['result' => 'missing_entry'];
        $net = 0;
        foreach ($lines as $l) if ($l['accountId'] === $control['id']) $net += $l['debitCents'] - $l['creditCents'];
    }
    // Sales raise the receivable with a debit; purchases raise the payable with a credit.
    $expected = ($meta['direction'] === 'sale' ? 1 : -1) * $meta['effect'] * (int)$doc['total_cents'];
    return $base + ['result' => $net === $expected ? 'matches' : 'differs', 'controlAccount' => $control['code'] . ' ' . $control['name'], 'expectedCents' => $expected, 'postedCents' => $net];
}

function tegh_r213_document_payload(array $company, string $kind, array $doc): array
{
    $companyId = (string)$company['id'];
    $meta = TEGH_R213_KINDS[$kind];
    $isNote = $meta['table'] === 'accounting_notes';
    $partyTable = $meta['direction'] === 'sale' ? 'customers' : 'vendors';
    $partyId = $isNote ? $doc['party_id'] : ($meta['direction'] === 'sale' ? $doc['customer_id'] : $doc['vendor_id']);
    $pq = db()->prepare("SELECT name FROM `$partyTable` WHERE company_id=? AND id=?");
    $pq->execute([$companyId, $partyId]);
    $entry = $isNote ? ($doc['journal_entry_id'] ?? null) : ($doc['issued_journal_entry_id'] ?? null);
    $control = tegh_report_control_account_5980($company, $meta['direction'] === 'sale');
    $original = null;
    if ($isNote) {
        $src = db()->prepare('SELECT id, number FROM `' . ($doc['source_type'] === 'invoice' ? 'invoices' : 'bills') . '` WHERE company_id=? AND id=?');
        $src->execute([$companyId, $doc['source_id']]);
        $original = $src->fetch(PDO::FETCH_ASSOC) ?: null;
    }
    $rate = (int)$doc['exchange_rate_micros'] ?: 1000000;
    return [
        'id' => (string)$doc['id'], 'kind' => $kind, 'kindLabel' => $meta['label'], 'direction' => $meta['direction'], 'effect' => $meta['effect'] > 0 ? 'raises_balance' : 'lowers_balance',
        'number' => (string)$doc['number'], 'date' => (string)($doc['issue_date'] ?? $doc['bill_date'] ?? $doc['note_date']), 'dueDate' => $doc['due_date'] ?? null,
        'status' => (string)$doc['status'], 'party' => ['id' => (string)$partyId, 'type' => $meta['direction'] === 'sale' ? 'customer' : 'vendor', 'name' => (string)($pq->fetchColumn() ?: '')],
        'originalDocument' => $original, 'currency' => (string)$doc['currency'], 'homeCurrency' => (string)$company['currency'], 'rateMicros' => $rate,
        'rate' => function_exists('tegh_r212_rate_text') ? tegh_r212_rate_text($rate) : (string)($rate / 1000000),
        'foreign' => ['subtotalCents' => (int)$doc['foreign_subtotal_cents'], 'taxCents' => (int)$doc['foreign_tax_cents'], 'totalCents' => (int)$doc['foreign_total_cents']],
        'home' => ['subtotalCents' => (int)$doc['subtotal_cents'], 'taxCents' => (int)$doc['tax_cents'], 'totalCents' => (int)$doc['total_cents']],
        'lines' => tegh_r213_lines($companyId, $kind, $doc),
        'journalEntryId' => $entry, 'journal' => tegh_r213_journal($companyId, $entry ? (string)$entry : null),
        'postingCheck' => tegh_r213_check_one($company, $kind, $doc, $control),
    ];
}

/* GET documents/trade                 list (direction, status, from, to, partyId, q)
   GET documents/trade/check           every posted document compared with its ledger entry
   GET documents/trade/{id}            one document: header, lines, posting and check */
function handle_trade_documents_r213(string $rest): never
{
    require_method('GET');
    $user = require_user();
    $company = require_company($user);
    $companyId = (string)$company['id'];
    $direction = strtolower(trim((string)($_GET['direction'] ?? 'all')));
    if (!in_array($direction, ['all', 'sale', 'purchase'], true)) fail('Direction must be sale, purchase or all.', 422, 'document_direction_invalid');
    $need = $direction === 'all' ? ['invoices.view', 'bills.view'] : [$direction === 'sale' ? 'invoices.view' : 'bills.view'];
    $rest = trim($rest, '/');
    if ($rest !== '' && $rest !== 'check') {
        [$kind, $doc] = tegh_r213_find($companyId, clean_text($rest, 'Document', 64));
        require_company_permission($company, TEGH_R213_KINDS[$kind]['direction'] === 'sale' ? 'invoices.view' : 'bills.view');
        json_response(['document' => tegh_r213_document_payload($company, $kind, $doc)]);
    }
    foreach ($need as $perm) require_company_permission($company, $perm);
    $p = tegh_r213_params($_GET);
    if ($rest === 'check') {
        $sides = $direction === 'all' ? ['sale', 'purchase'] : [$direction];
        $results = [];
        $summary = [];
        foreach ($sides as $side) {
            $control = tegh_report_control_account_5980($company, $side === 'sale');
            // Control-account movement of every posted entry in the company, keyed by entry (entries with no control line get 0).
            $netByEntry = [];
            if ($control) {
                $nq = db()->prepare("SELECT je.id, COALESCE(SUM(CASE WHEN jl.account_id=? THEN jl.debit_cents-jl.credit_cents ELSE 0 END),0) net FROM journal_entries je JOIN journal_lines jl ON jl.journal_entry_id=je.id WHERE je.company_id=? AND je.status='posted' GROUP BY je.id");
                $nq->execute([$control['id'], $companyId]);
                foreach ($nq->fetchAll(PDO::FETCH_NUM) as [$eid, $net]) $netByEntry[(string)$eid] = (int)$net;
            }
            $sources = $side === 'sale' ? [['invoices', 'issue_date']] : [['bills', 'bill_date']];
            if (schema_table_exists('accounting_notes')) $sources[] = ['accounting_notes', 'note_date'];
            foreach ($sources as [$table, $dateCol]) {
                $extra = $table === 'accounting_notes' ? ' AND source_type=' . db()->quote($side === 'sale' ? 'invoice' : 'bill') : '';
                $q = db()->prepare("SELECT * FROM `$table` WHERE company_id=? AND $dateCol BETWEEN ? AND ?$extra ORDER BY $dateCol, number LIMIT 5001");
                $q->execute([$companyId, $p['start'], $p['end']]);
                $docs = $q->fetchAll(PDO::FETCH_ASSOC);
                if (count($docs) > 5000) fail('Too many documents for one check. Narrow the date range.', 413, 'document_check_too_large');
                foreach ($docs as $doc) {
                    $kind = $table === 'bills' ? 'bill' : ($table === 'invoices' ? 'invoice' : (string)$doc['note_kind']);
                    $r = tegh_r213_check_one($company, $kind, $doc, $control, $netByEntry);
                    $summary[$r['result']] = ($summary[$r['result']] ?? 0) + 1;
                    if ($r['result'] !== 'matches' && $r['result'] !== 'not_posted') $results[] = $r;
                }
            }
        }
        json_response(['period' => ['start' => $p['start'], 'end' => $p['end']], 'summary' => $summary, 'exceptions' => array_slice($results, 0, 500), 'exceptionsTruncated' => count($results) > 500]);
    }
    $rows = tegh_r213_rows($company, $direction, $p);
    if (count($rows) > 5000) fail('Too many documents for one list. Narrow the date range.', 413, 'document_list_too_large');
    $out = [];
    foreach ($rows as $r) $out[] = ['id' => $r['id'], 'kind' => $r['kind'], 'kindLabel' => TEGH_R213_KINDS[$r['kind']]['label'] ?? $r['documentKind'], 'direction' => $r['direction'],
        'number' => $r['number'], 'date' => $r['date'], 'dueDate' => $r['dueDate'], 'party' => $r['party'], 'status' => $r['status'], 'displayStatus' => $r['displayStatus'],
        'originalNumber' => $r['originalNumber'] ?? null, 'currency' => $r['foreignCurrency'], 'homeCurrency' => $r['homeCurrency'], 'rate' => $r['rate'],
        'foreignTotalCents' => $r['foreignTotalCents'], 'foreignBalanceCents' => $r['foreignBalanceCents'], 'totalCents' => $r['totalCents'], 'balanceCents' => $r['balanceCents'], 'journalEntryId' => $r['journalId'] ?? null];
    json_response(['direction' => $direction, 'period' => ['start' => $p['start'], 'end' => $p['end']], 'documents' => $out]);
}

/** Report Builder source: every trade document of both directions, one row each. */
function tegh_r213_rb_source(): array
{
    $notes = function_exists('schema_table_exists') && schema_table_exists('accounting_notes');
    $settled = $notes && schema_table_exists('accounting_note_settlements')
        ? "(SELECT COALESCE(SUM(s.amount_cents),0) FROM accounting_note_settlements s WHERE s.company_id=n.company_id AND s.note_id=n.id AND s.status='posted')" : '0';
    $sql = "SELECT i.company_id, i.id, CASE WHEN dn.id IS NULL THEN 'invoice' ELSE 'customer_debit_document' END kind, 'sale' direction, i.customer_id party_id, i.number, i.issue_date doc_date, i.due_date, i.status, i.currency, i.exchange_rate_micros rate_micros, i.foreign_total_cents foreign_total, i.foreign_balance_cents foreign_balance, i.subtotal_cents subtotal, i.tax_cents tax, i.total_cents total, i.balance_cents balance FROM invoices i LEFT JOIN accounting_notes dn ON dn.company_id=i.company_id AND dn.debit_document_id=i.id"
        . " UNION ALL SELECT b.company_id, b.id, 'bill', 'purchase', b.vendor_id, b.number, b.bill_date, b.due_date, b.status, b.currency, b.exchange_rate_micros, b.foreign_total_cents, b.foreign_balance_cents, b.subtotal_cents, b.tax_cents, b.total_cents, b.balance_cents FROM bills b";
    if ($notes) $sql .= " UNION ALL SELECT n.company_id, n.id, n.note_kind, CASE WHEN n.source_type='invoice' THEN 'sale' ELSE 'purchase' END, n.party_id, n.number, n.note_date, NULL, n.status, n.currency, n.exchange_rate_micros, -n.foreign_total_cents, 0, -n.subtotal_cents, -n.tax_cents, -n.total_cents,"
        . " CASE WHEN n.status<>'posted' OR n.debit_document_id IS NOT NULL OR (n.applied_cents>0 AND $settled=0) THEN 0 ELSE -GREATEST(0, n.total_cents-$settled) END FROM accounting_notes n WHERE n.note_kind<>'customer_debit' OR n.debit_document_id IS NULL";
    else $sql = str_replace(' LEFT JOIN accounting_notes dn ON dn.company_id=i.company_id AND dn.debit_document_id=i.id', '', str_replace("CASE WHEN dn.id IS NULL THEN 'invoice' ELSE 'customer_debit_document' END", "'invoice'", $sql));
    $kindLabel = "CASE td.kind WHEN 'invoice' THEN 'Invoice' WHEN 'customer_debit_document' THEN 'Debit Note' WHEN 'customer_credit' THEN 'Credit Note' WHEN 'customer_debit' THEN 'Debit Note' WHEN 'bill' THEN 'Vendor Invoice' WHEN 'vendor_credit' THEN 'Supplier Credit Note' WHEN 'vendor_debit' THEN 'Supplier Debit Note' ELSE td.kind END";
    return [
        'start' => ['rows' => ['direction', 'kind'], 'values' => ['total']],
        'label' => 'Sales and purchase documents',
        'desc' => 'Invoices, vendor bills and their credit and debit notes in one list. Credit notes are negative.',
        'perms' => ['reports.view', 'invoices.view', 'bills.view'],
        'from' => "($sql) td LEFT JOIN customers c ON td.direction='sale' AND c.id=td.party_id AND c.company_id=td.company_id LEFT JOIN vendors v ON td.direction='purchase' AND v.id=td.party_id AND v.company_id=td.company_id",
        'company' => 'td.company_id', 'date' => 'td.doc_date', 'where' => '',
        'list' => ['date', 'direction', 'kind', 'number', 'party', 'status', 'total', 'balance'],
        'fields' => [
            'date' => ['Document date', 'td.doc_date', 'date', 'dim'],
            'dueDate' => ['Due date', 'td.due_date', 'date', 'dim'],
            'direction' => ['Direction', "CASE td.direction WHEN 'sale' THEN 'Sales' ELSE 'Purchases' END", 'text', 'dim'],
            'kind' => ['Document type', $kindLabel, 'text', 'dim'],
            'number' => ['Document number', 'td.number', 'text', 'dim'],
            'party' => ['Customer or vendor', "COALESCE(c.name, v.name, '(none)')", 'text', 'dim'],
            'status' => ['Status', 'td.status', 'text', 'dim'],
            'currency' => ['Transaction currency', 'td.currency', 'text', 'dim'],
            'subtotal' => ['Subtotal (home)', 'td.subtotal', 'money', 'measure'],
            'tax' => ['Tax (home)', 'td.tax', 'money', 'measure'],
            'total' => ['Total (home)', 'td.total', 'money', 'measure'],
            'balance' => ['Outstanding (home)', 'td.balance', 'money', 'measure'],
            'foreignTotal' => ['Total (transaction currency)', 'td.foreign_total', 'money', 'measure'],
            'foreignBalance' => ['Outstanding (transaction currency)', 'td.foreign_balance', 'money', 'measure'],
        ],
    ];
}
