<?php
declare(strict_types=1);
require_once __DIR__ . '/accounting_workspace.php'; // Stage B split
require_once __DIR__ . '/accounting_documents.php'; // Stage B split
require_once __DIR__ . '/accounting_bank.php'; // Stage B split

function canadian_today(): string
{
    // R157: the company's time zone (Toronto unless the company chose another).
    return (new DateTimeImmutable('now', new DateTimeZone(function_exists('tegh_accounting_timezone') ? tegh_accounting_timezone() : 'America/Toronto')))->format('Y-m-d');
}

function assert_not_future_date(string $date, string $label): void
{
    // A browser can legitimately submit its local calendar date while the
    // Toronto and UTC calendars straddle midnight. Use the later of those two
    // authoritative server dates so a same-date source/match is not rejected
    // solely because of that timezone boundary. Dates beyond both remain
    // prohibited.
    $latestCurrentDate = max(canadian_today(), gmdate('Y-m-d'));
    if ($date > $latestCurrentDate) {
        fail($label . ' cannot be in the future.');
    }
}

function assert_customer_invoice_on_or_after_books_start(array $company, string $issueDate): void
{
    $booksStart=trim((string)($company['books_start_date']??''));
    if($booksStart!==''&&$issueDate<$booksStart){
        fail(
            'Customer invoices dated before '.$booksStart.' must be entered through Data Import → Opening Customer Invoices.',
            409,
            'invoice_before_books_start',
            false
        );
    }
}

function fiscal_period_start(string $today, string $fiscalYearEnd): string
{
    $year = (int)substr($today, 0, 4);
    $currentEnd = sprintf('%04d-%s', $year, $fiscalYearEnd);
    $end = $today > $currentEnd
        ? new DateTimeImmutable($currentEnd, new DateTimeZone('UTC'))
        : new DateTimeImmutable(sprintf('%04d-%s', $year - 1, $fiscalYearEnd), new DateTimeZone('UTC'));
    return $end->modify('+1 day')->format('Y-m-d');
}

function account_by_code(string $companyId, string $code): string
{
    $stmt = db()->prepare('SELECT id FROM accounts WHERE company_id = ? AND code = ? AND active = 1 LIMIT 1');
    $stmt->execute([$companyId, $code]);
    $id = $stmt->fetchColumn();
    if ($id === false) {
        throw new RuntimeException('Required ledger account ' . $code . ' is unavailable.');
    }
    return (string)$id;
}

function company_account(string $companyId, string $accountId): ?array
{
    $stmt = db()->prepare('SELECT id, code, name, account_type, normal_balance, is_control FROM accounts WHERE id = ? AND company_id = ? AND active = 1 LIMIT 1');
    $stmt->execute([$accountId, $companyId]);
    $row = $stmt->fetch();
    return $row ?: null;
}

/* R136: GST/HST is given in basis points; PST in thousandths of a percent
   (company_pst_rate_mpct), so QST 9.975% (9975) is exact. Work in thousandths
   of a percent (1% = 1000); results are identical for whole-bps rates. */
function calculate_tax_components(int $inputCents, string $mode, int $gstHstRateBps, int $pstRateMpct = 0): array
{
    if ($inputCents < 0) fail('The tax amount cannot be negative.');
    if (!in_array($mode, ['none','exclusive','inclusive'], true)) fail('Choose a valid tax entry mode.');
    if ($gstHstRateBps < 0 || $gstHstRateBps > 2500) fail('GST/HST rate must be between 0% and 25%.');
    if ($pstRateMpct < 0 || $pstRateMpct > 25000) fail('PST rate must be between 0% and 25%.');
    $g = $gstHstRateBps * 10; $p = $pstRateMpct;
    if ($mode === 'none' || ($g + $p) === 0) {
        return ['netCents'=>$inputCents,'gstHstCents'=>0,'pstCents'=>0,'taxCents'=>0,'grossCents'=>$inputCents,'mode'=>'none'];
    }
    if ($mode === 'exclusive') {
        $gst=(int)round(($inputCents*$g)/100000);
        $pst=(int)round(($inputCents*$p)/100000);
        return ['netCents'=>$inputCents,'gstHstCents'=>$gst,'pstCents'=>$pst,'taxCents'=>$gst+$pst,'grossCents'=>$inputCents+$gst+$pst,'mode'=>'exclusive'];
    }
    $totalRate=$g+$p;
    // R237 V-75: amount x 100000 can pass 2^53 (amounts over about 90 million), where a float division is no longer exact and
    // the net could be one cent off. Whole-number division rounds half up exactly; below 2^53 the result is the same as before.
    $net=intdiv(2*$inputCents*100000+(100000+$totalRate),2*(100000+$totalRate));
    $totalTax=$inputCents-$net;
    // Allocate the exact included tax total by rate, assigning the final
    // cent to PST so net + GST/HST + PST always equals the entered gross.
    $gst=$g===0?0:(int)round(($totalTax*$g)/$totalRate);
    $pst=$totalTax-$gst;
    return ['netCents'=>$net,'gstHstCents'=>$gst,'pstCents'=>$pst,'taxCents'=>$totalTax,'grossCents'=>$inputCents,'mode'=>'inclusive'];
}

