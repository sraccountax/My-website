<?php
declare(strict_types=1);

// Stage B: Bank transaction posting, reassignment, categorizing, review, edit and delete; reconciliations. Moved unchanged from accounting.php, which loads this file.

/**
 * R162: a posted bank line whose posting was voided and that goes back to review keeps that voided journal (lines, void
 * date, audit trail), but the journal no longer holds the line's one "bank_transaction" source slot, so the line can be
 * posted again. The voided journal is re-labelled bank_transaction_voided with "<line id>~<n>" as its source.
 */
function bank_transaction_release_voided_posting(string $companyId, string $transactionId, string $journalId): void
{
    $dead = db()->prepare("SELECT id FROM journal_entries WHERE id=? AND company_id=? AND source_type='bank_transaction' AND source_id=? AND (voided_at IS NOT NULL OR status='reversed') FOR UPDATE");
    $dead->execute([$journalId, $companyId, $transactionId]);
    if ($dead->fetchColumn() !== false) {
        $n = db()->prepare("SELECT COUNT(*) FROM journal_entries WHERE company_id=? AND source_type='bank_transaction_voided' AND source_id LIKE ?");
        $n->execute([$companyId, $transactionId . '~%']);
        $sourceId = $transactionId . '~' . ((int)$n->fetchColumn() + 1);
        db()->prepare("UPDATE journal_entries SET source_type='bank_transaction_voided', source_id=? WHERE id=? AND company_id=?")
            ->execute([$sourceId, $journalId, $companyId]);
    }
    db()->prepare("UPDATE bank_transactions SET journal_entry_id=NULL WHERE id=? AND company_id=? AND status='pending' AND journal_entry_id=?")
        ->execute([$transactionId, $companyId, $journalId]);
}

/**
 * A matched statement row can still have persisted status=pending in the
 * legacy reconciliation workflow. Pending is therefore not proof that the
 * financial movement is unrecorded. Run under the statement row lock before
 * ANY voucher/payment/journal branch, including requests from cached clients.
 *
 * This containment does not identify an as-yet-unmatched opposite transfer
 * leg. Durable transfer pairing and its UI remain a separate 5.9.9 checkpoint.
 */
function bank_transaction_assert_unrecorded(array $company, array $transaction): void
{
    if (!db()->inTransaction()) {
        throw new LogicException('Recorded-bank-row validation requires the posting transaction.');
    }
    $companyId = (string)$company['id'];
    if ((string)($transaction['company_id'] ?? '') !== $companyId) {
        fail('This statement line is not available in the current company.', 403, 'company_forbidden');
    }
    $journalId = trim((string)($transaction['journal_entry_id'] ?? ''));
    $hasJournal = false;
    if ($journalId !== '') {
        // R162: a line whose posting was voided and that was returned to review still pointed at the voided journal,
        // so it could never be posted again. Only a live journal means the line is recorded; a dead link is cleared.
        $live = db()->prepare("SELECT COUNT(*) FROM journal_entries WHERE id=? AND company_id=? AND voided_at IS NULL AND status<>'reversed'");
        $live->execute([$journalId, $companyId]);
        $hasJournal = (int)$live->fetchColumn() > 0;
        if (!$hasJournal && (string)($transaction['status'] ?? '') === 'pending') bank_transaction_release_voided_posting($companyId, (string)$transaction['id'], $journalId);
    }
    // Locking read avoids an old transaction snapshot missing a match that
    // committed before this request acquired the bank-transaction row lock.
    $hasMatch = active_bank_match_for_bank_transaction($companyId, (string)$transaction['id'], true) !== null;
    if ($hasJournal || $hasMatch) {
        fail(
            'This statement line is already recorded or matched in the books. Review its existing entry in Bank Reconciliation instead of posting it again.',
            409,
            'bank_transaction_already_recorded'
        );
    }
}

/** Shared validated bank-posting service used by the manual UI and Ask Tegh.
 *  Posting/tax/control-account calculations are intentionally unchanged.
 */
function bank_transaction_post_service(array $user, array $company, array $decisions, string $source = 'manual', bool $manageTransaction = true): int
{
    if(!$manageTransaction)return bank_transaction_post_service_once($user,$company,$decisions,$source,false);
    $posted=db_transaction_retry(static fn():int=>bank_transaction_post_service_once($user,$company,$decisions,$source,false),4);
    $transactionIds=array_values(array_map(static fn(array $decision):string=>(string)($decision['id']??''),$decisions));
    if(function_exists('tegh_ai_observe_bank_post_batch'))tegh_ai_observe_bank_post_batch($user,$company,$transactionIds,$source);
    if($source==='ask_tegh'){
        audit_event($user,(string)$company['id'],'ai_agent.bank_batch_posted','bank_transaction_batch',hash('sha256',implode('|',$transactionIds)),[
            'count'=>$posted,'initiatedVia'=>'Ask Tegh','transactionIdsSha256'=>hash('sha256',implode('|',$transactionIds)),
        ]);
    }
    return $posted;
}

