<?php
declare(strict_types=1);

/* R214: balance sheet presentation.

   1. Year-end (finding 3). Profit is split at the start of the fiscal year
      that contains the report date: earlier years' profit is shown in
      retained earnings, and only this year's profit as current earnings.
      Nothing is posted; this is the usual "virtual close". Total equity is
      unchanged.
   2. Party balances (finding 4). A customer whose account is in credit (an
      advance or unused credit) is shown as a liability, and a vendor whose
      account is in debit (a prepayment) as an asset. The control accounts
      are grossed up by the same amount. Nothing is posted; the ledger and
      the trial balance are unchanged. */

/** First day of the fiscal year that contains $date, from the company's fiscal year end (MM-DD). */
function tegh_r214_fiscal_year_start(array $company, string $date): string
{
    $fye = trim((string)($company['fiscal_year_end'] ?? '12-31'));
    if (!preg_match('/^(\d{2})-(\d{2})$/', $fye, $m)) $fye = '12-31';
    [$mm, $dd] = array_map('intval', explode('-', $fye));
    $year = (int)substr($date, 0, 4);
    $end = static function (int $y) use ($mm, $dd): string {
        $day = min($dd, (int)(new DateTimeImmutable(sprintf('%04d-%02d-01', $y, $mm)))->format('t'));
        return sprintf('%04d-%02d-%02d', $y, $mm, $day);
    };
    $thisEnd = $end($year);
    $priorEnd = $date <= $thisEnd ? $end($year - 1) : $thisEnd;
    return (new DateTimeImmutable($priorEnd))->modify('+1 day')->format('Y-m-d');
}