function split_tax_inclusive(int $totalCents, int $rateBps): array
{
    $tax=calculate_tax_components($totalCents,'inclusive',$rateBps,0);
    return ['subtotalCents'=>$tax['netCents'],'taxCents'=>$tax['taxCents']];
}

/** @param array<int,array{accountId:string,debitCents:int,creditCents:int,memo?:string,fxRoundingCents?:int}> $lines */
function journal_entry_content_hash(string $date, string $memo, array $lines): string
{
    $canonical = array_map(static fn(array $line): array => [
        'accountId'=>(string)($line['accountId'] ?? $line['account_id'] ?? ''),
        'debitCents'=>(int)($line['debitCents'] ?? $line['debit_cents'] ?? 0),
        'creditCents'=>(int)($line['creditCents'] ?? $line['credit_cents'] ?? 0),
        'memo'=>mb_substr((string)($line['memo'] ?? ''),0,500),
        'fxRoundingCents'=>(int)($line['fxRoundingCents'] ?? $line['fx_rounding_cents'] ?? 0),
    ], $lines);
    usort($canonical, static fn(array $left,array $right): int => strcmp(
        json_encode($left,JSON_UNESCAPED_SLASHES|JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR),
        json_encode($right,JSON_UNESCAPED_SLASHES|JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR)
    ));
    return hash('sha256',json_encode([
        'entryDate'=>$date,
        'memo'=>mb_substr($memo,0,500),
        'lines'=>$canonical,
    ],JSON_UNESCAPED_SLASHES|JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR));
}

/**
 * R189: amount-based approval limits are off unless the server config sets
 * accounting.approval_limits_enabled = true. With them off, no journal, vendor
 * invoice, void, credit/debit note, bank unpost or interbank reversal waits for a
 * second approver because of its amount. Requests already waiting stay approvable.
 * The stored per-company threshold is kept unchanged.
 */
function company_approval_limits_enabled(): bool
{
    return config('accounting.approval_limits_enabled') === true;
}

/** The threshold shown to users, or null when approval limits are off. */
function company_approval_limit_display_cents(string $companyId): ?int
{
    return company_approval_limits_enabled() ? company_materiality_threshold_cents($companyId) : null;
}

function company_materiality_threshold_cents(string $companyId): int
{
    if(!company_approval_limits_enabled())return PHP_INT_MAX;
    $configured=(int)(config('accounting.materiality_threshold_cents') ?? 1_000_000);
    $threshold=$configured>0?$configured:1_000_000;
    if(function_exists('schema_column_exists')&&schema_column_exists('accounting_controls','materiality_threshold_cents')){
        $stmt=db()->prepare('SELECT materiality_threshold_cents FROM accounting_controls WHERE company_id=? LIMIT 1');
        $stmt->execute([$companyId]);$value=$stmt->fetchColumn();
        if($value!==false&&(int)$value>0)$threshold=(int)$value;
    }
    return max(1,min(100_000_000_000,$threshold));
}