function bank_transaction_post_service_once(array $user, array $company, array $decisions, string $source = 'manual', bool $manageTransaction = true): int
{
    require_company_permission($company, 'banking.match');
    $companyId = (string)$company['id'];
    if (count($decisions) < 1 || count($decisions) > 100) fail('Select between 1 and 100 transactions.');
    $seen = [];
    if ($manageTransaction) db()->beginTransaction();
    try {
        $company=tegh_bank_reauthorize_mutation($user,$company);
        $posted = 0;
        foreach ($decisions as $decision) {
            if (!is_array($decision)) fail('A transaction decision is invalid.');
            $transactionId = clean_text($decision['id'] ?? '', 'Transaction', 64);
            if (isset($seen[$transactionId])) fail('The same transaction was selected more than once.');
            $seen[$transactionId] = true;
            $stmt = db()->prepare("SELECT bt.*, ba.ledger_account_id, ba.last_reconciled_date FROM bank_transactions bt JOIN bank_accounts ba ON ba.id = bt.bank_account_id WHERE bt.id = ? AND bt.company_id = ? AND bt.status = 'pending' FOR UPDATE");
            $stmt->execute([$transactionId, $companyId]);
            $transaction = $stmt->fetch();
            if (!$transaction) fail('A selected transaction is no longer available for posting.', 409, 'transaction_unavailable');
            bank_transaction_assert_unrecorded($company, $transaction);
            // Revalidate at the decision site, inside the same row-locking
            // transaction that will post the bank row.
            assert_period_open($companyId,(string)$transaction['transaction_date']);
            $amount = (int)$transaction['amount_cents'];
            if(function_exists('voucher_register_saved'))voucher_register_saved($user,$companyId,'BT','BS','bank_transaction',$transactionId,(string)$transaction['transaction_date'],'Bank statement · '.(string)$transaction['description'],abs($amount),null,false);
            $bankLedgerId = (string)$transaction['ledger_account_id'];
            $paymentId = trim((string)($decision['paymentId'] ?? ''));
            if ($paymentId !== '') {
                match_bank_transaction_to_posted_payment($user,$company,$transaction,clean_text($paymentId,'Payment',64));
                $posted++;
                continue;
            }
            $invoiceId = trim((string)($decision['invoiceId'] ?? ''));
            if ($invoiceId !== '') {
                if ($amount <= 0) fail('Only money-in transactions can be matched to an invoice.');
                $invoiceStmt = db()->prepare("SELECT i.id,i.customer_id,c.name AS party_name,i.number,i.issue_date,i.subtotal_cents,i.tax_cents,i.total_cents,i.balance_cents,
                    i.currency,i.foreign_subtotal_cents,i.foreign_tax_cents,i.foreign_total_cents,i.foreign_balance_cents,i.exchange_rate_micros,i.is_opening_document
                    FROM invoices i JOIN customers c ON c.id=i.customer_id
                    WHERE i.id = ? AND i.company_id = ? AND i.status = 'sent' FOR UPDATE");
                $invoiceStmt->execute([$invoiceId, $companyId]);
                $invoice = $invoiceStmt->fetch();
                if (!$invoice || (int)$invoice['balance_cents'] <= 0) fail('Choose an open issued invoice for this payment.');
                if ((string)$invoice['currency'] !== (string)$transaction['currency']) fail('The bank transaction and invoice currencies must match.');
                $foreignPayment = (int)$transaction['foreign_amount_cents'];
                if ($foreignPayment <= 0 || $foreignPayment > (int)$invoice['foreign_balance_cents']) fail('The payment exceeds the remaining invoice amount in its transaction currency.');
                $carryingReduction = $foreignPayment === (int)$invoice['foreign_balance_cents']
                    ? (int)$invoice['balance_cents']
                    : min((int)$invoice['balance_cents'], convert_to_base_cents($foreignPayment, (int)$invoice['exchange_rate_micros']));
                if (!empty($invoice['is_opening_document']) || (string)$company['accounting_basis'] === 'accrual') {
                    $decidedAccount = account_by_code($companyId, '1200');
                    $lines = [
                        ['accountId' => $bankLedgerId, 'debitCents' => $amount, 'creditCents' => 0],
                        ['accountId' => $decidedAccount, 'debitCents' => 0, 'creditCents' => $carryingReduction],
                    ];
                    $fxDifference = $amount - $carryingReduction;
                    if ($fxDifference > 0) $lines[] = ['accountId' => account_by_code($companyId, '6850'), 'debitCents' => 0, 'creditCents' => $fxDifference];
                    if ($fxDifference < 0) $lines[] = ['accountId' => account_by_code($companyId, '6850'), 'debitCents' => abs($fxDifference), 'creditCents' => 0];
                } else {
                    $taxPortion = (int)round(($amount * (int)$invoice['foreign_tax_cents']) / max(1, (int)$invoice['foreign_total_cents']));
                    $revenuePortion = $amount - $taxPortion;
                    $decidedAccount = account_by_code($companyId, '4000');
                    $lines = [
                        ['accountId' => $bankLedgerId, 'debitCents' => $amount, 'creditCents' => 0],
                        ['accountId' => $decidedAccount, 'debitCents' => 0, 'creditCents' => $revenuePortion],
                    ];
                    foreach (invoice_tax_recognition_lines($companyId, $invoice, $taxPortion) as $taxLine) $lines[] = $taxLine;
                }
                $entryId = add_journal_entry($user, $companyId, (string)$transaction['transaction_date'], 'bank_transaction', $transactionId, 'Payment matched to ' . $invoice['number'], $lines);
                db()->prepare("UPDATE bank_transactions SET decided_account_id = ?, tax_code = 'NO_TAX', suggestion_source = 'manual', status = 'posted', journal_entry_id = ? WHERE id = ? AND status = 'pending'")
                    ->execute([$decidedAccount, $entryId, $transactionId]);
                $newBalance = (int)$invoice['balance_cents'] - $carryingReduction;
                $foreignReduction = $foreignPayment;
                db()->prepare("UPDATE invoices SET balance_cents = ?, foreign_balance_cents = GREATEST(0, foreign_balance_cents - ?),
                    status = CASE WHEN ? = 0 THEN 'paid' ELSE 'sent' END WHERE id = ? AND balance_cents >= ?")
                    ->execute([$newBalance, $foreignReduction, $newBalance, $invoiceId, $carryingReduction]);
                record_bank_party_payment($user,$companyId,'customer',$invoice,$transaction,$bankLedgerId,$entryId,$amount,$carryingReduction,$foreignPayment);
                audit_event($user, $companyId, 'invoice.payment_matched', 'invoice', $invoiceId, [
                    'transactionId' => $transactionId, 'amountCents' => $amount,
                    'accountingBasis' => (string)$company['accounting_basis'],
                ]);
                audit_event($user, $companyId, 'bank_transaction.posted', 'bank_transaction', $transactionId, ['invoiceId' => $invoiceId, 'accountId' => $decidedAccount]);
                $posted++;
                continue;
            }
            $billId = trim((string)($decision['billId'] ?? ''));
            if ($billId !== '') {
                if ($amount >= 0) fail('Only money-out transactions can be matched to a vendor bill.');
                $payment = abs($amount);
                $billStmt = db()->prepare("SELECT b.id,b.vendor_id,v.name AS party_name,b.number,b.bill_date,b.category_account_id,b.subtotal_cents,b.tax_cents,b.total_cents,
                    b.balance_cents,b.currency,b.foreign_subtotal_cents,b.foreign_tax_cents,b.foreign_total_cents,b.foreign_balance_cents,b.exchange_rate_micros,b.is_opening_document
                    FROM bills b JOIN vendors v ON v.id=b.vendor_id
                    WHERE b.id = ? AND b.company_id = ? AND b.status = 'open' FOR UPDATE");
                $billStmt->execute([$billId, $companyId]);
                $bill = $billStmt->fetch();
                if (!$bill || (int)$bill['balance_cents'] <= 0) fail('Choose an open vendor bill for this payment.');
                if ((string)$bill['currency'] !== (string)$transaction['currency']) fail('The bank transaction and vendor bill currencies must match.');
                $foreignPayment = abs((int)$transaction['foreign_amount_cents']);
                if ($foreignPayment <= 0 || $foreignPayment > (int)$bill['foreign_balance_cents']) fail('The payment exceeds the remaining vendor bill amount in its transaction currency.');
                $carryingReduction = $foreignPayment === (int)$bill['foreign_balance_cents']
                    ? (int)$bill['balance_cents']
                    : min((int)$bill['balance_cents'], convert_to_base_cents($foreignPayment, (int)$bill['exchange_rate_micros']));
                if (!empty($bill['is_opening_document']) || (string)$company['accounting_basis'] === 'accrual') {
                    $decidedAccount = account_by_code($companyId, '2050');
                    $lines = [
                        ['accountId' => $decidedAccount, 'debitCents' => $carryingReduction, 'creditCents' => 0],
                        ['accountId' => $bankLedgerId, 'debitCents' => 0, 'creditCents' => $payment],
                    ];
                    $fxDifference = $payment - $carryingReduction;
                    if ($fxDifference > 0) $lines[] = ['accountId' => account_by_code($companyId, '6850'), 'debitCents' => $fxDifference, 'creditCents' => 0];
                    if ($fxDifference < 0) $lines[] = ['accountId' => account_by_code($companyId, '6850'), 'debitCents' => 0, 'creditCents' => abs($fxDifference)];
                } else {
                    $taxPortion = (int)round(($payment * (int)$bill['foreign_tax_cents']) / max(1, (int)$bill['foreign_total_cents']));
                    $categoryPortion = $payment - $taxPortion;
                    $decidedAccount = (string)$bill['category_account_id'];
                    $lines = [['accountId' => $decidedAccount, 'debitCents' => $categoryPortion, 'creditCents' => 0]];
                    if ($taxPortion > 0) {
                        $lines[] = ['accountId' => account_by_code($companyId, '1100'), 'debitCents' => $taxPortion, 'creditCents' => 0];
                    }
                    // R151: an itemized vendor invoice is recognized line by line.
                    if (function_exists('r151_bill_cash_lines') && ($itemized = r151_bill_cash_lines($companyId, $company, $bill, $payment, (string)$bill['number'])) !== null) $lines = $itemized;
                    $lines[] = ['accountId' => $bankLedgerId, 'debitCents' => 0, 'creditCents' => $payment];
                }
                $entryId = add_journal_entry($user, $companyId, (string)$transaction['transaction_date'], 'bank_transaction', $transactionId, 'Payment matched to bill ' . $bill['number'], $lines);
                db()->prepare("UPDATE bank_transactions SET decided_account_id = ?, tax_code = 'NO_TAX', suggestion_source = 'manual', status = 'posted', journal_entry_id = ? WHERE id = ? AND status = 'pending'")
                    ->execute([$decidedAccount, $entryId, $transactionId]);
                $newBalance = (int)$bill['balance_cents'] - $carryingReduction;
                $foreignReduction = $foreignPayment;
                db()->prepare("UPDATE bills SET balance_cents = ?, foreign_balance_cents = GREATEST(0, foreign_balance_cents - ?),
                    status = CASE WHEN ? = 0 THEN 'paid' ELSE 'open' END WHERE id = ? AND balance_cents >= ?")
                    ->execute([$newBalance, $foreignReduction, $newBalance, $billId, $carryingReduction]);
                record_bank_party_payment($user,$companyId,'vendor',$bill,$transaction,$bankLedgerId,$entryId,$payment,$carryingReduction,$foreignPayment);
                audit_event($user, $companyId, 'bill.payment_matched', 'bill', $billId, [
                    'transactionId' => $transactionId, 'amountCents' => $payment,
                    'accountingBasis' => (string)$company['accounting_basis'],
                ]);
                audit_event($user, $companyId, 'bank_transaction.posted', 'bank_transaction', $transactionId, ['billId' => $billId, 'accountId' => $decidedAccount]);
                $posted++;
                continue;
            }
            // R121: a sales tax remittance to (or refund from) the tax authority
            // settles the protected GST/HST or PST payable control account. It is
            // an explicit decision, never inferred from a chosen GL account, and
            // posts only Dr tax payable / Cr bank (or the reverse for a refund).
            $salesTaxSettlement=trim((string)($decision['salesTaxSettlement']??''));
            if($salesTaxSettlement!==''){
                if(!in_array($salesTaxSettlement,['gst_hst','pst','qst'],true))fail('Choose GST/HST, PST or QST for a sales tax remittance.',422,'sales_tax_settlement_invalid');
                $codesModeSettle=function_exists('tax_setup_mode')&&tax_setup_mode($company)==='codes';
                if(!$codesModeSettle&&$salesTaxSettlement==='gst_hst'&&!(bool)$company['tax_registered'])fail('This company is not registered for GST/HST.',422,'sales_tax_settlement_unregistered');
                if(!$codesModeSettle&&$salesTaxSettlement==='pst'&&!(bool)($company['pst_registered']??false))fail('This company is not registered for PST.',422,'sales_tax_settlement_unregistered');
                if($salesTaxSettlement==='qst'&&!$codesModeSettle)fail('QST remittances are available once the company uses tax codes.',422,'sales_tax_settlement_unregistered');
                if($amount===0)fail('A zero-value statement line cannot settle sales tax.',422,'sales_tax_settlement_zero');
                $settleAccounts=['gst_hst'=>['2100','1100','GST/HST'],'pst'=>['2110','1110','PST'],'qst'=>['2115','1115','QST']][$salesTaxSettlement];
                $taxAccountId=account_by_code($companyId,$settleAccounts[0]);
                $settled=abs($amount);$label=$settleAccounts[2];
                // R122: with a return period end, the input tax credits recorded to
                // that date are cleared too (Cr 1100/1110) and the payable account
                // takes the balancing amount, so a payment of collected tax less
                // ITCs settles both accounts.
                $itcCents=0;$itcAccountId=null;$periodEndRaw=trim((string)($decision['salesTaxPeriodEnd']??''));
                if($periodEndRaw!==''){
                    $periodEnd=safe_date($periodEndRaw,'Return period end');
                    if($periodEnd>(string)$transaction['transaction_date'])fail('The return period end must be on or before the bank transaction date.',422,'sales_tax_period_invalid');
                    if($salesTaxSettlement!=='pst'||$codesModeSettle||(bool)($company['pst_recoverable']??false)){
                        $itcAccountId=account_by_code($companyId,$settleAccounts[1]);
                        $itcStmt=db()->prepare("SELECT COALESCE(SUM(jl.debit_cents-jl.credit_cents),0) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id=? AND jl.account_id=? AND je.status='posted' AND je.entry_date<=?");
                        $itcStmt->execute([$companyId,$itcAccountId,$periodEnd]);$toDate=(int)$itcStmt->fetchColumn();$itcStmt->execute([$companyId,$itcAccountId,'9999-12-31']);$remaining=(int)$itcStmt->fetchColumn();$itcCents=max(0,min($toDate,$remaining)); // never clear credits a prior settlement already cleared
                    }
                }
                $balancing=-$amount+$itcCents; // debit to the payable account (negative means credit)
                $lines=[];
                if($amount<0)$lines[]=['accountId'=>$bankLedgerId,'debitCents'=>0,'creditCents'=>$settled];else $lines[]=['accountId'=>$bankLedgerId,'debitCents'=>$settled,'creditCents'=>0];
                if($itcCents>0)$lines[]=['accountId'=>$itcAccountId,'debitCents'=>0,'creditCents'=>$itcCents,'memo'=>'Input tax credits to '.$periodEnd];
                if($balancing>0)$lines[]=['accountId'=>$taxAccountId,'debitCents'=>$balancing,'creditCents'=>0,'memo'=>$label.($amount<0?' remittance':' return')];
                elseif($balancing<0)$lines[]=['accountId'=>$taxAccountId,'debitCents'=>0,'creditCents'=>-$balancing,'memo'=>$label.' refund'];
                $remarks=mb_substr(trim((string)($decision['remarks']??'')),0,500);$journalMemo=$remarks!==''?$remarks:(string)$transaction['description'];
                $entryId=add_journal_entry($user,$companyId,(string)$transaction['transaction_date'],'bank_transaction',$transactionId,$journalMemo,$lines);
                db()->prepare("UPDATE bank_transactions SET decided_account_id=?, remarks=?, tax_code='NO_TAX', suggestion_source='manual', status='posted', journal_entry_id=? WHERE id=? AND company_id=? AND status='pending'")
                    ->execute([$taxAccountId,$remarks,$entryId,$transactionId,$companyId]);
                audit_event($user,$companyId,'bank_transaction.posted','bank_transaction',$transactionId,['accountId'=>$taxAccountId,'salesTaxSettlement'=>$salesTaxSettlement,'amountCents'=>$amount,'remarks'=>$remarks]);
                $posted++;
                continue;
            }
            $selectedAccountId=trim((string)($decision['accountId']??''));
            if($selectedAccountId!==''){
                $selectedCapability=tegh_account_capability_resolve($companyId,$selectedAccountId,true);
                if(in_array((string)$selectedCapability['kind'],['customer_control','vendor_control'],true)){
                    tegh_account_capability_assert_context($selectedCapability,['partyId'=>$decision['partyId']??'']);
                    $partnerPayment=record_bank_open_party_payment($user,$company,$transaction,$selectedCapability,$decision);
                    audit_event($user,$companyId,'bank_transaction.posted','bank_transaction',$transactionId,['accountId'=>$selectedAccountId,'partnerPayment'=>$partnerPayment,'remarks'=>mb_substr(trim((string)($decision['remarks']??'')),0,500)]);
                    $posted++;
                    continue;
                }
                if((string)$selectedCapability['kind']==='financial_account')$decision['transferBankAccountId']=(string)$selectedCapability['financialAccount']['id'];
                elseif((string)$selectedCapability['kind']!=='ordinary_gl')tegh_account_capability_assert_context($selectedCapability,$decision);
            }
            $isTransfer=trim((string)($decision['transferBankAccountId']??''))!=='';
            $transfer=null;
            if($isTransfer){
                $transfer=tegh_bank_resolve_transfer($company,$transaction,$decision);
                $accountId=$transfer['counterpartyLedger'];$category=company_account($companyId,$accountId);
                $decision['taxCode']='NO_TAX';$decision['applyGstHst']=false;$decision['applyPst']=false;
            }else{
                $accountId=clean_text($decision['accountId']??'','Bookkeeping account',64);
                $category=tegh_bank_category($companyId,$accountId,$amount,($decision['allowContra']??false)===true);
            }
            $lines = [];
            $taxCode = 'NO_TAX';
            // R137: in tax-code mode the decision's tax code (or the company's home
            // region code when GST/PST was ticked) splits the statement amount.
            if (function_exists('tegh_tax_set_as_of')) tegh_tax_set_as_of((string)$transaction['transaction_date']); // Stage 5: tax rates of the document date
            $bankCode = function_exists('bank_decision_tax_code') ? bank_decision_tax_code($company, $decision) : null;
            if ($bankCode !== null && $amount > 0 && $category['account_type'] === 'income') {
                $total = $amount; $calc = tax_code_compute($bankCode, $amount, 'inclusive');
                $rows = []; tax_rows_add($rows, $bankCode, $calc['parts'], $calc['parts'], (int)$calc['net'], 'sales');
                $lines = array_merge([['accountId' => $bankLedgerId, 'debitCents' => $amount, 'creditCents' => 0, 'memo' => 'Statement deposit'], ['accountId' => (string)$category['id'], 'debitCents' => 0, 'creditCents' => (int)$calc['net'], 'memo' => 'Income net of collected sales tax']], tax_rows_sales_lines($companyId, array_values($rows)));
                $taxCode = mb_substr('CODE:' . $bankCode['code'], 0, 30);
            } elseif ($bankCode !== null && $amount < 0 && in_array($category['account_type'], ['expense','asset'], true)) {
                $bankCode = tax_code_for_purchases($company, $bankCode);
                $total = abs($amount); $calc = tax_code_compute($bankCode, $total, 'inclusive');
                $rows = []; tax_rows_add($rows, $bankCode, $calc['parts'], $calc['parts'], (int)$calc['net'], 'purchase');
                $purchase = tax_rows_purchase_lines($companyId, array_values($rows));
                $lines = array_merge([['accountId' => (string)$category['id'], 'debitCents' => (int)$calc['net'] + $purchase['costCents'], 'creditCents' => 0, 'memo' => $purchase['costCents'] > 0 ? 'Expense net + non-recoverable tax' : 'Expense net']], $purchase['lines'], [['accountId' => $bankLedgerId, 'debitCents' => 0, 'creditCents' => $total]]);
                $taxCode = mb_substr('CODE:' . $bankCode['code'], 0, 30);
            } elseif ($amount > 0) {
                if (!in_array($category['account_type'], ['income','equity','liability','asset'], true) && ($decision['allowContra']??false)!==true) fail('Money-in requires an income, equity, liability, or transfer account.');
                $total = $amount;
                $applyGstHst = !empty($decision['applyGstHst']) && (bool)$company['tax_registered'] && $category['account_type'] === 'income';
                $applyPst = !empty($decision['applyPst']) && (bool)($company['pst_registered'] ?? false) && $category['account_type'] === 'income';
                if ($applyGstHst || $applyPst) {
                    // Guided bookkeeping treats an imported deposit as the gross
                    // bank amount. Extract collected sales taxes so the income
                    // account receives net revenue while the bank still agrees
                    // exactly to the uploaded statement.
                    $parts = calculate_tax_components(
                        $total,
                        'inclusive',
                        $applyGstHst ? (int)$company['tax_rate_bps'] : 0,
                        $applyPst ? company_pst_rate_mpct($company) : 0
                    );
                    $gstHst = (int)$parts['gstHstCents'];
                    $pst = (int)$parts['pstCents'];
                    $taxCode = $gstHst > 0 && $pst > 0 ? 'GST_HST_PST' : ($gstHst > 0 ? 'GST_HST' : ($pst > 0 ? 'PST' : 'NO_TAX'));
                    $lines[] = ['accountId' => $bankLedgerId, 'debitCents' => $total, 'creditCents' => 0, 'memo' => 'Statement deposit'];
                    $lines[] = ['accountId' => (string)$category['id'], 'debitCents' => 0, 'creditCents' => (int)$parts['netCents'], 'memo' => 'Income net of collected sales tax'];
                    if ($gstHst > 0) $lines[] = ['accountId' => account_by_code($companyId, '2100'), 'debitCents' => 0, 'creditCents' => $gstHst, 'memo' => 'GST/HST collected'];
                    if ($pst > 0) $lines[] = ['accountId' => account_by_code($companyId, '2110'), 'debitCents' => 0, 'creditCents' => $pst, 'memo' => 'PST collected'];
                } else {
                    $lines = [
                        ['accountId' => $bankLedgerId, 'debitCents' => $amount, 'creditCents' => 0],
                        ['accountId' => (string)$category['id'], 'debitCents' => 0, 'creditCents' => $amount],
                    ];
                }
            } else {
                if (!in_array($category['account_type'], ['expense','asset','equity','liability'], true) && ($decision['allowContra']??false)!==true) fail('Money-out requires an expense, asset, equity, liability, or transfer account.');
                $total = abs($amount);
                $legacyTaxRequested = in_array((string)($decision['taxCode'] ?? ''), ['GST_HST','HST13'], true);
                $applyGstHst = ($legacyTaxRequested || !empty($decision['applyGstHst'])) && (bool)$company['tax_registered'] && in_array($category['account_type'], ['expense','asset'], true);
                $applyPst = !empty($decision['applyPst']) && (bool)($company['pst_registered'] ?? false) && in_array($category['account_type'], ['expense','asset'], true);
                $parts = calculate_tax_components(
                    $total,
                    ($applyGstHst || $applyPst) ? 'inclusive' : 'none',
                    $applyGstHst ? (int)$company['tax_rate_bps'] : 0,
                    $applyPst ? company_pst_rate_mpct($company) : 0
                );
                $gstHst = (int)$parts['gstHstCents'];
                $pst = (int)$parts['pstCents'];
                $pstRecoverable = (bool)($company['pst_recoverable'] ?? false);
                $categoryDebit = (int)$parts['netCents'] + ($pstRecoverable ? 0 : $pst);
                $taxCode = $gstHst > 0 && $pst > 0 ? 'GST_HST_PST' : ($gstHst > 0 ? 'GST_HST' : ($pst > 0 ? 'PST' : 'NO_TAX'));
                $lines[] = ['accountId' => (string)$category['id'], 'debitCents' => $categoryDebit, 'creditCents' => 0, 'memo' => $pst > 0 && !$pstRecoverable ? 'Expense net + non-recoverable PST' : 'Expense net'];
                if ($gstHst > 0) $lines[] = ['accountId' => account_by_code($companyId, '1100'), 'debitCents' => $gstHst, 'creditCents' => 0, 'memo' => 'GST/HST recoverable'];
                if ($pst > 0 && $pstRecoverable) $lines[] = ['accountId' => account_by_code($companyId, '1110'), 'debitCents' => $pst, 'creditCents' => 0, 'memo' => 'PST recoverable'];
                $lines[] = ['accountId' => $bankLedgerId, 'debitCents' => 0, 'creditCents' => $total];
            }
            $remarks=mb_substr(trim((string)($decision['remarks']??'')),0,500);$journalMemo=$remarks!==''?$remarks:(string)$transaction['description'];
            $entryId = add_journal_entry($user, $companyId, (string)$transaction['transaction_date'], 'bank_transaction', $transactionId, $journalMemo, $lines);
            if($isTransfer)$transfer=tegh_interbank_record_first_leg($user,$company,$transaction,$decision,$transfer,$entryId);
            db()->prepare("UPDATE bank_transactions SET decided_account_id = ?, remarks=?, tax_code = ?, suggestion_source = 'manual', status = 'posted', journal_entry_id = ? WHERE id = ? AND company_id=? AND status = 'pending'")
                ->execute([$category['id'],$remarks,$taxCode,$entryId,$transactionId,$companyId]);
            if (!$isTransfer && !(bool)$category['is_control'] && empty($decision['allowContra'])) {
                $merchant = normalize_merchant((string)$transaction['description']);
                if ($merchant !== '') {
                    db()->prepare("INSERT INTO category_rules (id, company_id, merchant_pattern, account_id, tax_code, use_count) VALUES (?, ?, ?, ?, ?, 1)
                        ON DUPLICATE KEY UPDATE account_id = VALUES(account_id), tax_code = VALUES(tax_code), use_count = use_count + 1")
                        ->execute([new_id('rule'), $companyId, $merchant, $category['id'], $taxCode]);
                }
            }
            audit_event($user, $companyId, 'bank_transaction.posted', 'bank_transaction', $transactionId, ['accountId' => $category['id'], 'taxCode' => $taxCode, 'transfer'=>$transfer, 'remarks'=>$remarks, 'contraAcknowledged'=>($decision['allowContra']??false)===true]);
            $posted++;
        }
        if ($source === 'ask_tegh' && function_exists('tegh_ai_verify_bank_post')) {
            $verification=tegh_ai_verify_bank_post($company,array_keys($seen));
            if(empty($verification['ok'])) throw new RuntimeException('Ask Tegh post-verification failed; the posting transaction was rolled back.');
        }
        if ($manageTransaction) db()->commit();
    } catch (Throwable $error) {
        if ($manageTransaction && db()->inTransaction()) db()->rollBack();
        throw $error;
    }
    return $posted;
}

/** Normalize legacy persisted tax labels to the canonical posting outcome. */
function bank_transaction_canonical_tax_code(string $taxCode): string
{
    return $taxCode === 'HST13' ? 'GST_HST' : $taxCode;
}

/**
 * Resolve the tax code that the posting service would actually persist for a
 * direct-GL decision. This mirrors the company registration, account-type,
 * configured-rate, and cent-rounding rules in the posting branch above.
 */
function bank_transaction_effective_tax_code(array $company,array $decision,int $amount,string $accountType): string
{
    // R137: in tax-code mode the persisted label mirrors the posting branch (CODE:<code> or NO_TAX).
    if(function_exists('bank_decision_tax_code')&&function_exists('tax_setup_mode')&&tax_setup_mode($company)==='codes'){
        $code=bank_decision_tax_code($company,$decision);
        $eligible=$amount>0?$accountType==='income':in_array($accountType,['expense','asset'],true);
        if($code===null||!$eligible)return 'NO_TAX';
        $calc=tax_code_compute($code,abs($amount),'inclusive');
        return (int)$calc['tax']>0?mb_substr('CODE:'.$code['code'],0,30):'NO_TAX';
    }
    $gstHstRate=0;$pstRate=0;
    if($amount>0){
        $gstRequested=!empty($decision['applyGstHst'])&&(bool)$company['tax_registered']&&$accountType==='income';
        $pstRequested=!empty($decision['applyPst'])&&(bool)($company['pst_registered']??false)&&$accountType==='income';
    }else{
        $taxCode=(string)($decision['taxCode']??'');
        $legacyGstRequested=in_array($taxCode,['GST_HST','HST13'],true);
        $taxEligible=in_array($accountType,['expense','asset'],true);
        $gstRequested=($legacyGstRequested||!empty($decision['applyGstHst']))&&(bool)$company['tax_registered']&&$taxEligible;
        $pstRequested=!empty($decision['applyPst'])&&(bool)($company['pst_registered']??false)&&$taxEligible;
    }
    if($gstRequested)$gstHstRate=(int)$company['tax_rate_bps'];
    if($pstRequested)$pstRate=company_pst_rate_mpct($company);
    $parts=calculate_tax_components(abs($amount),($gstHstRate||$pstRate)?'inclusive':'none',$gstHstRate,$pstRate);
    $gstHst=(int)$parts['gstHstCents'];$pst=(int)$parts['pstCents'];
    return $gstHst>0&&$pst>0?'GST_HST_PST':($gstHst>0?'GST_HST':($pst>0?'PST':'NO_TAX'));
}

/**
 * Return an idempotent success record when a bank transaction was already
 * posted using the same effective user decision. A different decision is a
 * conflict: retries may recover a lost response, but they may never silently
 * change the accounting treatment of a committed bank line.
 *
 * @return array<string,mixed>|null Null means the row is still pending.
 */
function bank_transaction_existing_post_result(array $company, array $decision): ?array
{
    $companyId=(string)$company['id'];
    $transactionId=clean_text($decision['id']??'','Transaction',64);
    $stmt=db()->prepare("SELECT bt.id,bt.status,bt.amount_cents,bt.bank_account_id,bt.currency,bt.decided_account_id,bt.journal_entry_id,bt.tax_code,
      a.account_type decided_account_type,je.source_type bank_journal_source_type,linked.id linked_payment_id
      FROM bank_transactions bt
      LEFT JOIN accounts a ON a.id=bt.decided_account_id AND a.company_id=bt.company_id
      LEFT JOIN journal_entries je ON je.id=bt.journal_entry_id AND je.company_id=bt.company_id
      LEFT JOIN party_payments linked ON linked.bank_transaction_id=bt.id AND linked.company_id=bt.company_id
      WHERE bt.id=? AND bt.company_id=? LIMIT 1");
    $stmt->execute([$transactionId,$companyId]);$transaction=$stmt->fetch();
    if(!$transaction)fail('A selected transaction is no longer available for posting.',409,'transaction_unavailable');
    if((string)$transaction['status']==='pending')return null;
    if((string)$transaction['status']!=='posted')fail('This bank transaction is not available for posting.',409,'transaction_unavailable');

    $paymentId=trim((string)($decision['paymentId']??''));
    $invoiceId=trim((string)($decision['invoiceId']??''));
    $billId=trim((string)($decision['billId']??''));
    $accountId=trim((string)($decision['accountId']??''));
    if(trim((string)($decision['transferBankAccountId']??''))!==''){
        $q=db()->prepare('SELECT ledger_account_id FROM bank_accounts WHERE company_id=? AND id=? AND id<>?');$q->execute([$companyId,(string)$decision['transferBankAccountId'],(string)$transaction['bank_account_id']]);$ledger=$q->fetchColumn();
        if($ledger===false)fail('The recorded transfer decision does not match this company.',409,'bank_post_decision_conflict');
        $accountId=(string)$ledger;$decision['taxCode']='NO_TAX';$decision['applyGstHst']=false;$decision['applyPst']=false;
    }
    $matches=false;$kind='';
    // A direct GL post has no linked party-payment source. A direct document
    // match creates its bank journal under bank_transaction; matching a payment
    // that was posted earlier retains that payment journal (or bank_payment_match).
    $linkedPaymentId=(string)($transaction['linked_payment_id']??'');
    $journalSource=(string)($transaction['bank_journal_source_type']??'');
    $storedKind=$linkedPaymentId===''?'gl':($journalSource==='bank_transaction'?'document':(in_array($journalSource,['customer_payment','vendor_payment','bank_payment_match'],true)?'payment':'unknown'));

    if($paymentId!==''){
        $q=db()->prepare("SELECT id FROM party_payments WHERE id=? AND company_id=? AND bank_transaction_id=? AND status='posted' LIMIT 1");
        $q->execute([$paymentId,$companyId,$transactionId]);$matches=$storedKind==='payment'&&$q->fetchColumn()!==false;$kind='payment';
    }elseif($invoiceId!==''||$billId!==''){
        $documentId=$invoiceId!==''?$invoiceId:$billId;$type=$invoiceId!==''?'customer':'vendor';
        $q=db()->prepare("SELECT id FROM party_payments WHERE company_id=? AND bank_transaction_id=? AND document_id=? AND payment_type=? AND status='posted' LIMIT 1");
        $q->execute([$companyId,$transactionId,$documentId,$type]);$matches=$storedKind==='document'&&$q->fetchColumn()!==false;$kind=$type.'_document';
    }elseif($accountId!==''){
        $matches=$storedKind==='gl'&&(string)($transaction['decided_account_id']??'')===$accountId;
        if($matches){
            $requestedTax=bank_transaction_effective_tax_code($company,$decision,(int)$transaction['amount_cents'],(string)($transaction['decided_account_type']??''));
            $existingTax=bank_transaction_canonical_tax_code((string)($transaction['tax_code']??'NO_TAX'));
            $matches=$requestedTax===$existingTax;
        }
        $kind='gl';
    }
    if(!$matches){
        fail('This bank transaction was already posted with a different bookkeeping decision. Open the posted transaction instead of posting it again.',409,'bank_post_decision_conflict');
    }
    return [
        'id'=>$transactionId,'status'=>'already_posted','kind'=>$kind,
        'journalEntryId'=>$transaction['journal_entry_id']!==null?(string)$transaction['journal_entry_id']:null,
        'accountId'=>$transaction['decided_account_id']!==null?(string)$transaction['decided_account_id']:null,
        'idempotent'=>true,
    ];
}

function handle_bank_transaction_post(): never
{
    require_method('POST');
    require_csrf();
    $user = require_user();
    $company = require_company($user);
    require_company_role($company, 'owner', 'bookkeeper');
    $input = request_json();
    $decisions = $input['decisions'] ?? null;
    if (!is_array($decisions) || count($decisions) < 1 || count($decisions) > 100) fail('Select between 1 and 100 transactions.');

    $seen=[];$pending=[];$results=[];$already=0;
    foreach($decisions as $decision){
        if(!is_array($decision))fail('A transaction decision is invalid.');
        $id=clean_text($decision['id']??'','Transaction',64);
        if(isset($seen[$id]))fail('The same transaction was selected more than once.');
        $seen[$id]=true;
        $existing=bank_transaction_existing_post_result($company,$decision);
        if($existing!==null){$results[]=$existing;$already++;}else{$pending[]=$decision;}
    }
    $posted=0;
    if($pending){
        $posted=bank_transaction_post_service($user,$company,$pending);
        foreach($pending as $decision){
            $id=(string)$decision['id'];
            $stmt=db()->prepare("SELECT journal_entry_id,decided_account_id FROM bank_transactions WHERE id=? AND company_id=? AND status='posted' LIMIT 1");
            $stmt->execute([$id,(string)$company['id']]);$row=$stmt->fetch();
            $results[]=['id'=>$id,'status'=>'posted','journalEntryId'=>$row&&$row['journal_entry_id']!==null?(string)$row['journal_entry_id']:null,'accountId'=>$row&&$row['decided_account_id']!==null?(string)$row['decided_account_id']:null,'idempotent'=>false];
        }
    }
    json_response(['posted'=>$posted,'alreadyPosted'=>$already,'failed'=>0,'results'=>$results]);
}

/**
 * Build one audit-safe reclassification journal for a bank line that was
 * previously posted to a non-control GL account. The original bank posting is
 * retained. Only its non-bank side is reversed and replaced, so the bank
 * balance is not posted twice and the correction has zero net bank impact.
 *
 * @param array<int,array{accountId:string,debitCents:int,creditCents:int,memo?:string}> $replacementLines
 * @return array<int,array{accountId:string,debitCents:int,creditCents:int,memo:string}>
 */
function bank_reassignment_lines(string $companyId, array $transaction, string $bankLedgerId, array $replacementLines): array
{
    $entryId = (string)($transaction['journal_entry_id'] ?? '');
    if ($entryId === '') fail('The posted bank transaction has no General Ledger entry to correct.', 409, 'bank_reassignment_journal_missing');
    $stmt = db()->prepare("SELECT je.source_type,je.source_id,jl.account_id,jl.debit_cents,jl.credit_cents,jl.memo
        FROM journal_entries je JOIN journal_lines jl ON jl.journal_entry_id=je.id
        WHERE je.id=? AND je.company_id=? AND je.status='posted' ORDER BY jl.id");
    $stmt->execute([$entryId,$companyId]);
    $rows = $stmt->fetchAll();
    if (count($rows) < 2 || (string)$rows[0]['source_type'] !== 'bank_transaction'
        || (string)$rows[0]['source_id'] !== (string)$transaction['id']) {
        fail('Only a bank statement line posted directly to the General Ledger can be reassigned.', 409, 'bank_reassignment_not_direct_gl');
    }

    $net = [];
    $bankImpact = 0;
    foreach ($rows as $row) {
        $accountId = (string)$row['account_id'];
        $debit = (int)$row['debit_cents'];
        $credit = (int)$row['credit_cents'];
        if ($accountId === $bankLedgerId) {
            $bankImpact += $debit - $credit;
            continue;
        }
        // Reverse the former non-bank classification.
        $net[$accountId] = ($net[$accountId] ?? 0) + $credit - $debit;
    }
    if ($bankImpact !== (int)$transaction['amount_cents']) {
        fail('The original bank journal does not agree with the imported transaction amount.', 409, 'bank_reassignment_amount_mismatch');
    }
    foreach ($replacementLines as $line) {
        $accountId = (string)($line['accountId'] ?? '');
        if ($accountId === '' || $accountId === $bankLedgerId) continue;
        $net[$accountId] = ($net[$accountId] ?? 0) + (int)($line['debitCents'] ?? 0) - (int)($line['creditCents'] ?? 0);
    }

    $lines = [];
    foreach ($net as $accountId => $signed) {
        if ($signed === 0) continue;
        $lines[] = [
            'accountId' => (string)$accountId,
            'debitCents' => $signed > 0 ? $signed : 0,
            'creditCents' => $signed < 0 ? abs($signed) : 0,
            'memo' => 'Reclassify posted bank statement transaction',
        ];
    }
    // An empty set means the original non-control GL classification already
    // equals the cash-basis document posting. The document may still be linked
    // without creating a duplicate or zero-value journal.
    return $lines;
}

/**
 * Assign a bank statement transaction that was already posted to a generic GL
 * account to an open customer invoice or vendor bill. The original posting is
 * never deleted. A separate zero-bank-impact correction journal and a linked
 * party-payment record preserve the complete audit trail.
 */
function handle_bank_transaction_reassign(): never
{
    require_method('POST');
    require_csrf();
    $user = require_user();
    $company = require_company($user);
    require_company_role($company, 'owner', 'bookkeeper');
    $companyId = (string)$company['id'];
    $input = request_json();
    $transactionId = clean_text($input['id'] ?? '', 'Transaction', 64);
    $invoiceId = trim((string)($input['invoiceId'] ?? ''));
    $billId = trim((string)($input['billId'] ?? ''));
    if (($invoiceId === '') === ($billId === '')) fail('Choose exactly one open invoice or vendor bill.');

    db()->beginTransaction();
    try {
        $stmt = db()->prepare("SELECT bt.*,ba.ledger_account_id,decided.name AS decided_account_name,
            decided.is_control AS decided_account_is_control
            FROM bank_transactions bt JOIN bank_accounts ba ON ba.id=bt.bank_account_id
            LEFT JOIN accounts decided ON decided.id=bt.decided_account_id
            WHERE bt.id=? AND bt.company_id=? AND bt.status='posted' FOR UPDATE");
        $stmt->execute([$transactionId,$companyId]);
        $transaction = $stmt->fetch();
        if (!$transaction) fail('Choose an available posted bank transaction.', 409, 'posted_bank_transaction_unavailable');
        if ($transaction['journal_entry_id'] === null || (bool)$transaction['decided_account_is_control']) {
            fail('Only a bank transaction posted directly to a non-control GL account can be reassigned.', 409, 'bank_reassignment_not_direct_gl');
        }
        $linked = db()->prepare("SELECT id FROM party_payments WHERE company_id=? AND bank_transaction_id=? AND status='posted' LIMIT 1 FOR UPDATE");
        $linked->execute([$companyId,$transactionId]);
        if ($linked->fetchColumn() !== false) fail('This bank transaction is already assigned to a customer or vendor payment.', 409, 'bank_reassignment_already_matched');

        $amount = (int)$transaction['amount_cents'];
        $bankLedgerId = (string)$transaction['ledger_account_id'];
        $oldAccountId = $transaction['decided_account_id'] !== null ? (string)$transaction['decided_account_id'] : null;
        $correctionEntryId = null;
        $paymentJournalEntryId = (string)$transaction['journal_entry_id'];
        $paymentId = null;
        $documentNumber = '';
        $paymentType = '';
        $decidedAccount = '';

        if ($invoiceId !== '') {
            if ($amount <= 0) fail('Only money-in transactions can be assigned to a customer invoice.');
            $invoiceId = clean_text($invoiceId, 'Invoice', 64);
            $invoiceStmt = db()->prepare("SELECT i.id,i.customer_id,c.name AS party_name,i.number,i.issue_date,i.balance_cents,
                i.currency,i.foreign_tax_cents,i.foreign_total_cents,i.foreign_balance_cents,i.exchange_rate_micros,i.is_opening_document
                FROM invoices i JOIN customers c ON c.id=i.customer_id
                WHERE i.id=? AND i.company_id=? AND i.status='sent' FOR UPDATE");
            $invoiceStmt->execute([$invoiceId,$companyId]);
            $invoice = $invoiceStmt->fetch();
            if (!$invoice || (int)$invoice['balance_cents'] <= 0) fail('Choose an open issued invoice for this payment.');
            if ((string)$invoice['currency'] !== (string)$transaction['currency']) fail('The bank transaction and invoice currencies must match.');
            $foreignPayment = (int)$transaction['foreign_amount_cents'];
            if ($foreignPayment <= 0 || $foreignPayment > (int)$invoice['foreign_balance_cents']) fail('The payment exceeds the remaining invoice amount in its transaction currency.');
            $carryingReduction = $foreignPayment === (int)$invoice['foreign_balance_cents']
                ? (int)$invoice['balance_cents']
                : min((int)$invoice['balance_cents'], convert_to_base_cents($foreignPayment, (int)$invoice['exchange_rate_micros']));
            if (!empty($invoice['is_opening_document']) || (string)$company['accounting_basis'] === 'accrual') {
                $decidedAccount = account_by_code($companyId, '1200');
                $replacement = [
                    ['accountId'=>$bankLedgerId,'debitCents'=>$amount,'creditCents'=>0],
                    ['accountId'=>$decidedAccount,'debitCents'=>0,'creditCents'=>$carryingReduction],
                ];
                $fxDifference = $amount - $carryingReduction;
                if ($fxDifference > 0) $replacement[]=['accountId'=>account_by_code($companyId,'6850'),'debitCents'=>0,'creditCents'=>$fxDifference];
                if ($fxDifference < 0) $replacement[]=['accountId'=>account_by_code($companyId,'6850'),'debitCents'=>abs($fxDifference),'creditCents'=>0];
            } else {
                $taxPortion = (int)round(($amount * (int)$invoice['foreign_tax_cents']) / max(1,(int)$invoice['foreign_total_cents']));
                $revenuePortion = $amount - $taxPortion;
                $decidedAccount = account_by_code($companyId, '4000');
                $replacement = [
                    ['accountId'=>$bankLedgerId,'debitCents'=>$amount,'creditCents'=>0],
                    ['accountId'=>$decidedAccount,'debitCents'=>0,'creditCents'=>$revenuePortion],
                ];
                foreach(invoice_tax_recognition_lines($companyId,$invoice,$taxPortion) as $taxLine)$replacement[]=$taxLine;
            }
            $correctionLines = bank_reassignment_lines($companyId,$transaction,$bankLedgerId,$replacement);
            if (count($correctionLines) >= 2) {
                $correctionEntryId = add_journal_entry($user,$companyId,(string)$transaction['transaction_date'],
                    'bank_document_reassignment',$transactionId,'Reassign posted bank transaction to invoice '.$invoice['number'],
                    $correctionLines);
                $paymentJournalEntryId = $correctionEntryId;
            }
            $newBalance = (int)$invoice['balance_cents'] - $carryingReduction;
            db()->prepare("UPDATE invoices SET balance_cents=?,foreign_balance_cents=GREATEST(0,foreign_balance_cents-?),
                status=CASE WHEN ?=0 THEN 'paid' ELSE 'sent' END WHERE id=? AND balance_cents>=?")
                ->execute([$newBalance,$foreignPayment,$newBalance,$invoiceId,$carryingReduction]);
            $paymentId = record_bank_party_payment($user,$companyId,'customer',$invoice,$transaction,$bankLedgerId,
                $paymentJournalEntryId,$amount,$carryingReduction,$foreignPayment);
            $documentNumber = (string)$invoice['number'];
            $paymentType = 'customer';
            audit_event($user,$companyId,'invoice.payment_reassigned_from_gl','invoice',$invoiceId,[
                'transactionId'=>$transactionId,'paymentId'=>$paymentId,'correctionJournalEntryId'=>$correctionEntryId,'amountCents'=>$amount,
            ]);
        } else {
            if ($amount >= 0) fail('Only money-out transactions can be assigned to a vendor bill.');
            $billId = clean_text($billId, 'Vendor bill', 64);
            $payment = abs($amount);
            $billStmt = db()->prepare("SELECT b.id,b.vendor_id,v.name AS party_name,b.number,b.bill_date,b.category_account_id,b.balance_cents,
                b.currency,b.foreign_tax_cents,b.foreign_total_cents,b.foreign_balance_cents,b.exchange_rate_micros,b.is_opening_document
                FROM bills b JOIN vendors v ON v.id=b.vendor_id
                WHERE b.id=? AND b.company_id=? AND b.status='open' FOR UPDATE");
            $billStmt->execute([$billId,$companyId]);
            $bill = $billStmt->fetch();
            if (!$bill || (int)$bill['balance_cents'] <= 0) fail('Choose an open vendor bill for this payment.');
            if ((string)$bill['currency'] !== (string)$transaction['currency']) fail('The bank transaction and vendor bill currencies must match.');
            $foreignPayment = abs((int)$transaction['foreign_amount_cents']);
            if ($foreignPayment <= 0 || $foreignPayment > (int)$bill['foreign_balance_cents']) fail('The payment exceeds the remaining vendor bill amount in its transaction currency.');
            $carryingReduction = $foreignPayment === (int)$bill['foreign_balance_cents']
                ? (int)$bill['balance_cents']
                : min((int)$bill['balance_cents'], convert_to_base_cents($foreignPayment, (int)$bill['exchange_rate_micros']));
            if (!empty($bill['is_opening_document']) || (string)$company['accounting_basis'] === 'accrual') {
                $decidedAccount = account_by_code($companyId,'2050');
                $replacement = [
                    ['accountId'=>$decidedAccount,'debitCents'=>$carryingReduction,'creditCents'=>0],
                    ['accountId'=>$bankLedgerId,'debitCents'=>0,'creditCents'=>$payment],
                ];
                $fxDifference = $payment - $carryingReduction;
                if ($fxDifference > 0) $replacement[]=['accountId'=>account_by_code($companyId,'6850'),'debitCents'=>$fxDifference,'creditCents'=>0];
                if ($fxDifference < 0) $replacement[]=['accountId'=>account_by_code($companyId,'6850'),'debitCents'=>0,'creditCents'=>abs($fxDifference)];
            } else {
                $taxPortion = (int)round(($payment * (int)$bill['foreign_tax_cents']) / max(1,(int)$bill['foreign_total_cents']));
                $categoryPortion = $payment - $taxPortion;
                $decidedAccount = (string)$bill['category_account_id'];
                $replacement = [['accountId'=>$decidedAccount,'debitCents'=>$categoryPortion,'creditCents'=>0]];
                if ($taxPortion > 0) $replacement[]=['accountId'=>account_by_code($companyId,'1100'),'debitCents'=>$taxPortion,'creditCents'=>0];
                if (function_exists('r151_bill_cash_lines') && ($itemized = r151_bill_cash_lines($companyId, $company, $bill, $payment, (string)$bill['number'])) !== null) $replacement = $itemized;
                $replacement[]=['accountId'=>$bankLedgerId,'debitCents'=>0,'creditCents'=>$payment];
            }
            $correctionLines = bank_reassignment_lines($companyId,$transaction,$bankLedgerId,$replacement);
            if (count($correctionLines) >= 2) {
                $correctionEntryId = add_journal_entry($user,$companyId,(string)$transaction['transaction_date'],
                    'bank_document_reassignment',$transactionId,'Reassign posted bank transaction to bill '.$bill['number'],
                    $correctionLines);
                $paymentJournalEntryId = $correctionEntryId;
            }
            $newBalance = (int)$bill['balance_cents'] - $carryingReduction;
            db()->prepare("UPDATE bills SET balance_cents=?,foreign_balance_cents=GREATEST(0,foreign_balance_cents-?),
                status=CASE WHEN ?=0 THEN 'paid' ELSE 'open' END WHERE id=? AND balance_cents>=?")
                ->execute([$newBalance,$foreignPayment,$newBalance,$billId,$carryingReduction]);
            $paymentId = record_bank_party_payment($user,$companyId,'vendor',$bill,$transaction,$bankLedgerId,
                $paymentJournalEntryId,$payment,$carryingReduction,$foreignPayment);
            $documentNumber = (string)$bill['number'];
            $paymentType = 'vendor';
            audit_event($user,$companyId,'bill.payment_reassigned_from_gl','bill',$billId,[
                'transactionId'=>$transactionId,'paymentId'=>$paymentId,'correctionJournalEntryId'=>$correctionEntryId,'amountCents'=>$payment,
            ]);
        }

        db()->prepare("UPDATE bank_transactions SET decided_account_id=?,tax_code='NO_TAX',suggestion_source='manual'
            WHERE id=? AND company_id=? AND status='posted'")->execute([$decidedAccount,$transactionId,$companyId]);
        audit_event($user,$companyId,'bank_transaction.reassigned_from_gl','bank_transaction',$transactionId,[
            'paymentType'=>$paymentType,'paymentId'=>$paymentId,'documentNumber'=>$documentNumber,
            'oldAccountId'=>$oldAccountId,'newAccountId'=>$decidedAccount,'originalJournalEntryId'=>(string)$transaction['journal_entry_id'],
            'correctionJournalEntryId'=>$correctionEntryId,
        ]);
        db()->commit();
    } catch (Throwable $error) {
        if (db()->inTransaction()) db()->rollBack();
        throw $error;
    }
    json_response(['reassigned'=>true,'transactionId'=>$transactionId,'paymentId'=>$paymentId,
        'paymentType'=>$paymentType,'documentNumber'=>$documentNumber,'correctionJournalEntryId'=>$correctionEntryId]);
}

/** @return array<int,string> */
function requested_bank_transaction_ids(array $input): array
{
    // `ids` is the canonical contract. Keep accepting the v2.4.6 browser's
    // legacy `transactionIds` key so an already-cached portal cannot turn a
    // safe delete/exclude/restore request into a misleading validation 400.
    $source = $input['ids'] ?? ($input['transactionIds'] ?? null);
    if (!is_array($source) || count($source) < 1 || count($source) > 100) {
        fail('Select between 1 and 100 transactions.');
    }
    $ids = [];
    foreach ($source as $value) {
        $id = clean_text($value, 'Transaction', 64);
        if (isset($ids[$id])) fail('The same transaction was selected more than once.');
        $ids[$id] = true;
    }
    return array_keys($ids);
}

/** Shared validated bulk-categorisation service used by the manual UI and Ask Tegh. */
function bank_transaction_categorize_service(array $user, array $company, array $ids, string $accountId, ?bool $taxRequested = false, string $source = 'manual'): array
{
    require_company_permission($company, 'banking.match');
    $companyId=(string)$company['id'];
    if(count($ids)<1 || count($ids)>100) fail('Select between 1 and 100 transactions.');
    $category=company_account($companyId,$accountId);
    if(!$category) fail('Bulk categorisation requires an active non-control bookkeeping account.');
    $ids=array_values(array_unique(array_map(static fn($v):string=>clean_text($v,'Transaction',64),$ids)));
    $placeholders=implode(',',array_fill(0,count($ids),'?'));
    db()->beginTransaction();
    try{
        $stmt=db()->prepare("SELECT id,amount_cents,status,tax_code,transaction_date FROM bank_transactions WHERE company_id=? AND id IN ($placeholders) FOR UPDATE");
        $stmt->execute(array_merge([$companyId],$ids));$rows=$stmt->fetchAll();
        if(count($rows)!==count($ids)) fail('One or more selected transactions are unavailable.',409,'transaction_unavailable');
        foreach($rows as $row){
            if((string)$row['status']!=='pending') fail('Only pending transactions can be categorised.',409,'transaction_status_conflict');
            $amount=(int)$row['amount_cents'];
            tegh_bank_category($companyId,$accountId,$amount,false);
            assert_period_open($companyId,(string)($row['transaction_date']??''));
            if($amount>0 && !in_array((string)$category['account_type'],['income','equity','liability','asset'],true)) fail('The selected category is not valid for every money-in transaction.');
            if($amount<0 && !in_array((string)$category['account_type'],['expense','asset','equity','liability'],true)) fail('The selected category is not valid for every money-out transaction.');
        }
        $allExpensePayments=(string)$category['account_type']==='expense' && count(array_filter($rows,static fn(array $row):bool=>(int)$row['amount_cents']<0))===count($rows);
        $taxCode=$taxRequested===null?'PRESERVED':($taxRequested && $allExpensePayments && (bool)$company['tax_registered']?'GST_HST':'NO_TAX');
        if($taxRequested===null){
            $update=db()->prepare("UPDATE bank_transactions SET decided_account_id=?,suggestion_source='manual',confidence=100,ai_explanation=NULL WHERE company_id=? AND status='pending' AND id IN ($placeholders)");
            $update->execute(array_merge([$accountId,$companyId],$ids));
        }else{
            $update=db()->prepare("UPDATE bank_transactions SET decided_account_id=?,tax_code=?,suggestion_source='manual',confidence=100,ai_explanation=NULL WHERE company_id=? AND status='pending' AND id IN ($placeholders)");
            $update->execute(array_merge([$accountId,$taxCode,$companyId],$ids));
        }
        audit_event($user,$companyId,'bank_transactions.bulk_categorized','bank_transaction_batch',hash('sha256',implode('|',$ids)),[
            'count'=>count($ids),'accountId'=>$accountId,'taxCode'=>$taxCode,'transactionIdsSha256'=>hash('sha256',implode('|',$ids)),
            'initiatedVia'=>$source==='ask_tegh'?'Ask Tegh':($source==='native_ai'?'Tegh Native Intelligence':'Manual UI'),
        ]);
        db()->commit();
    }catch(Throwable $error){if(db()->inTransaction())db()->rollBack();throw $error;}
    if(function_exists('tegh_ai_observe_bank_categorization'))tegh_ai_observe_bank_categorization($user,$company,$ids,$accountId,$source);
    return ['updated'=>count($ids),'accountId'=>$accountId,'taxCode'=>$taxCode];
}

function handle_bank_transaction_categorize(): never
{
    require_method('POST');require_csrf();$user=require_user();$company=require_company($user);require_company_role($company,'owner','bookkeeper');
    $input=request_json();$ids=requested_bank_transaction_ids($input);$accountId=clean_text($input['accountId']??'','Bookkeeping account',64);
    $taxRequested=in_array((string)($input['taxCode']??''),['GST_HST','HST13'],true);
    json_response(bank_transaction_categorize_service($user,$company,$ids,$accountId,$taxRequested));
}

/** Shared review-state service used by the manual Bank Review UI and Ask Tegh. */
function bank_transaction_review_state_service(array $user, array $company, array $ids, string $action = 'exclude', string $source = 'manual'): array
{
    require_company_permission($company, 'banking.match');
    if (!in_array($action, ['exclude','restore'], true)) fail('Bank review action is invalid.');
    if (count($ids) < 1 || count($ids) > 100) fail('Select between 1 and 100 transactions.');
    $companyId = (string)$company['id'];
    $fromStatus = $action === 'restore' ? 'excluded' : 'pending';
    $toStatus = $action === 'restore' ? 'pending' : 'excluded';
    $event = $action === 'restore' ? 'bank_transaction.restored' : 'bank_transaction.excluded';
    $placeholders = implode(',', array_fill(0, count($ids), '?'));
    db()->beginTransaction();
    try {
        $stmt = db()->prepare("SELECT id, transaction_date, description, amount_cents, status FROM bank_transactions WHERE company_id = ? AND id IN ($placeholders) FOR UPDATE");
        $stmt->execute(array_merge([$companyId], $ids));
        $rows = $stmt->fetchAll();
        if (count($rows) !== count($ids)) fail('One or more selected transactions are unavailable.', 409, 'transaction_unavailable');
        foreach ($rows as $row) {
            if ((string)$row['status'] !== $fromStatus) {
                $message = $action === 'restore'
                    ? 'Only transactions previously removed from review can be restored.'
                    : 'Only unposted pending transactions can be removed. Posted entries must retain their audit trail.';
                fail($message, 409, 'transaction_status_conflict');
            }
        }
        $update = db()->prepare("UPDATE bank_transactions SET status = ? WHERE company_id = ? AND status = ? AND id IN ($placeholders)");
        $update->execute(array_merge([$toStatus, $companyId, $fromStatus], $ids));
        if ($update->rowCount() !== count($ids)) throw new RuntimeException('A transaction changed while its review status was being updated.');
        if ($action === 'restore') {
            // R162: a voided posting stays voided; the line goes back to review without its old journal so it can be
            // posted again (bank_transaction_release_voided_posting). A link to a live journal is never cleared.
            $dead = db()->prepare("SELECT bt.id, bt.journal_entry_id FROM bank_transactions bt JOIN journal_entries j ON j.id=bt.journal_entry_id AND j.company_id=bt.company_id
                WHERE bt.company_id=? AND bt.status='pending' AND (j.voided_at IS NOT NULL OR j.status='reversed') AND bt.id IN ($placeholders)");
            $dead->execute(array_merge([$companyId], $ids));
            foreach ($dead->fetchAll() as $line) bank_transaction_release_voided_posting($companyId, (string)$line['id'], (string)$line['journal_entry_id']);
        }
        foreach ($rows as $row) {
            if (schema_table_exists('vouchers')) {
                if ($action === 'restore') {
                    db()->prepare("UPDATE vouchers SET status='draft',posted_by=NULL,posted_at=NULL WHERE company_id=? AND source_type='bank_transaction' AND source_id=? AND journal_entry_id IS NULL")
                        ->execute([$companyId,(string)$row['id']]);
                } elseif (function_exists('voucher_mark_void')) voucher_mark_void($user,$companyId,'bank_transaction',(string)$row['id']);
            }
            audit_event($user, $companyId, $event, 'bank_transaction', (string)$row['id'], [
                'transactionDate'=>(string)$row['transaction_date'],'description'=>(string)$row['description'],'amountCents'=>(int)$row['amount_cents'],
                'initiatedVia'=>$source === 'ask_tegh' ? 'Ask Tegh' : ($source === 'native_ai' ? 'Tegh Native Intelligence' : 'Manual UI'),
            ]);
        }
        db()->commit();
    } catch (Throwable $error) { if (db()->inTransaction()) db()->rollBack(); throw $error; }
    return ['updated'=>count($ids),'status'=>$toStatus];
}

function handle_bank_transaction_review_state(string $action): never
{
    require_method('POST'); require_csrf(); $user=require_user(); $company=require_company($user); require_company_role($company,'owner','bookkeeper');
    $ids=requested_bank_transaction_ids(request_json());
    json_response(bank_transaction_review_state_service($user,$company,$ids,$action));
}

/** Shared protected delete service used by the manual Bank Review UI and Ask Tegh. */
function bank_transaction_delete_service(array $user, array $company, array $ids, string $source = 'manual'): array
{
    require_company_permission($company, 'banking.match');
    if (count($ids) < 1 || count($ids) > 100) fail('Select between 1 and 100 transactions.');
    $companyId=(string)$company['id']; $placeholders=implode(',',array_fill(0,count($ids),'?'));
    db()->beginTransaction();
    try {
        $stmt=db()->prepare("SELECT id, transaction_date, description, amount_cents, status, journal_entry_id, import_batch_id FROM bank_transactions WHERE company_id = ? AND id IN ($placeholders) FOR UPDATE");
        $stmt->execute(array_merge([$companyId],$ids)); $rows=$stmt->fetchAll();
        if(count($rows)!==count($ids)) fail('One or more selected transactions are unavailable.',409,'transaction_unavailable');
        foreach($rows as $row) if(!in_array((string)$row['status'],['pending','excluded'],true) || $row['journal_entry_id']!==null)
            fail('Only unposted pending or excluded transactions can be permanently deleted. Posted entries must retain their audit trail.',409,'transaction_delete_blocked');
        // R186: a line linked to a customer invoice or vendor bill is never deleted.
        if(function_exists('r186_bank_line_document_link')) foreach($rows as $row) if(($link=r186_bank_line_document_link($companyId,(string)$row['id']))!==null) fail(r186_document_link_message($link,'deleted'),409,'bank_transaction_linked_document');
        $delete=db()->prepare("DELETE FROM bank_transactions WHERE company_id = ? AND journal_entry_id IS NULL AND status IN ('pending','excluded') AND id IN ($placeholders)");
        $delete->execute(array_merge([$companyId],$ids));
        if($delete->rowCount()!==count($ids)) throw new RuntimeException('A transaction changed while the selected transactions were being deleted.');
        foreach($rows as $row){
            if(function_exists('voucher_mark_void')) voucher_mark_void($user,$companyId,'bank_transaction',(string)$row['id']);
            audit_event($user,$companyId,'bank_transaction.deleted','bank_transaction',(string)$row['id'],[
                'transactionDate'=>(string)$row['transaction_date'],'description'=>(string)$row['description'],'amountCents'=>(int)$row['amount_cents'],
                'previousStatus'=>(string)$row['status'],'importBatchId'=>$row['import_batch_id']!==null?(string)$row['import_batch_id']:null,'postedEntryDeleted'=>false,
                'initiatedVia'=>$source === 'ask_tegh' ? 'Ask Tegh' : ($source === 'native_ai' ? 'Tegh Native Intelligence' : 'Manual UI'),
            ]);
        }
        db()->commit();
    }catch(Throwable $error){if(db()->inTransaction())db()->rollBack();throw $error;}
    return ['deleted'=>count($ids),'postedEntriesDeleted'=>0];
}

/**
 * R129: correct an imported bank line before it is used. Only a line that is
 * unposted (pending, no journal), not matched and not in a completed
 * reconciliation can change; dates in a locked period are refused. The
 * original import fingerprint is kept so the same statement row is still
 * recognised as a duplicate if it is imported again.
 */
function handle_bank_transaction_edit(): never
{
    require_method('POST'); require_csrf(); $user=require_user(); $company=require_company($user);
    require_company_role($company,'owner','bookkeeper'); require_company_permission($company,'banking.match');
    $companyId=(string)$company['id']; $input=request_json();
    $id=clean_text($input['transactionId'] ?? '','Bank transaction',64);
    $date=safe_date($input['date'] ?? '','Transaction date'); assert_not_future_date($date,'Transaction date');
    $description=trim((string)($input['description'] ?? ''));
    if($description==='' || mb_strlen($description)>2000) fail('Enter a description of up to 2,000 characters.',422,'bank_transaction_description_invalid');
    $reference=trim((string)($input['reference'] ?? '')); if(mb_strlen($reference)>120) fail('Keep the reference to 120 characters.',422,'bank_transaction_reference_invalid');
    $remarks=trim((string)($input['remarks'] ?? '')); if(mb_strlen($remarks)>500) fail('Keep the remarks to 500 characters.',422,'bank_transaction_remarks_invalid');
    $amountRaw=$input['amountCents'] ?? null;
    if(!is_int($amountRaw) && !(is_string($amountRaw) && preg_match('/^-?\d+$/',$amountRaw))) fail('Enter the amount.',422,'bank_transaction_amount_invalid');
    $amount=(int)$amountRaw; if($amount===0 || abs($amount)>99999999999) fail('Enter a non-zero amount.',422,'bank_transaction_amount_invalid');
    if(period_lock_for_date($companyId,$date)!==null) fail('That date is in a locked period.',409,'period_locked');
    db()->beginTransaction();
    try{
        $q=db()->prepare('SELECT * FROM bank_transactions WHERE company_id=? AND id=? FOR UPDATE'); $q->execute([$companyId,$id]); $row=$q->fetch();
        if(!$row) fail('Bank transaction not found.',404,'bank_transaction_not_found');
        if((string)$row['status']!=='pending' || $row['journal_entry_id']!==null) fail('Only unposted transactions can be edited. Posted lines keep their audit trail.',409,'bank_transaction_edit_blocked');
        $m=db()->prepare("SELECT COUNT(*) FROM bank_match_bank_items bi JOIN bank_match_groups g ON g.id=bi.match_group_id WHERE bi.bank_transaction_id=? AND g.status='matched'"); $m->execute([$id]);
        if((int)$m->fetchColumn()>0) fail('This transaction is matched. Unmatch it before editing.',409,'bank_transaction_edit_matched');
        if(function_exists('r186_bank_line_document_link')&&($link=r186_bank_line_document_link($companyId,$id))!==null) fail(r186_document_link_message($link,'edited'),409,'bank_transaction_linked_document');
        if(schema_table_exists('reconciliation_items')){$r=db()->prepare("SELECT COUNT(*) FROM reconciliation_items ri JOIN reconciliations rc ON rc.id=ri.reconciliation_id WHERE ri.bank_transaction_id=? AND rc.company_id=? AND rc.status='complete'");$r->execute([$id,$companyId]);if((int)$r->fetchColumn()>0) fail('This transaction is part of a completed reconciliation.',409,'bank_transaction_edit_reconciled');}
        if(period_lock_for_date($companyId,(string)$row['transaction_date'])!==null) fail('The original date is in a locked period.',409,'period_locked');
        $full=null;if(schema_table_exists('bank_transaction_source_text')){$t=db()->prepare('SELECT full_description FROM bank_transaction_source_text WHERE company_id=? AND transaction_id=?');$t->execute([$companyId,$id]);$full=$t->fetchColumn();$full=$full===false?null:(string)$full;}
        $before=['date'=>(string)$row['transaction_date'],'description'=>$full??(string)$row['description'],'reference'=>(string)($row['reference']??''),'remarks'=>(string)($row['remarks']??''),'amountCents'=>(int)($row['foreign_amount_cents']??$row['amount_cents'])];
        $after=['date'=>$date,'description'=>$description,'reference'=>$reference,'remarks'=>$remarks,'amountCents'=>$amount];
        if($before===$after){db()->commit();json_response(['transaction'=>['id'=>$id]+$after,'changed'=>false]);}
        // A changed amount or description invalidates the automatic suggestion.
        $resetSuggestion=$before['amountCents']!==$amount || $before['description']!==$description;
        // Amount is entered in the account's currency; the base amount uses the imported rate.
        $rate=(int)($row['exchange_rate_micros']??0);$base=$rate>0&&function_exists('convert_to_base_cents')?convert_to_base_cents($amount,$rate):$amount;
        db()->prepare('UPDATE bank_transactions SET transaction_date=?,description=?,reference=?,remarks=?,amount_cents=?,foreign_amount_cents=?'.($resetSuggestion?",suggested_account_id=NULL,confidence=0,ai_explanation=NULL,normalized_merchant=NULL":'').' WHERE company_id=? AND id=? AND status=\'pending\' AND journal_entry_id IS NULL')
            ->execute([$date,mb_substr($description,0,500),$reference!==''?$reference:null,$remarks,$base,$amount,$companyId,$id]);
        if($full!==null&&$before['description']!==$description)db()->prepare('UPDATE bank_transaction_source_text SET full_description=? WHERE company_id=? AND transaction_id=?')->execute([$description,$companyId,$id]);
        $changed=array_keys(array_filter($after,static fn($value,$key)=>$before[$key]!==$value,ARRAY_FILTER_USE_BOTH));
        audit_event($user,$companyId,'bank_transaction.edited','bank_transaction',$id,['before'=>$before,'after'=>$after,'changedFields'=>$changed,'bankAccountId'=>(string)$row['bank_account_id'],'initiatedVia'=>'Manual UI']);
        db()->commit();
    }catch(Throwable $error){if(db()->inTransaction())db()->rollBack();throw $error;}
    json_response(['transaction'=>['id'=>$id]+$after,'changed'=>true,'changedFields'=>$changed]);
}

function handle_bank_transaction_delete(): never
{
    require_method('POST'); require_csrf(); $user=require_user(); $company=require_company($user); require_company_role($company,'owner','bookkeeper');
    $ids=requested_bank_transaction_ids(request_json());
    json_response(bank_transaction_delete_service($user,$company,$ids));
}

function handle_reconciliations(): never
{
    require_method('POST');
    require_csrf();
    $user = require_user();
    $company = require_company($user);
    require_company_role($company, 'owner', 'bookkeeper');
    [$result, $status] = reconciliation_save_service($user, $company, request_json());
    json_response($result, $status);
}

/** R163: the reconciliation save/complete core, shared by the reconciliation page and the Guided statement wizard. */
function reconciliation_save_service(array $user, array $company, array $input): array
{
    $companyId = (string)$company['id'];
    $bankAccountId = clean_text($input['bankAccountId'] ?? '', 'Bank account', 64);
    $periodEnd = safe_date($input['periodEnd'] ?? '', 'Period end');
    $periodStart = trim((string)($input['periodStart'] ?? ''));
    $periodStart = $periodStart === '' ? substr($periodEnd,0,8).'01' : safe_date($periodStart,'Period start');
    if ($periodStart > $periodEnd) fail('Period start cannot be after period end.');
    assert_not_future_date($periodEnd, 'Period end');
    $status = (string)($input['status'] ?? 'complete');
    if (!in_array($status,['draft','complete'],true)) fail('Reconciliation status is invalid.');
    $notes = optional_text($input['notes'] ?? null,1000) ?? '';
    $stmt = db()->prepare("SELECT id, name, ledger_account_id, currency FROM bank_accounts WHERE id = ? AND company_id = ? AND account_type IN ('bank','credit_card') AND active = 1");
    $stmt->execute([$bankAccountId, $companyId]);
    $bank = $stmt->fetch();
    if (!$bank) fail('Choose a valid bank account.');
    if ((string)$bank['currency'] !== (string)$company['currency']) {
        fail('Complete a reviewed period-end currency adjustment before reconciling this account.', 409, 'foreign_bank_revaluation_required');
    }
    // R122: the bank-side balance is calculated from the opening balance and
    // every imported bank transaction; it is never typed in or read from a
    // statement import. Reconciling items (unposted imports, timing and
    // book-only entries) are reported; completion needs the unexplained
    // difference to be zero.
    require_once __DIR__ . '/reconciliation_position_r122.php';
    $position = tegh_recon_position_r122($companyId, $bank, $periodStart, $periodEnd);
    $statementBalance = (int)$position['bank']['closingCents'];
    $bookBalance = (int)$position['book']['closingCents'];
    $difference = (int)$position['unexplainedCents'];
    if ($status === 'complete' && $difference !== 0) fail('The bank and book balances differ by ' . tegh_amount_text(abs($difference), (string)$company['currency']) . ' ' . (string)$company['currency'] . ' that the reconciling items do not explain. Save it as a draft and review the transactions.', 409, 'reconciliation_unexplained_difference');
    $stmt = db()->prepare("SELECT COUNT(*) FROM bank_transactions bt JOIN reconciliation_items ri ON ri.bank_transaction_id=bt.id JOIN reconciliations prior ON prior.id=ri.reconciliation_id WHERE bt.bank_account_id=? AND bt.company_id=? AND bt.transaction_date BETWEEN ? AND ? AND prior.company_id=bt.company_id AND prior.status='complete'");
    $stmt->execute([$bankAccountId,$companyId,$periodStart,$periodEnd]);
    if($status==='complete' && (int)$stmt->fetchColumn()>0) fail('One or more bank-statement items in this period are already part of a completed reconciliation. Reopen the prior reconciliation instead of clearing them twice.',409,'bank_item_already_reconciled');
    db()->beginTransaction();
    try {
        $existingStmt=db()->prepare('SELECT id,status FROM reconciliations WHERE bank_account_id=? AND period_end=? FOR UPDATE');
        $existingStmt->execute([$bankAccountId,$periodEnd]);$existing=$existingStmt->fetch();
        if($existing){
            if((string)$existing['status']==='complete')fail('A completed reconciliation cannot be rewritten. Reopen the reconciliation first so the change is explicit and audited.',409,'reconciliation_reopen_required');
            $id=(string)$existing['id'];
            db()->prepare("UPDATE reconciliations SET period_start=?,statement_balance_cents=?,book_balance_cents=?,difference_cents=?,status=?,notes=?,prepared_by=?,completed_at=CASE WHEN ?='complete' THEN UTC_TIMESTAMP() ELSE NULL END,reopened_by=NULL,reopened_at=NULL,reopen_reason=NULL WHERE id=? AND company_id=?")
                ->execute([$periodStart,$statementBalance,$bookBalance,$difference,$status,$notes,$user['id'],$status,$id,$companyId]);
            db()->prepare('DELETE FROM reconciliation_items WHERE reconciliation_id=?')->execute([$id]);
        }else{
            $id=new_id('recon');
            db()->prepare("INSERT INTO reconciliations (id,company_id,bank_account_id,period_start,period_end,statement_balance_cents,book_balance_cents,difference_cents,status,notes,prepared_by,completed_at,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,CASE WHEN ?='complete' THEN UTC_TIMESTAMP() ELSE NULL END,?)")
                ->execute([$id,$companyId,$bankAccountId,$periodStart,$periodEnd,$statementBalance,$bookBalance,$difference,$status,$notes,$user['id'],$status,$user['id']]);
        }
        if($status==='complete'){
            db()->prepare('UPDATE bank_accounts SET statement_balance_cents = ?, last_reconciled_date = GREATEST(COALESCE(last_reconciled_date,?),?) WHERE id = ? AND company_id = ?')
                ->execute([$statementBalance,$periodEnd,$periodEnd,$bankAccountId,$companyId]);
            // R163: EXISTS per bank line instead of a join over every journal of the company (57 s -> 0.1 s at 5,000 lines).
            // A pending line matched to a book entry is cleared through that entry, like a posted line through its own.
            $stmt = db()->prepare("SELECT bt.id FROM bank_transactions bt
                WHERE bt.bank_account_id=? AND bt.company_id=? AND bt.transaction_date BETWEEN ? AND ? AND bt.status IN ('posted','pending')
                AND (EXISTS(SELECT 1 FROM journal_entries je WHERE je.id=bt.journal_entry_id AND je.company_id=bt.company_id AND je.status='posted' AND je.entry_date<=?)
                  OR EXISTS(SELECT 1 FROM bank_match_bank_items bi JOIN bank_match_groups g ON g.id=bi.match_group_id AND g.status='matched' JOIN bank_match_book_items mi ON mi.match_group_id=g.id JOIN journal_entries je ON je.id=mi.journal_entry_id AND je.company_id=bt.company_id AND je.status='posted' AND je.entry_date<=? WHERE bi.bank_transaction_id=bt.id))
                AND NOT EXISTS(SELECT 1 FROM reconciliation_items pri JOIN reconciliations pr ON pr.id=pri.reconciliation_id AND pr.status='complete' AND pr.id<>? WHERE pri.bank_transaction_id=bt.id)");
            $stmt->execute([$bankAccountId,$companyId,$periodStart,$periodEnd,$periodEnd,$periodEnd,$id]);
            $itemStmt = db()->prepare('INSERT INTO reconciliation_items (reconciliation_id, bank_transaction_id, cleared) VALUES (?, ?, 1)');
            foreach ($stmt->fetchAll() as $row) $itemStmt->execute([$id, $row['id']]);
            db()->prepare('DELETE FROM reconciliation_match_groups WHERE reconciliation_id=?')->execute([$id]);
            $link=db()->prepare("INSERT IGNORE INTO reconciliation_match_groups (reconciliation_id,match_group_id)
                SELECT DISTINCT ?,mg.id FROM bank_match_groups mg JOIN bank_match_bank_items mbi ON mbi.match_group_id=mg.id JOIN bank_transactions bt ON bt.id=mbi.bank_transaction_id
                WHERE mg.company_id=? AND mg.bank_account_id=? AND mg.status='matched' AND bt.transaction_date BETWEEN ? AND ?");
            $link->execute([$id,$companyId,$bankAccountId,$periodStart,$periodEnd]);
        }
        db()->prepare("INSERT INTO reconciliation_events (id,reconciliation_id,company_id,action,note,actor_user_id) VALUES (?,?,?,?,?,?)")
            ->execute([new_id('revent'),$id,$companyId,$status==='complete'?'completed':'created',$notes,$user['id']]);
        audit_event($user,$companyId,$status==='complete'?'reconciliation.completed':'reconciliation.saved_draft','reconciliation',$id,['periodStart'=>$periodStart,'periodEnd'=>$periodEnd,'statementBalanceCents'=>$statementBalance,'differenceCents'=>$difference]);
        db()->commit();
    } catch (Throwable $error) { if (db()->inTransaction()) db()->rollBack(); throw $error; }
    return [['reconciliation'=>['id'=>$id,'status'=>$status,'differenceCents'=>$difference]],$existing?200:201];
}