/** Profit (income minus expenses) of posted entries in [$from, $to]; null bounds are open. */
function tegh_r214_profit(string $companyId, ?string $from, string $to): int
{
    $q = db()->prepare("SELECT COALESCE(SUM(jl.credit_cents-jl.debit_cents),0)
        FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id JOIN accounts a ON a.id=jl.account_id AND a.company_id=je.company_id
        WHERE je.company_id=? AND je.status='posted' AND a.account_type IN ('income','expense') AND je.entry_date<=?" . ($from !== null ? ' AND je.entry_date>=?' : ''));
    $q->execute($from !== null ? [$companyId, $to, $from] : [$companyId, $to]);
    return (int)$q->fetchColumn();
}

/** The retained earnings account: the system mapping if there is one, else code 3200. */
function tegh_r214_retained_earnings_account(string $companyId): ?array
{
    if (schema_table_exists('company_system_accounts')) {
        $q = db()->prepare("SELECT a.id,a.code,a.name FROM company_system_accounts cs JOIN accounts a ON a.id=cs.account_id AND a.company_id=cs.company_id WHERE cs.company_id=? AND cs.status='active' AND cs.system_key='retained_earnings' LIMIT 1");
        $q->execute([$companyId]);
        if ($row = $q->fetch(PDO::FETCH_ASSOC)) return $row;
    }
    $q = db()->prepare("SELECT id,code,name FROM accounts WHERE company_id=? AND code='3200' AND account_type='equity' LIMIT 1");
    $q->execute([$companyId]);
    return $q->fetch(PDO::FETCH_ASSOC) ?: null;
}

/** Equity rows for the balance sheet: retained earnings including earlier years, and this year's profit. */
function tegh_r214_equity_rows(array $company, array $rows, string $end): array
{
    $companyId = (string)$company['id'];
    $fyStart = tegh_r214_fiscal_year_start($company, $end);
    $prior = tegh_r214_profit($companyId, null, (new DateTimeImmutable($fyStart))->modify('-1 day')->format('Y-m-d'));
    $current = tegh_r214_profit($companyId, $fyStart, $end);
    if ($prior !== 0) {
        $re = tegh_r214_retained_earnings_account($companyId);
        $done = false;
        if ($re) foreach ($rows as &$row) if ((string)$row['id'] === (string)$re['id']) {
            $row['amountCents'] = (int)$row['amountCents'] + $prior;
            $row['postedAmountCents'] = (int)$row['amountCents'] - $prior;
            $row['priorYearsProfitCents'] = $prior;
            $row['presentationNotice'] = 'Includes profit of earlier fiscal years (' . tegh_amount_text($prior) . ') not yet closed by an entry.';
            $done = true;
        }
        unset($row);
        if (!$done) $rows[] = ['id' => 'retained-earnings', 'code' => $re['code'] ?? '', 'name' => 'Retained earnings (profit of earlier fiscal years)', 'type' => 'equity', 'amountCents' => $prior, 'calculated' => true];
    }
    if ($current !== 0) $rows[] = ['id' => 'current-earnings', 'code' => '', 'name' => 'Current year earnings (' . $fyStart . ' to ' . $end . ')', 'type' => 'equity', 'amountCents' => $current, 'calculated' => true];
    return $rows;
}

/** Credit balances of customers and debit balances of vendors at $end, from the subledgers. */
function tegh_r214_party_reclass(array $company, string $end): array
{
    $out = ['customerCredits' => 0, 'vendorDebits' => 0, 'arAccountId' => null, 'apAccountId' => null];
    if (!function_exists('tegh_subledger_events_5980')) {
        $file = __DIR__ . '/report_subledgers_v5980.php';
        if (is_file($file)) require_once $file;
    }
    if (!function_exists('tegh_subledger_events_5980') || !function_exists('tegh_report_control_account_5980')) return $out;
    if (function_exists('tegh_large_read_memory')) tegh_large_read_memory(); // V-94: the whole AR and AP subledgers are read
    foreach ([true, false] as $ar) {
        $control = tegh_report_control_account_5980($company, $ar);
        if (!$control) continue;
        try {
            // V-94: totals over the whole subledger; a company with more than 25,000 documents must not lose its balance sheet.
            $read = static fn(): array => tegh_subledger_events_5980(tegh_subledger_sources_5980($company, $ar), (string)$company['accounting_basis'], $ar);
            $ledger = function_exists('tegh_report_internal_totals_5980') ? tegh_report_internal_totals_5980($read) : $read();
        } catch (Throwable $e) {
            continue;
        }
        $net = [];
        foreach ($ledger['events'] as $event) {
            if ($event['date'] > $end || empty($event['affectsControl'])) continue;
            $party = (string)($ledger['items'][$event['itemId']]['partyId'] ?? '');
            $net[$party] = ($net[$party] ?? 0) + (int)$event['deltaCents'];
        }
        unset($ledger, $read); // memory: the receivables ledger is released before the payables ledger is built
        $sum = 0;
        foreach ($net as $balance) if ($balance < 0) $sum -= $balance;
        if ($ar) { $out['customerCredits'] = $sum; $out['arAccountId'] = (string)$control['id']; }
        else { $out['vendorDebits'] = $sum; $out['apAccountId'] = (string)$control['id']; }
    }
    return $out;
}

/** Gross up the receivable and payable control rows and add the reclassified balances as their own lines. */
function tegh_r214_party_rows(array $company, array $rows, string $end): array
{
    $r = tegh_r214_party_reclass($company, $end);
    foreach ([['customerCredits', 'arAccountId', 'liability', 'customer-credits', 'Customer deposits and credit balances', 'asset'],
              ['vendorDebits', 'apAccountId', 'asset', 'vendor-debits', 'Vendor prepayments and debit balances', 'liability']] as [$key, $acct, $type, $id, $name, $controlType]) {
        $amount = (int)$r[$key];
        if ($amount === 0 || !$r[$acct]) continue;
        $found = false;
        foreach ($rows as &$row) if ((string)$row['id'] === $r[$acct] && $row['type'] === $controlType) {
            $row['postedAmountCents'] = (int)$row['amountCents'];
            $row['amountCents'] = (int)$row['amountCents'] + $amount;
            $row['presentationNotice'] = ($controlType === 'asset' ? 'Shown before customer credit balances, which are presented as a liability.' : 'Shown before vendor debit balances, which are presented as an asset.');
            $found = true;
        }
        unset($row);
        if (!$found) $rows[] = ['id' => 'control-' . $id, 'code' => '', 'name' => $controlType === 'asset' ? 'Accounts receivable (before customer credit balances)' : 'Accounts payable (before vendor debit balances)', 'type' => $controlType, 'amountCents' => $amount, 'calculated' => true];
        $rows[] = ['id' => $id, 'code' => '', 'name' => $name, 'type' => $type, 'amountCents' => $amount, 'calculated' => true, 'presentationReclassification' => true];
    }
    return $rows;
}