/** @return array{checked:int,mismatches:array<int,array{id:string,expected:string,actual:string}>} */
function journal_entry_integrity_scan(string $companyId,int $limit=5000,bool $reportIncident=true): array
{
    $limit=max(1,min(5000,$limit));
    $stmt=db()->prepare('SELECT id,entry_date,memo,content_hash FROM journal_entries WHERE company_id=? ORDER BY created_at,id LIMIT '.$limit);
    $stmt->execute([$companyId]);$entries=$stmt->fetchAll();$mismatches=[];
    $lines=db()->prepare('SELECT account_id,debit_cents,credit_cents,memo,fx_rounding_cents FROM journal_lines WHERE journal_entry_id=? ORDER BY id');
    foreach($entries as $entry){
        $lines->execute([(string)$entry['id']]);
        $expected=journal_entry_content_hash((string)$entry['entry_date'],(string)$entry['memo'],$lines->fetchAll());
        $actual=(string)($entry['content_hash']??'');
        if($actual===''||!hash_equals($expected,$actual))$mismatches[]=['id'=>(string)$entry['id'],'expected'=>$expected,'actual'=>$actual];
    }
    if($reportIncident&&$mismatches&&function_exists('record_system_incident'))record_system_incident(
        'Journal integrity verification found stored content that no longer matches its posting hash.',
        500,'journal_content_hash_mismatch',null,
        ['source'=>'nightly_journal_integrity','companyId'=>$companyId,'mismatchCount'=>count($mismatches),'journalEntryIds'=>array_column($mismatches,'id')]
    );
    return ['checked'=>count($entries),'mismatches'=>$mismatches];
}

/** @param array<int,array{accountId:string,debitCents:int,creditCents:int,memo?:string,fxRoundingCents?:int}> $lines */
/**
 * R187: the document a journal entry posts, as "Invoice INV-1001 · Customer name" (or vendor invoice, credit or debit
 * note, receipt or payment). Null for any other source. The number is read from the document record; for sources whose
 * id is not the document (an invoice correction, a receipt or payment), from the entry memo Tegh itself wrote.
 */
function journal_line_document_reference(string $companyId,string $sourceType,string $sourceId,string $entryMemo): ?array
{
    try{
        if($sourceType==='invoice'){
            $q=db()->prepare('SELECT i.number,c.name FROM invoices i LEFT JOIN customers c ON c.id=i.customer_id AND c.company_id=i.company_id WHERE i.id=? AND i.company_id=?');$q->execute([$sourceId,$companyId]);$r=$q->fetch();
            if($r&&trim((string)$r['number'])!=='')return ['number'=>(string)$r['number'],'text'=>'Invoice '.$r['number'].(trim((string)$r['name'])!==''?' · '.$r['name']:'')];
        }elseif($sourceType==='bill'){
            $q=db()->prepare('SELECT b.number,v.name FROM bills b LEFT JOIN vendors v ON v.id=b.vendor_id AND v.company_id=b.company_id WHERE b.id=? AND b.company_id=?');$q->execute([$sourceId,$companyId]);$r=$q->fetch();
            if($r&&trim((string)$r['number'])!=='')return ['number'=>(string)$r['number'],'text'=>'Vendor invoice '.$r['number'].(trim((string)$r['name'])!==''?' · '.$r['name']:'')];
        }elseif($sourceType==='accounting_note'&&schema_table_exists('accounting_notes')){
            $q=db()->prepare('SELECT number,note_kind,party_id FROM accounting_notes WHERE id=? AND company_id=?');$q->execute([$sourceId,$companyId]);$r=$q->fetch();
            if($r&&trim((string)$r['number'])!==''){
                $kind=(string)$r['note_kind'];$customer=str_starts_with($kind,'customer');
                $label=['customer_credit'=>'Credit note','customer_debit'=>'Debit note','vendor_credit'=>'Supplier credit note','vendor_debit'=>'Supplier debit note'][$kind]??'Note';
                $p=db()->prepare('SELECT name FROM '.($customer?'customers':'vendors').' WHERE id=? AND company_id=?');$p->execute([(string)$r['party_id'],$companyId]);$name=trim((string)$p->fetchColumn());
                return ['number'=>(string)$r['number'],'text'=>$label.' '.$r['number'].($name!==''?' · '.$name:'')];
            }
        }
        // The document row may be saved after its journal entry (issuing an invoice or a vendor invoice); Tegh's own entry
        // memo ("Customer X · Invoice N · …", "Vendor X · Invoice N · …") then names it.
        if(in_array($sourceType,['invoice','invoice_correction'],true)&&preg_match('/^Customer (.+?) · Invoice (\S+)/u',$entryMemo,$m)){
            return ['number'=>$m[2],'text'=>'Invoice '.$m[2].' · '.$m[1]];
        }elseif($sourceType==='bill'&&preg_match('/^Vendor (.+?) · Invoice (\S+)/u',$entryMemo,$m)){
            return ['number'=>$m[2],'text'=>'Vendor invoice '.$m[2].' · '.$m[1]];
        }elseif(in_array($sourceType,['customer_payment','vendor_payment'],true)&&preg_match('/^(?:Customer receipt|Vendor payment) · (.+?) · (Customer|Vendor) Invoice (\S+)/u',$entryMemo,$m)){
            return ['number'=>$m[3],'text'=>($m[2]==='Customer'?'Invoice ':'Vendor invoice ').$m[3].' · '.$m[1]];
        }
    }catch(Throwable){return null;}
    return null;
}

function add_journal_entry(array $user, string $companyId, string $date, string $sourceType, string $sourceId, string $memo, array $lines, ?string $reversalOfId = null, bool $approvalEligible = false): string
{
    if (count($lines) < 2 || count($lines) > 500) {
        fail('A journal entry must contain between 2 and 500 lines.');
    }
    $debits = 0;
    $credits = 0;
    $accountIds = [];
    foreach ($lines as $line) {
        $debit = (int)($line['debitCents'] ?? 0);
        $credit = (int)($line['creditCents'] ?? 0);
        if ($debit < 0 || $credit < 0 || (($debit > 0) === ($credit > 0))) {
            fail('Each journal line must contain exactly one positive debit or credit.');
        }
        $accountId = (string)($line['accountId'] ?? '');
        if ($accountId === '') {
            fail('Every journal line requires an account.');
        }
        $debits += $debit;
        $credits += $credit;
        $accountIds[$accountId] = true;
    }
    if ($debits <= 0 || $debits !== $credits) {
        fail('Journal entry debits and credits must balance exactly.');
    }
    $placeholders = implode(',', array_fill(0, count($accountIds), '?'));
    $params = array_merge([$companyId], array_keys($accountIds));
    $stmt = db()->prepare("SELECT id,code,is_control FROM accounts WHERE company_id = ? AND active = 1 AND id IN ($placeholders)");
    $stmt->execute($params);
    $validRows=$stmt->fetchAll();
    if (count($validRows) !== count($accountIds)) fail('One or more journal accounts are invalid.');
    $systemAllowedSources=['opening_balance','opening_balance_import','customer_opening_balance','vendor_opening_balance','opening_customer_invoices','opening_vendor_bills','opening_invoice_void','opening_bill_void'];
    if ($reversalOfId === null && !in_array($sourceType,$systemAllowedSources,true)) {
        foreach ($validRows as $accountRow) {
            if ((string)$accountRow['code']==='9999' || (function_exists('tegh_account_is_opening_balance_control') && tegh_account_is_opening_balance_control($companyId,(string)$accountRow['id']))) {
                fail('Opening Balance Control account 9999 cannot be selected for this transaction.',409,'system_account_protected');
            }
        }
    }
    assert_period_open($companyId, $date, $lines);
    // R187: lines of a customer or vendor document name the document and the party, so a General Ledger line read on
    // its own (Day Book, GL reports, exports) says which invoice or note it belongs to.
    $documentReference=journal_line_document_reference($companyId,$sourceType,$sourceId,$memo);
    if($documentReference!==null){
        foreach($lines as $index=>$line){
            $lineMemo=trim((string)($line['memo']??''));
            if(!str_contains($lineMemo,$documentReference['number']))$lines[$index]['memo']=mb_substr($lineMemo===''?$documentReference['text']:$lineMemo.' · '.$documentReference['text'],0,500);
        }
    }
    $entryId = new_id('journal');
    $entryMemo=mb_substr($memo,0,500);
    $contentHash=journal_entry_content_hash($date,$entryMemo,$lines);
    $requiresApproval=$approvalEligible&&$debits>company_materiality_threshold_cents($companyId);
    $status=$requiresApproval?'pending_post':'posted';
    db()->prepare('INSERT INTO journal_entries (id,company_id,entry_date,source_type,source_id,memo,status,reversal_of_id,content_hash,created_by) VALUES (?,?,?,?,?,?,?,?,?,?)')
        ->execute([$entryId,$companyId,$date,$sourceType,$sourceId,$entryMemo,$status,$reversalOfId,$contentHash,$user['id']]);
    // R211: each line also records its transaction currency, rate and transaction amount (see ledger_currency_r211.php).
    $r211 = function_exists('tegh_r211_schema_ready') && tegh_r211_schema_ready();
    $txn = $r211 ? tegh_r211_line_fields($companyId, $sourceType, $sourceId, $lines, $reversalOfId) : null;
    if ($r211 && $txn === null) tegh_r211_queue($companyId, $entryId);
    $lineStmt = $txn !== null
        ? db()->prepare('INSERT INTO journal_lines (id,journal_entry_id,account_id,debit_cents,credit_cents,memo,fx_rounding_cents,txn_currency,txn_rate_micros,txn_debit_cents,txn_credit_cents) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        : db()->prepare('INSERT INTO journal_lines (id,journal_entry_id,account_id,debit_cents,credit_cents,memo,fx_rounding_cents) VALUES (?,?,?,?,?,?,?)');
    foreach (array_values($lines) as $index => $line) {
        $values = [
            new_id('jline'), $entryId, $line['accountId'], (int)$line['debitCents'], (int)$line['creditCents'],
            mb_substr((string)($line['memo'] ?? ''), 0, 500),(int)($line['fxRoundingCents']??0),
        ];
        if ($txn !== null) array_push($values, ...$txn[$index]);
        $lineStmt->execute($values);
    }
    if($requiresApproval){
        db()->prepare("INSERT INTO journal_approvals (id,company_id,journal_entry_id,source_type,source_id,amount_cents,status,payload_hash,prepared_by,submitted_at) VALUES (?,?,?,?,?,?,'submitted',?,?,UTC_TIMESTAMP())")
            ->execute([new_id('japproval'),$companyId,$entryId,$sourceType,$sourceId,$debits,$contentHash,$user['id']]);
    }
    // R214: a posted invoice, bill or note moves its stocked items in the same transaction.
    if(!$requiresApproval&&function_exists('tegh_r216_on_entry'))tegh_r216_on_entry($user,$companyId,$sourceType,$sourceId,$reversalOfId); // R216: orders first, so the inventory step knows what they moved
    if(!$requiresApproval&&function_exists('tegh_r214_inv_on_entry'))tegh_r214_inv_on_entry($user,$companyId,$sourceType,$sourceId,$reversalOfId);
    return $entryId;
}

function add_reversing_journal_entry(array $user, string $companyId, string $originalEntryId, string $date, string $sourceType, string $sourceId, string $memo): string
{
    $stmt = db()->prepare("SELECT jl.account_id, jl.debit_cents, jl.credit_cents, jl.memo, jl.fx_rounding_cents
        FROM journal_lines jl JOIN journal_entries je ON je.id = jl.journal_entry_id
        WHERE je.id = ? AND je.company_id = ? AND je.status = 'posted' ORDER BY jl.id");
    $stmt->execute([$originalEntryId, $companyId]);
    $rows = $stmt->fetchAll();
    if (count($rows) < 2) {
        fail('The original journal entry is unavailable for reversal.', 409, 'journal_reversal_unavailable');
    }
    $lines = array_map(static fn(array $row): array => [
        'accountId' => (string)$row['account_id'],
        'debitCents' => (int)$row['credit_cents'],
        'creditCents' => (int)$row['debit_cents'],
        'memo' => 'Reversal: ' . (string)$row['memo'],
        'fxRoundingCents' => -(int)($row['fx_rounding_cents'] ?? 0),
    ], $rows);
    return add_journal_entry($user, $companyId, $date, $sourceType, $sourceId, $memo, $lines, $originalEntryId);
}

/**
 * Opening documents share one immutable cutover journal, so reversing that
 * whole journal would also erase unrelated customer/vendor balances. Reverse
 * only this document's remaining control-account amount into Opening Balance
 * Control and retain the cutover batch unchanged for audit reconstruction.
 */
function add_opening_document_void_journal(array $user,string $companyId,string $documentType,array $document,string $date): string
{
    if(!in_array($documentType,['invoice','bill'],true))throw new InvalidArgumentException('Unsupported opening document type.');
    $amount=(int)($document['balance_cents']??0);
    if($amount<=0)fail('The opening document has no remaining balance to reverse.',409,'opening_document_balance_unavailable');
    $control=account_by_code($companyId,'9999');
    if($documentType==='invoice'){
        $lines=[
            ['accountId'=>$control,'debitCents'=>$amount,'creditCents'=>0,'memo'=>'Reverse opening customer invoice'],
            ['accountId'=>account_by_code($companyId,'1200'),'debitCents'=>0,'creditCents'=>$amount,'memo'=>'Remove opening receivable'],
        ];
    }else{
        $lines=[
            ['accountId'=>account_by_code($companyId,'2050'),'debitCents'=>$amount,'creditCents'=>0,'memo'=>'Remove opening payable'],
            ['accountId'=>$control,'debitCents'=>0,'creditCents'=>$amount,'memo'=>'Reverse opening vendor invoice'],
        ];
    }
    $number=(string)($document['number']??$document['id']??'');
    return add_journal_entry($user,$companyId,$date,'opening_'.$documentType.'_void',(string)$document['id'],'Void opening '.($documentType==='invoice'?'invoice ':'vendor invoice ').$number,$lines);
}

/**
 * Return the active bank-reconciliation match that currently owns a posted
 * book-side journal. A matched item must be explicitly unmatched/reopened
 * before the underlying accounting transaction can be reversed or deleted.
 */
function active_bank_match_for_journal(string $companyId, string $journalEntryId): ?string
{
    if ($journalEntryId === '' || !schema_table_exists('bank_match_book_items') || !schema_table_exists('bank_match_groups')) return null;
    $stmt = db()->prepare("SELECT g.id FROM bank_match_book_items bi
        JOIN bank_match_groups g ON g.id = bi.match_group_id
        WHERE bi.journal_entry_id = ? AND g.company_id = ? AND g.status = 'matched'
        ORDER BY g.matched_at DESC LIMIT 1");
    $stmt->execute([$journalEntryId, $companyId]);
    $id = $stmt->fetchColumn();
    return $id === false ? null : (string)$id;
}

/** Active match for a bank-side imported/manual transaction. */
function active_bank_match_for_bank_transaction(string $companyId, string $bankTransactionId, bool $lock = false): ?string
{
    if ($bankTransactionId === '' || !schema_table_exists('bank_match_bank_items') || !schema_table_exists('bank_match_groups')) return null;
    $stmt = db()->prepare("SELECT g.id FROM bank_match_bank_items bi
        JOIN bank_match_groups g ON g.id = bi.match_group_id
        WHERE bi.bank_transaction_id = ? AND g.company_id = ? AND g.status = 'matched'
        ORDER BY g.matched_at DESC LIMIT 1" . ($lock ? ' FOR UPDATE' : ''));
    $stmt->execute([$bankTransactionId, $companyId]);
    $id = $stmt->fetchColumn();
    return $id === false ? null : (string)$id;
}

function require_journal_unmatched_before_reversal(string $companyId, string $journalEntryId, string $label = 'transaction'): void
{
    if (active_bank_match_for_journal($companyId, $journalEntryId) !== null) {
        fail('This '.$label.' is matched in Bank Reconciliation. Unreconcile or unmatch it before reversing it.', 409, 'bank_reconciliation_unmatch_required');
    }
}


/* R135: customer-invoice sales tax is recorded and posted in two parts, the same
   way bills are: GST/HST to 2100 and PST (or QST) to 2110. The saved split is
   what credit/debit notes and cash-basis payments allocate from. */

