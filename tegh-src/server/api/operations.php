<?php
declare(strict_types=1);

require_once __DIR__ . '/reconciliation_position_r122.php';
require_once __DIR__ . '/operations_statements.php'; // Stage B split
require_once __DIR__ . '/operations_reconciliation.php'; // Stage B split
require_once __DIR__ . '/operations_company_delete.php'; // Stage B split

const SR_OFFICIAL_PAYROLL_CALCULATOR_URL = 'https://www.canada.ca/en/revenue-agency/services/e-services/digital-services-businesses/payroll-deductions-online-calculator.html';
const SR_OFFICIAL_PAYROLL_FORMULAS_URL = 'https://www.canada.ca/en/revenue-agency/services/forms-publications/payroll/t4127-payroll-deductions-formulas.html';
const SR_OFFICIAL_GIFI_URL = 'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/rc4088/general-index-financial-information-gifi.html';
const SR_OFFICIAL_T2125_URL = 'https://www.canada.ca/en/revenue-agency/services/forms-publications/forms/t2125.html';

function operations_json_decode(string $value, string $label): array
{
    try { $decoded = json_decode($value, true, 64, JSON_THROW_ON_ERROR); }
    catch (JsonException) { fail($label . ' is invalid.'); }
    if (!is_array($decoded)) fail($label . ' must be a list or object.');
    return $decoded;
}

function operations_owner_password(array $user, string $password): void
{
    $stmt = db()->prepare('SELECT password_hash FROM users WHERE id = ? AND active = 1');
    $stmt->execute([$user['id']]);
    $hash = (string)$stmt->fetchColumn();
    if ($hash === '' || !password_verify($password, $hash)) {
        usleep(400000);
        fail('The login password is incorrect.', 403, 'password_incorrect');
    }
}

function operations_bank_balance(string $companyId, string $ledgerAccountId, string $throughDate): int
{
    $stmt = db()->prepare("SELECT COALESCE(SUM(jl.debit_cents-jl.credit_cents),0)
        FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id
        WHERE je.company_id=? AND jl.account_id=? AND je.status='posted' AND je.entry_date<=?");
    $stmt->execute([$companyId,$ledgerAccountId,$throughDate]);
    return (int)$stmt->fetchColumn();
}

function operations_workspace(array $user, array $company): never
{
    require_method('GET');
    $companyId = (string)$company['id'];
    $canViewPayroll = company_role_can((string)$company['role'],'payroll.view');
    $stmt=db()->prepare('SELECT * FROM bank_accounts WHERE company_id=? AND active=1 ORDER BY account_type,name');
    $stmt->execute([$companyId]);
    $banks=array_map(static fn(array $r):array=>array_merge([
        'id'=>(string)$r['id'],'name'=>(string)$r['name'],'accountType'=>(string)$r['account_type'],
        'maskedNumber'=>$r['masked_number'],'currency'=>(string)$r['currency'],'statementBalanceCents'=>(int)$r['statement_balance_cents'],
        'lastReconciledDate'=>$r['last_reconciled_date'],'ledgerAccountId'=>(string)$r['ledger_account_id'],'active'=>(bool)$r['active'],
    ],function_exists('tegh_bank_profile')?tegh_bank_profile($r):[]),$stmt->fetchAll());
    $stmt=db()->prepare('SELECT id,code,name,account_type,normal_balance,is_control,active,gifi_code,t2125_line,reporting_group,expense_category FROM accounts WHERE company_id=? ORDER BY code');
    $stmt->execute([$companyId]);
    $accounts=array_map(static fn(array $r):array=>[
        'id'=>(string)$r['id'],'code'=>(string)$r['code'],'name'=>(string)$r['name'],'type'=>(string)$r['account_type'],
        'normalBalance'=>(string)$r['normal_balance'],'isControl'=>(bool)$r['is_control'],'active'=>(bool)$r['active'],
        'gifiCode'=>$r['gifi_code'],'t2125Line'=>$r['t2125_line'],'reportingGroup'=>$r['reporting_group'],'expenseCategory'=>$r['expense_category'],
    ],$stmt->fetchAll());
    $stmt=db()->prepare('SELECT id,bank_account_id,filename,currency,opening_balance_cents,closing_balance_cents,first_transaction_date,last_transaction_date,row_count,excluded_count,status,approved_batch_id,created_at FROM statement_previews WHERE company_id=? ORDER BY created_at DESC LIMIT 30');
    $stmt->execute([$companyId]);
    $previews=array_map(static fn(array $r):array=>[
        'id'=>(string)$r['id'],'bankAccountId'=>(string)$r['bank_account_id'],'filename'=>(string)$r['filename'],'currency'=>(string)$r['currency'],
        'openingBalanceCents'=>$r['opening_balance_cents']===null?null:(int)$r['opening_balance_cents'],
        'closingBalanceCents'=>$r['closing_balance_cents']===null?null:(int)$r['closing_balance_cents'],
        'firstDate'=>$r['first_transaction_date'],'lastDate'=>$r['last_transaction_date'],'rowCount'=>(int)$r['row_count'],
        'excludedCount'=>(int)$r['excluded_count'],'status'=>(string)$r['status'],'approvedBatchId'=>$r['approved_batch_id'],'createdAt'=>(string)$r['created_at'],
    ],$stmt->fetchAll());
    $stmt=db()->prepare('SELECT id,period_start,period_end,locked,reason,updated_at FROM period_locks WHERE company_id=? ORDER BY period_end DESC LIMIT 36');
    $stmt->execute([$companyId]);
    $locks=array_map(static fn(array $r):array=>['id'=>(string)$r['id'],'periodStart'=>(string)$r['period_start'],'periodEnd'=>(string)$r['period_end'],'locked'=>(bool)$r['locked'],'reason'=>(string)$r['reason'],'updatedAt'=>(string)$r['updated_at']],$stmt->fetchAll());
    $stmt=db()->prepare('SELECT r.*,ba.name AS bank_name,u.display_name AS prepared_name,rv.display_name AS reviewed_name FROM reconciliations r JOIN bank_accounts ba ON ba.id=r.bank_account_id LEFT JOIN users u ON u.id=COALESCE(r.prepared_by,r.created_by) LEFT JOIN users rv ON rv.id=r.reviewed_by WHERE r.company_id=? ORDER BY r.period_end DESC LIMIT 36');
    $stmt->execute([$companyId]);
    $reconciliations=array_map(static fn(array $r):array=>[
        'id'=>(string)$r['id'],'bankAccountId'=>(string)$r['bank_account_id'],'bankName'=>(string)$r['bank_name'],'periodStart'=>$r['period_start'],
        'periodEnd'=>(string)$r['period_end'],'statementBalanceCents'=>(int)$r['statement_balance_cents'],'bookBalanceCents'=>(int)$r['book_balance_cents'],
        'differenceCents'=>(int)$r['difference_cents'],'status'=>(string)$r['status'],'notes'=>(string)($r['notes']??''),'preparedName'=>$r['prepared_name'],
        'reviewedName'=>$r['reviewed_name'],'completedAt'=>$r['completed_at'],'reopenedAt'=>$r['reopened_at'],'reopenReason'=>$r['reopen_reason'],
    ],$stmt->fetchAll());
    $rates=[];$levyProfile=null;$levyRates=[];$payrollRuns=[];
    if($canViewPayroll){
        $stmt=db()->prepare('SELECT id,jurisdiction,person_type,rate_key,label,effective_from,effective_to,value_decimal,value_cents,threshold_min_cents,threshold_max_cents,source_url,source_label,status,created_at FROM statutory_rates WHERE company_id=? ORDER BY rate_key,effective_from DESC');
        $stmt->execute([$companyId]);
        $rates=array_map(static fn(array $r):array=>[
            'id'=>(string)$r['id'],'jurisdiction'=>(string)$r['jurisdiction'],'personType'=>(string)$r['person_type'],'rateKey'=>(string)$r['rate_key'],
            'label'=>(string)$r['label'],'effectiveFrom'=>(string)$r['effective_from'],'effectiveTo'=>$r['effective_to'],
            'valueDecimal'=>$r['value_decimal']===null?null:(float)$r['value_decimal'],'valueCents'=>$r['value_cents']===null?null:(int)$r['value_cents'],
            'thresholdMinCents'=>$r['threshold_min_cents']===null?null:(int)$r['threshold_min_cents'],'thresholdMaxCents'=>$r['threshold_max_cents']===null?null:(int)$r['threshold_max_cents'],
            'sourceUrl'=>$r['source_url'],'sourceLabel'=>$r['source_label'],'status'=>(string)$r['status'],'createdAt'=>(string)$r['created_at'],
        ],$stmt->fetchAll());
        $stmt=db()->prepare('SELECT * FROM employer_levy_profiles WHERE company_id=?');$stmt->execute([$companyId]);$levy=$stmt->fetch();
        $levyProfile=$levy?[
            'jurisdiction'=>(string)$levy['jurisdiction'],'applicability'=>(string)$levy['applicability'],'postingMode'=>(string)$levy['posting_mode'],
            'eligibleForExemption'=>(bool)$levy['eligible_for_exemption'],'associatedGroupPayrollCents'=>(int)$levy['associated_group_payroll_cents'],
            'expenseAccountId'=>$levy['expense_account_id'],'payableAccountId'=>$levy['payable_account_id'],
        ]:null;
        $stmt=db()->prepare('SELECT id,jurisdiction,label,effective_from,effective_to,payroll_min_cents,payroll_max_cents,exemption_cents,exemption_threshold_cents,rate_bps,rate_decimal,source_url,active FROM employer_levy_rates WHERE company_id=? ORDER BY effective_from DESC,payroll_min_cents');
        $stmt->execute([$companyId]);
        $levyRates=array_map(static fn(array $r):array=>[
            'id'=>(string)$r['id'],'jurisdiction'=>(string)$r['jurisdiction'],'label'=>(string)$r['label'],'effectiveFrom'=>(string)$r['effective_from'],'effectiveTo'=>$r['effective_to'],
            'payrollMinCents'=>(int)$r['payroll_min_cents'],'payrollMaxCents'=>$r['payroll_max_cents']===null?null:(int)$r['payroll_max_cents'],
            'exemptionCents'=>(int)$r['exemption_cents'],'exemptionThresholdCents'=>$r['exemption_threshold_cents']===null?null:(int)$r['exemption_threshold_cents'],
            'rateBps'=>(int)$r['rate_bps'],'rateDecimal'=>$r['rate_decimal']===null?((int)$r['rate_bps']/10000):(float)$r['rate_decimal'],'sourceUrl'=>$r['source_url'],'active'=>(bool)$r['active'],
        ],$stmt->fetchAll());
        $stmt=db()->prepare("SELECT pr.id,pr.pay_date,pr.period_start,pr.period_end,pr.status,pr.calculation_version,pr.verification_reference,pr.gross_pay_cents,
            SUM(CASE WHEN pv.method='official_calculator' THEN 1 ELSE 0 END) AS official_count
            FROM payroll_runs pr LEFT JOIN payroll_verifications pv ON pv.payroll_run_id=pr.id
            WHERE pr.company_id=? GROUP BY pr.id ORDER BY pr.pay_date DESC,pr.created_at DESC LIMIT 30");
        $stmt->execute([$companyId]);
        $payrollRuns=array_map(static fn(array $r):array=>[
            'id'=>(string)$r['id'],'payDate'=>(string)$r['pay_date'],'periodStart'=>(string)$r['period_start'],'periodEnd'=>(string)$r['period_end'],
            'status'=>(string)$r['status'],'calculationVersion'=>(string)$r['calculation_version'],'verificationReference'=>$r['verification_reference'],
            'grossPayCents'=>(int)$r['gross_pay_cents'],'officialVerificationCount'=>(int)$r['official_count'],
        ],$stmt->fetchAll());
    }
    json_response(['organization'=>[
        'id'=>$companyId,'name'=>(string)$company['name'],'legalName'=>(string)$company['legal_name'],'businessType'=>(string)$company['business_type'],
        'province'=>(string)$company['province'],'country'=>(string)($company['country']??'Canada'),'currency'=>(string)$company['currency'],'accountingBasis'=>(string)$company['accounting_basis'],
        'moduleMode'=>(string)($company['module_mode']??'both'),'payrollPostingMode'=>$canViewPayroll?(string)($company['payroll_posting_mode']??'draft'):null,
        'taxReportingProfile'=>(string)($company['tax_reporting_profile']??'none'),'reportingFramework'=>(string)($company['reporting_framework']??'not_set'),
        'fiscalYearEnd'=>(string)$company['fiscal_year_end'],
        'fiscalYearEndDate'=>$company['fiscal_year_end_date']!==null?(string)$company['fiscal_year_end_date']:null,
        'booksStartDate'=>$company['books_start_date']!==null?(string)$company['books_start_date']:null,
        'role'=>(string)$company['role'],
    ],'bankAccounts'=>$banks,'accounts'=>$accounts,'statementPreviews'=>$previews,'periodLocks'=>$locks,'reconciliations'=>$reconciliations,
      'rates'=>$rates,'levyProfile'=>$levyProfile,'levyRates'=>$levyRates,'payrollRuns'=>$payrollRuns,
      'officialLinks'=>['payrollCalculator'=>SR_OFFICIAL_PAYROLL_CALCULATOR_URL,'payrollFormulas'=>SR_OFFICIAL_PAYROLL_FORMULAS_URL,'gifi'=>SR_OFFICIAL_GIFI_URL,'t2125'=>SR_OFFICIAL_T2125_URL]]);
}

function operations_period_locks(array $user,array $company): never
{
    if(request_method()==='GET'){operations_workspace($user,$company);}require_method('POST');require_csrf();$input=request_json();
    $locked=!empty($input['locked']);
    require_company_permission($company,$locked?'period.lock':'period.unlock');
    $start=safe_date($input['periodStart']??'','Period start');$end=safe_date($input['periodEnd']??'','Period end');if($start>$end)fail('Period start cannot be after period end.');$reason=clean_text($input['reason']??($locked?'Period locked by company administrator':'Period reopened by company administrator'),'Reason',500);$id=new_id('periodlock');
    db()->prepare('INSERT INTO period_locks (id,company_id,period_start,period_end,locked,reason,updated_by) VALUES (?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE locked=VALUES(locked),reason=VALUES(reason),updated_by=VALUES(updated_by)')
        ->execute([$id,$company['id'],$start,$end,$locked?1:0,$reason,$user['id']]);
    audit_event($user,(string)$company['id'],$locked?'period.locked':'period.unlocked','period_lock',$id,['periodStart'=>$start,'periodEnd'=>$end,'reason'=>$reason]);json_response(['period'=>['periodStart'=>$start,'periodEnd'=>$end,'locked'=>$locked,'reason'=>$reason]]);
}

function operations_bulk_bank(array $user,array $company): never
{
    require_method('POST');require_csrf();require_company_role($company,'owner','bookkeeper');$input=request_json();$ids=$input['transactionIds']??null;if(!is_array($ids)||count($ids)<1||count($ids)>1000)fail('Select between 1 and 1,000 transactions.');$ids=array_values(array_unique(array_map('strval',$ids)));$action=(string)($input['action']??'assign_gl');
    $place=implode(',',array_fill(0,count($ids),'?'));$params=array_merge([(string)$company['id']],$ids);$stmt=db()->prepare("SELECT id,status FROM bank_transactions WHERE company_id=? AND id IN ($place) FOR UPDATE");
    db()->beginTransaction();try{$stmt->execute($params);$rows=$stmt->fetchAll();if(count($rows)!==count($ids))fail('One or more selected transactions are unavailable.');foreach($rows as $r)if($r['status']!=='pending'&&$action!=='restore')fail('Only pending transactions can be changed in bulk.',409,'transaction_bulk_unavailable');
        if($action==='assign_gl'){$account=company_account((string)$company['id'],clean_text($input['accountId']??'','GL code',64));if(!$account||$account['is_control'])fail('Choose a valid non-control GL code.');$tax=clean_text($input['taxCode']??'NO_TAX','Tax code',30);$sql="UPDATE bank_transactions SET decided_account_id=?,tax_code=?,suggestion_source='manual' WHERE company_id=? AND id IN ($place) AND status='pending'";db()->prepare($sql)->execute(array_merge([$account['id'],$tax,(string)$company['id']],$ids));}
        elseif($action==='exclude'){db()->prepare("UPDATE bank_transactions SET status='excluded' WHERE company_id=? AND id IN ($place) AND status='pending'")->execute($params);}
        elseif($action==='restore'){db()->prepare("UPDATE bank_transactions SET status='pending' WHERE company_id=? AND id IN ($place) AND status='excluded'")->execute($params);}
        elseif($action==='delete'){db()->prepare("DELETE FROM bank_transactions WHERE company_id=? AND id IN ($place) AND status IN ('pending','excluded') AND journal_entry_id IS NULL")->execute($params);}
        else fail('Bulk action is invalid.');
        audit_event($user,(string)$company['id'],'bank_transactions.bulk_action','bank_transaction',new_id('bulk'),['action'=>$action,'count'=>count($ids)]);db()->commit();
    }catch(Throwable $e){if(db()->inTransaction())db()->rollBack();throw $e;}json_response(['updated'=>count($ids),'action'=>$action]);
}

function operations_bank_ledger(array $company): never
{
    require_method('GET');$companyId=(string)$company['id'];$bankId=clean_text($_GET['bankAccountId']??'','Financial account',64);
    $start=safe_date($_GET['start']??date('Y-01-01'),'From date');$end=safe_date($_GET['end']??canadian_today(),'To date');if($start>$end)fail('From date cannot be after To date.');
    $q=db()->prepare('SELECT * FROM bank_accounts WHERE id=? AND company_id=?');$q->execute([$bankId,$companyId]);$bank=$q->fetch();if(!$bank)fail('Financial account not found.',404,'bank_account_not_found');
    $before=db()->prepare("SELECT COALESCE(SUM(jl.debit_cents-jl.credit_cents),0) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id=? AND je.status='posted' AND jl.account_id=? AND je.entry_date<?");$before->execute([$companyId,$bank['ledger_account_id'],$start]);$opening=(int)$before->fetchColumn();$running=$opening;
    $q=db()->prepare("SELECT je.entry_date,je.source_type,je.source_id,je.memo,jl.debit_cents,jl.credit_cents,v.voucher_number,
        CASE WHEN EXISTS(SELECT 1 FROM bank_match_book_items mbi JOIN bank_match_groups mg ON mg.id=mbi.match_group_id WHERE mbi.journal_entry_id=je.id AND mg.bank_account_id=? AND mg.status='matched')
             OR EXISTS(SELECT 1 FROM bank_transactions linked_bt WHERE linked_bt.company_id=je.company_id AND linked_bt.bank_account_id=? AND linked_bt.journal_entry_id=je.id AND linked_bt.status='posted') THEN 1 ELSE 0 END matched,
        CASE WHEN EXISTS(SELECT 1 FROM reconciliation_items ri JOIN reconciliations rr ON rr.id=ri.reconciliation_id JOIN bank_transactions rbt ON rbt.id=ri.bank_transaction_id WHERE rr.company_id=je.company_id AND rr.bank_account_id=? AND rr.status='complete' AND rbt.journal_entry_id=je.id)
             OR EXISTS(SELECT 1 FROM bank_match_book_items rbi JOIN bank_match_groups rmg ON rmg.id=rbi.match_group_id JOIN reconciliation_match_groups rlink ON rlink.match_group_id=rmg.id JOIN reconciliations rr2 ON rr2.id=rlink.reconciliation_id WHERE rbi.journal_entry_id=je.id AND rmg.bank_account_id=? AND rmg.status='matched' AND rr2.status='complete') THEN 1 ELSE 0 END reconciled,
        COALESCE((SELECT CASE WHEN src_bt.import_batch_id IS NULL THEN 'manual' ELSE 'imported' END FROM bank_transactions src_bt WHERE src_bt.company_id=je.company_id AND src_bt.bank_account_id=? AND src_bt.journal_entry_id=je.id AND src_bt.status='posted' ORDER BY src_bt.created_at LIMIT 1),'accounting') source_indicator
        FROM journal_entries je JOIN journal_lines jl ON jl.journal_entry_id=je.id
        LEFT JOIN vouchers v ON v.company_id=je.company_id AND v.source_type=je.source_type AND v.source_id=je.source_id
        WHERE je.company_id=? AND je.status='posted' AND jl.account_id=? AND je.entry_date BETWEEN ? AND ? ORDER BY je.entry_date,je.created_at,je.id");
    $q->execute([$bankId,$bankId,$bankId,$bankId,$bankId,$companyId,$bank['ledger_account_id'],$start,$end]);
    $entries=[];foreach($q->fetchAll() as $r){$debit=(int)$r['debit_cents'];$credit=(int)$r['credit_cents'];$running+=$debit-$credit;$recon=(bool)$r['reconciled']?'reconciled':((bool)$r['matched']?'matched':'unreconciled');$entries[]=['date'=>(string)$r['entry_date'],'description'=>(string)$r['memo'],'sourceType'=>(string)$r['source_type'],'transactionNumber'=>$r['voucher_number'],'debitCents'=>$debit,'creditCents'=>$credit,'runningBalanceCents'=>$running,'reconciliationStatus'=>$recon,'indicator'=>(string)$r['source_indicator']];}
    $q=db()->prepare("SELECT bt.id,bt.transaction_date,bt.description,bt.reference,bt.amount_cents,bt.status,bt.import_batch_id,
        lv.voucher_number linked_transaction_number,
        CASE WHEN EXISTS(SELECT 1 FROM bank_match_bank_items mbi JOIN bank_match_groups mg ON mg.id=mbi.match_group_id WHERE mbi.bank_transaction_id=bt.id AND mg.status='matched') OR (bt.status='posted' AND bt.journal_entry_id IS NOT NULL) THEN 1 ELSE 0 END matched,
        CASE WHEN EXISTS(SELECT 1 FROM reconciliation_items ri JOIN reconciliations r ON r.id=ri.reconciliation_id WHERE ri.bank_transaction_id=bt.id AND r.status='complete') THEN 1 ELSE 0 END reconciled
        FROM bank_transactions bt
        LEFT JOIN journal_entries lje ON lje.id=bt.journal_entry_id AND lje.company_id=bt.company_id
        LEFT JOIN vouchers lv ON lv.company_id=lje.company_id AND lv.source_type=lje.source_type AND lv.source_id=lje.source_id
        WHERE bt.company_id=? AND bt.bank_account_id=? AND bt.transaction_date BETWEEN ? AND ? AND bt.status NOT IN ('duplicate','excluded') ORDER BY bt.transaction_date,bt.created_at,COALESCE(bt.source_sequence,bt.source_row_number,0),bt.id");$q->execute([$companyId,$bankId,$start,$end]);
    $bankRows=array_map(static fn(array $r):array=>['id'=>(string)$r['id'],'date'=>(string)$r['transaction_date'],'description'=>(string)$r['description'],'reference'=>$r['reference'],'amountCents'=>(int)$r['amount_cents'],'status'=>(string)$r['status'],'matched'=>(bool)$r['matched'],'reconciled'=>(bool)$r['reconciled'],'indicator'=>$r['import_batch_id']!==null?'imported':'manual','linkedTransactionNumber'=>$r['linked_transaction_number']],$q->fetchAll());
    json_response(['account'=>['id'=>$bankId,'name'=>(string)$bank['name'],'accountType'=>(string)$bank['account_type'],'currency'=>(string)$bank['currency'],'openingBalanceCents'=>$opening],'start'=>$start,'end'=>$end,'ledgerEntries'=>$entries,'bankTransactions'=>$bankRows]);
}



function operations_rates(array $user,array $company): never
{
    if(request_method()==='GET'){operations_workspace($user,$company);}require_method('POST','PATCH');require_csrf();require_company_role($company,'owner');$input=request_json();
    if(request_method()==='PATCH'){$id=clean_text($input['rateId']??'','Rate',64);$status=(string)($input['status']??'superseded');if(!in_array($status,['draft','active','superseded'],true))fail('Rate status is invalid.');db()->prepare('UPDATE statutory_rates SET status=?,approved_by=? WHERE id=? AND company_id=?')->execute([$status,$user['id'],$id,$company['id']]);json_response(['updated'=>true]);}
    $rows=$input['rows']??[$input];if(!is_array($rows)||count($rows)<1||count($rows)>1000)fail('Import between 1 and 1,000 rate rows.');$created=0;
    db()->beginTransaction();try{$insert=db()->prepare('INSERT INTO statutory_rates (id,company_id,jurisdiction,person_type,rate_key,label,effective_from,effective_to,value_decimal,value_cents,threshold_min_cents,threshold_max_cents,metadata_json,source_url,source_label,status,created_by,approved_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');foreach($rows as $row){if(!is_array($row))fail('A rate row is invalid.');$jur=strtoupper(clean_text($row['jurisdiction']??'CA','Jurisdiction',20));$person=clean_text($row['personType']??'employee','Person type',40);$key=clean_text($row['rateKey']??'','Rate key',120);$label=clean_text($row['label']??$key,'Rate label',200);$from=safe_date($row['effectiveFrom']??'','Effective-from date');$to=trim((string)($row['effectiveTo']??''));$to=$to===''?null:safe_date($to,'Effective-to date');if($to!==null&&$to<$from)fail('Effective-to date cannot precede the effective-from date.');$decimal=isset($row['valueDecimal'])&&$row['valueDecimal']!==''?(float)$row['valueDecimal']:null;$cents=isset($row['valueCents'])&&$row['valueCents']!==''?safe_cents($row['valueCents'],'Rate amount',true):null;if($decimal===null&&$cents===null)fail('Each rate needs a decimal value or an amount in cents.');$meta=is_array($row['metadata']??null)?$row['metadata']:[];$status=(string)($row['status']??'active');if(!in_array($status,['draft','active','superseded'],true))fail('Rate status is invalid.');$insert->execute([new_id('rate'),$company['id'],$jur,$person,$key,$label,$from,$to,$decimal,$cents,$row['thresholdMinCents']??null,$row['thresholdMaxCents']??null,json_encode($meta,JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR),optional_text($row['sourceUrl']??null,1000),optional_text($row['sourceLabel']??null,200),$status,$user['id'],$status==='active'?$user['id']:null]);$created++;}audit_event($user,(string)$company['id'],'statutory_rates.imported','statutory_rate',new_id('ratebatch'),['created'=>$created]);db()->commit();}catch(Throwable $e){if(db()->inTransaction())db()->rollBack();if($e instanceof PDOException&&(string)$e->getCode()==='23000')fail('A rate with the same key and effective date already exists.',409,'rate_duplicate');throw $e;}json_response(['created'=>$created],201);
}

function operations_levy_profile(array $user,array $company): never
{
    require_method('PUT');require_csrf();require_company_role($company,'owner');$input=request_json();$jur=strtoupper(clean_text($input['jurisdiction']??$company['province'],'Jurisdiction',2));$app=(string)($input['applicability']??'not_applicable');if(!in_array($app,['jurisdiction_default','custom','not_applicable'],true))fail('Levy applicability is invalid.');$post=(string)($input['postingMode']??'report_only');if(!in_array($post,['automatic','draft','report_only','none'],true))fail('Levy posting mode is invalid.');$eligible=!empty($input['eligibleForExemption']);$associated=safe_cents($input['associatedGroupPayrollCents']??0,'Associated-group payroll',true);$expense=trim((string)($input['expenseAccountId']??''))?:null;$payable=trim((string)($input['payableAccountId']??''))?:null;if($expense!==null&&!company_account((string)$company['id'],$expense))fail('Expense GL code is invalid.');if($payable!==null&&!company_account((string)$company['id'],$payable))fail('Payable GL code is invalid.');db()->prepare('INSERT INTO employer_levy_profiles (company_id,jurisdiction,applicability,posting_mode,eligible_for_exemption,associated_group_payroll_cents,expense_account_id,payable_account_id,updated_by) VALUES (?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE jurisdiction=VALUES(jurisdiction),applicability=VALUES(applicability),posting_mode=VALUES(posting_mode),eligible_for_exemption=VALUES(eligible_for_exemption),associated_group_payroll_cents=VALUES(associated_group_payroll_cents),expense_account_id=VALUES(expense_account_id),payable_account_id=VALUES(payable_account_id),updated_by=VALUES(updated_by)')->execute([$company['id'],$jur,$app,$post,$eligible?1:0,$associated,$expense,$payable,$user['id']]);audit_event($user,(string)$company['id'],'employer_levy.settings_updated','employer_levy_profile',(string)$company['id'],['jurisdiction'=>$jur,'applicability'=>$app,'postingMode'=>$post]);json_response(['updated'=>true]);
}

function operations_levy_rates(array $user,array $company): never
{
    require_method('POST');require_csrf();require_company_role($company,'owner');$input=request_json();$rows=$input['rows']??[$input];if(!is_array($rows)||count($rows)<1||count($rows)>200)fail('Provide between 1 and 200 levy-rate rows.');$created=0;db()->beginTransaction();try{$ins=db()->prepare('INSERT INTO employer_levy_rates (id,company_id,jurisdiction,label,effective_from,effective_to,payroll_min_cents,payroll_max_cents,exemption_cents,exemption_threshold_cents,rate_bps,rate_decimal,source_url,active,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');foreach($rows as $row){$jur=strtoupper(clean_text($row['jurisdiction']??$company['province'],'Jurisdiction',2));$label=clean_text($row['label']??'Employer payroll tax','Label',200);$from=safe_date($row['effectiveFrom']??'','Effective-from date');$to=trim((string)($row['effectiveTo']??''));$to=$to===''?null:safe_date($to,'Effective-to date');$min=safe_cents($row['payrollMinCents']??0,'Minimum payroll',true);$max=isset($row['payrollMaxCents'])&&$row['payrollMaxCents']!==''?safe_cents($row['payrollMaxCents'],'Maximum payroll',true):null;$ex=safe_cents($row['exemptionCents']??0,'Exemption',true);$threshold=isset($row['exemptionThresholdCents'])&&$row['exemptionThresholdCents']!==''?safe_cents($row['exemptionThresholdCents'],'Exemption threshold',true):null;$decimal=isset($row['rateDecimal'])&&$row['rateDecimal']!==''?(float)$row['rateDecimal']:((float)($row['ratePercent']??0)/100);if($decimal<0||$decimal>1)fail('The employer payroll tax rate must be between 0% and 100%.');$bps=(int)round($decimal*10000);$ins->execute([new_id('levyrate'),$company['id'],$jur,$label,$from,$to,$min,$max,$ex,$threshold,$bps,$decimal,optional_text($row['sourceUrl']??null,1000),1,$user['id']]);$created++;}db()->commit();}catch(Throwable $e){if(db()->inTransaction())db()->rollBack();throw $e;}json_response(['created'=>$created],201);
}

function operations_levy_calculate(array $company): never
{
    require_company_permission($company,'payroll.view');
    require_method('POST');$input=request_json();$date=safe_date($input['effectiveDate']??canadian_today(),'Effective date');$payroll=safe_cents($input['annualPayrollCents']??0,'Annual payroll',true);$companyId=(string)$company['id'];$stmt=db()->prepare('SELECT * FROM employer_levy_profiles WHERE company_id=?');$stmt->execute([$companyId]);$profile=$stmt->fetch();if(!$profile||in_array((string)$profile['applicability'],['not_applicable'],true))json_response(['calculation'=>['applicable'=>false,'annualPayrollCents'=>$payroll,'taxCents'=>0]]);$jur=(string)$profile['jurisdiction'];$stmt=db()->prepare('SELECT * FROM employer_levy_rates WHERE company_id=? AND jurisdiction=? AND active=1 AND effective_from<=? AND (effective_to IS NULL OR effective_to>=?) AND payroll_min_cents<=? AND (payroll_max_cents IS NULL OR payroll_max_cents>=?) ORDER BY effective_from DESC,payroll_min_cents DESC LIMIT 1');$stmt->execute([$companyId,$jur,$date,$date,$payroll,$payroll]);$rate=$stmt->fetch();if(!$rate)fail('No employer payroll tax rate is configured for this payroll amount and date.',409,'levy_rate_missing');$exemption=(bool)$profile['eligible_for_exemption']?(int)$rate['exemption_cents']:0;$threshold=$rate['exemption_threshold_cents']===null?null:(int)$rate['exemption_threshold_cents'];$associated=(int)$profile['associated_group_payroll_cents'];if($threshold!==null&&max($payroll,$associated)>$threshold)$exemption=0;$taxable=max(0,$payroll-$exemption);$rateDecimal=$rate['rate_decimal']===null?((int)$rate['rate_bps']/10000):(float)$rate['rate_decimal'];$tax=(int)round($taxable*$rateDecimal);json_response(['calculation'=>['applicable'=>true,'jurisdiction'=>$jur,'annualPayrollCents'=>$payroll,'exemptionCents'=>$exemption,'taxablePayrollCents'=>$taxable,'rateBps'=>(int)$rate['rate_bps'],'rateDecimal'=>$rateDecimal,'taxCents'=>$tax,'effectiveDate'=>$date,'postingMode'=>(string)$profile['posting_mode']]]);
}

function operations_account_mappings(array $user,array $company): never
{
    require_method('POST');
    require_csrf();
    require_company_role($company,'owner','bookkeeper');
    $input=request_json();
    $rows=$input['rows']??[$input];
    if(!is_array($rows)||count($rows)<1||count($rows)>1000) fail('Select between 1 and 1,000 accounts.');
    $updated=0;
    // R172: standard suggestions (onlyBlank) fill an account's GIFI code only where none is set, so a code a person
    // chose is never replaced by opening the GIFI screen.
    $onlyBlank=!empty($input['onlyBlank']);
    db()->beginTransaction();
    try{
        foreach($rows as $row){
            if(!is_array($row)) fail('Each mapping row must be an object.');
            $id=clean_text($row['accountId']??'','Account',64);
            $sets=[];$params=[];$changedFields=[];
            if(array_key_exists('gifiCode',$row)){
                $gifi=optional_text($row['gifiCode'],10);
                if($gifi!==null&&!preg_match('/^\d{4}$/',$gifi)) fail('GIFI code must contain exactly four digits.');
                $sets[]='gifi_code=?';$params[]=$gifi;$changedFields[]='gifiCode';
            }
            if(array_key_exists('t2125Line',$row)){
                $sets[]='t2125_line=?';$params[]=optional_text($row['t2125Line'],30);$changedFields[]='t2125Line';
            }
            if(array_key_exists('reportingGroup',$row)){
                $sets[]='reporting_group=?';$params[]=optional_text($row['reportingGroup'],120);$changedFields[]='reportingGroup';
            }
            if(array_key_exists('expenseCategory',$row)){
                $sets[]='expense_category=?';$params[]=optional_text($row['expenseCategory'],120);$changedFields[]='expenseCategory';
            }
            if($sets===[]) continue;
            $params[]=$id;$params[]=$company['id'];
            $stmt=db()->prepare('UPDATE accounts SET '.implode(',',$sets).' WHERE id=? AND company_id=?'.($onlyBlank?" AND (gifi_code IS NULL OR gifi_code='')":''));
            $stmt->execute($params);$updated+=$stmt->rowCount();
        }
        if($updated>0)audit_event($user,(string)$company['id'],'accounts.tax_mappings_updated','account',new_id('mappingbatch'),['updated'=>$updated,'standardSuggestions'=>$onlyBlank]);
        db()->commit();
    }catch(Throwable $e){if(db()->inTransaction())db()->rollBack();throw $e;}
    json_response(['updated'=>$updated]);
}

function operations_tax_report(array $company): never
{
    require_method('GET');
    $profile = (string)($_GET['profile'] ?? $company['tax_reporting_profile'] ?? 'none');
    if (!in_array($profile, ['gifi','t2125'], true)) fail('Choose a corporate or sole-proprietor reporting profile.');
    $companyId = (string)$company['id'];
    $start = safe_date($_GET['start'] ?? fiscal_period_start(canadian_today(), (string)$company['fiscal_year_end']), 'Start date');
    $end = safe_date($_GET['end'] ?? canadian_today(), 'End date');
    if ($start > $end) fail('Start date must not be after end date.');

    $field = $profile === 'gifi' ? 'gifi_code' : 't2125_line';
    $stmt = db()->prepare("SELECT a.id,a.code,a.name,a.account_type,a.$field AS tax_code,a.reporting_group,
        COALESCE(SUM(CASE WHEN je.status='posted' AND je.entry_date BETWEEN ? AND ? THEN jl.debit_cents-jl.credit_cents ELSE 0 END),0) AS period_signed_cents,
        COALESCE(SUM(CASE WHEN je.status='posted' AND je.entry_date<=? THEN jl.debit_cents-jl.credit_cents ELSE 0 END),0) AS asof_signed_cents
        FROM accounts a
        LEFT JOIN journal_lines jl ON jl.account_id=a.id
        LEFT JOIN journal_entries je ON je.id=jl.journal_entry_id
        WHERE a.company_id=?
        GROUP BY a.id,a.code,a.name,a.account_type,a.$field,a.reporting_group
        ORDER BY a.code");
    $stmt->execute([$start, $end, $end, $companyId]);

    $groups = [];
    $unmapped = [];
    $balanceCurrentEarningsCents = 0;
    foreach ($stmt->fetchAll() as $r) {
        $type = (string)$r['account_type'];
        $periodSigned = (int)$r['period_signed_cents'];
        $asOfSigned = (int)$r['asof_signed_cents'];
        // GIFI Schedule 100 is an as-of-date balance sheet. Schedule 125 is a
        // period income statement. T2125 remains a period-only report.
        $signed = $profile === 'gifi' && in_array($type, ['asset','liability','equity'], true)
            ? $asOfSigned
            : $periodSigned;
        $amount = in_array($type, ['liability','equity','income'], true) ? -$signed : $signed;
        $row = [
            'accountId'=>(string)$r['id'], 'glCode'=>(string)$r['code'], 'accountName'=>(string)$r['name'],
            'accountType'=>$type, 'taxCode'=>$r['tax_code'], 'reportingGroup'=>$r['reporting_group'], 'amountCents'=>$amount,
        ];
        if ($r['tax_code'] === null || $r['tax_code'] === '') {
            $unmapped[] = $row;
        } else {
            $key = (string)$r['tax_code'];
            if (!isset($groups[$key])) $groups[$key] = ['taxCode'=>$key,'amountCents'=>0,'accounts'=>[]];
            $groups[$key]['amountCents'] += $amount;
            $groups[$key]['accounts'][] = $row;
        }

        // Mirror Tegh's Balance Sheet logic: unclosed income and expense
        // accounts form current earnings so Schedule 100 remains internally
        // consistent even before a formal year-end closing journal is posted.
        if ($profile === 'gifi') {
            if ($type === 'income') $balanceCurrentEarningsCents += -$asOfSigned;
            elseif ($type === 'expense') $balanceCurrentEarningsCents -= $asOfSigned;
        }
    }

    if ($profile === 'gifi' && $balanceCurrentEarningsCents !== 0) {
        $key = '3600';
        if (!isset($groups[$key])) $groups[$key] = ['taxCode'=>$key,'amountCents'=>0,'accounts'=>[]];
        $groups[$key]['amountCents'] += $balanceCurrentEarningsCents;
        $groups[$key]['accounts'][] = [
            'accountId'=>'', 'glCode'=>'', 'accountName'=>'Current earnings through '.$end,
            'accountType'=>'equity', 'taxCode'=>$key, 'reportingGroup'=>'calculated',
            'amountCents'=>$balanceCurrentEarningsCents, 'calculated'=>true,
        ];
    }

    json_response(['report'=>[
        'profile'=>$profile, 'periodStart'=>$start, 'periodEnd'=>$end,
        'groups'=>array_values($groups), 'unmappedAccounts'=>$unmapped,
        'balanceCurrentEarningsCents'=>$profile === 'gifi' ? $balanceCurrentEarningsCents : 0,
        'sourceUrl'=>$profile === 'gifi' ? SR_OFFICIAL_GIFI_URL : SR_OFFICIAL_T2125_URL,
    ]]);
}

function operations_company_settings(array $user,array $company): never
{
    require_method('PUT');require_csrf();require_company_role($company,'owner');$input=request_json();$module=(string)($input['moduleMode']??$company['module_mode']??'both');if(!in_array($module,['accounting','payroll','both'],true))fail('Module selection is invalid.');$posting=(string)($input['payrollPostingMode']??$company['payroll_posting_mode']??'draft');if(!in_array($posting,['automatic','draft','none'],true))fail('Payroll posting selection is invalid.');$profile=(string)($input['taxReportingProfile']??$company['tax_reporting_profile']??'none');if(!in_array($profile,['gifi','t2125','none'],true))fail('Tax reporting profile is invalid.');db()->prepare('UPDATE companies SET module_mode=?,payroll_posting_mode=?,tax_reporting_profile=? WHERE id=?')->execute([$module,$posting,$profile,$company['id']]);audit_event($user,(string)$company['id'],'company.modules_updated','company',(string)$company['id'],['moduleMode'=>$module,'payrollPostingMode'=>$posting,'taxReportingProfile'=>$profile]);json_response(['updated'=>true]);
}

function operations_statement_controls(array $company): never
{
    require_method('GET');tegh_schema45_require();$companyId=(string)$company['id'];$bankId=clean_text($_GET['bankAccountId']??'','Bank / Credit account',64);
    $stmt=db()->prepare('SELECT ba.id,ba.name,ba.account_type,ba.masked_number,ba.currency,ba.ledger_account_id,a.code ledger_code,a.name ledger_name FROM bank_accounts ba JOIN accounts a ON a.id=ba.ledger_account_id AND a.company_id=ba.company_id WHERE ba.id=? AND ba.company_id=? AND ba.active=1');$stmt->execute([$bankId,$companyId]);$bank=$stmt->fetch();if(!$bank)fail('Choose an authorized active Bank / Credit account.',404,'statement_control_account_not_found');
    $from=trim((string)($_GET['start']??''));$to=trim((string)($_GET['end']??''));if($from!=='')$from=safe_date($from,'Statement control start');if($to!=='')$to=safe_date($to,'Statement control end');if($from!==''&&$to!==''&&$from>$to)fail('Statement control start must be on or before end.');
    $where=['company_id=?','bank_account_id=?'];$params=[$companyId,$bankId];if($from!==''){$where[]='transaction_date>=?';$params[]=$from;}if($to!==''){$where[]='transaction_date<=?';$params[]=$to;}
    $rowsStmt=db()->prepare('SELECT id,transaction_date,amount_cents,foreign_amount_cents,source_sequence,source_row_number,source_running_balance_cents,status FROM bank_transactions WHERE '.implode(' AND ',$where).' ORDER BY transaction_date,COALESCE(source_sequence,9223372036854775807),created_at,id');$rowsStmt->execute($params);$rows=$rowsStmt->fetchAll();
    $coverageStart=$rows!==[]?(string)$rows[0]['transaction_date']:($from!==''?$from:null);$coverageEnd=$rows!==[]?(string)$rows[count($rows)-1]['transaction_date']:($to!==''?$to:null);$anchorCutoff=$coverageStart??$to??'9999-12-31';
    $anchorStmt=db()->prepare("SELECT id,anchor_date,balance_cents,currency,provenance,revision,status,evidence_json FROM bank_statement_balance_anchors WHERE company_id=? AND bank_account_id=? AND anchor_date<=? AND status<>'disputed' ORDER BY anchor_date DESC,revision DESC LIMIT 1");$anchorStmt->execute([$companyId,$bankId,$anchorCutoff]);$anchor=$anchorStmt->fetch();
    $opening=$anchor?(int)$anchor['balance_cents']:null;$running=$opening;$moneyIn=0;$moneyOut=0;$mapped=[];$orderVerified=true;
    foreach($rows as $row){$amount=(int)($row['foreign_amount_cents']??$row['amount_cents']);if($amount>0)$moneyIn+=$amount;else$moneyOut+=abs($amount);$source=$row['source_running_balance_cents']===null?null:(int)$row['source_running_balance_cents'];if($running!==null)$running+=$amount;$shown=$source??$running;if($source===null&&$running===null)$orderVerified=false;$mapped[]=['transactionId'=>(string)$row['id'],'date'=>(string)$row['transaction_date'],'amountCents'=>$amount,'runningBalanceCents'=>$shown,'runningBalanceSource'=>$source!==null?'source':($shown!==null?'calculated':'unavailable'),'sourceSequence'=>$row['source_sequence']===null?null:(int)$row['source_sequence'],'sourceRow'=>$row['source_row_number']===null?null:(int)$row['source_row_number'],'status'=>(string)$row['status']];}
    $calculated=$opening===null?null:$opening+$moneyIn-$moneyOut;
    $closingStmt=db()->prepare("SELECT id,anchor_date,balance_cents,currency,provenance,revision,status,evidence_json FROM bank_statement_balance_anchors WHERE company_id=? AND bank_account_id=? AND anchor_date>=? AND status<>'disputed' ORDER BY anchor_date,revision DESC LIMIT 1");$closingStmt->execute([$companyId,$bankId,$coverageEnd??$anchorCutoff]);$closingAnchor=$closingStmt->fetch();$statementClosing=$closingAnchor?(int)$closingAnchor['balance_cents']:null;$difference=$calculated!==null&&$statementClosing!==null?$statementClosing-$calculated:null;
    $bookAsOf=$to!==''?$to:'9999-12-31';$book=operations_bank_balance($companyId,(string)$bank['ledger_account_id'],$bookAsOf);
    $receiptStmt=db()->prepare('SELECT id,import_batch_id,coverage_start,coverage_end,currency,parsed_count,selected_count,existing_count,invalid_count,omitted_count,money_in_cents,money_out_cents,source_opening_cents,calculated_closing_cents,source_closing_cents,difference_cents,prior_statement_balance_cents,projected_statement_balance_cents,book_balance_before_cents,book_balance_after_cents,completeness_state,result_json,created_at FROM bank_import_control_receipts WHERE company_id=? AND bank_account_id=? ORDER BY created_at DESC,id DESC LIMIT 1');$receiptStmt->execute([$companyId,$bankId]);$receipt=$receiptStmt->fetch();
    $receiptOut=$receipt?['id'=>(string)$receipt['id'],'batchId'=>$receipt['import_batch_id'],'coverageStart'=>$receipt['coverage_start'],'coverageEnd'=>$receipt['coverage_end'],'currency'=>(string)$receipt['currency'],'parsedCount'=>(int)$receipt['parsed_count'],'selectedCount'=>(int)$receipt['selected_count'],'existingCount'=>(int)$receipt['existing_count'],'invalidCount'=>(int)$receipt['invalid_count'],'omittedCount'=>(int)$receipt['omitted_count'],'moneyInCents'=>(int)$receipt['money_in_cents'],'moneyOutCents'=>(int)$receipt['money_out_cents'],'sourceOpeningCents'=>$receipt['source_opening_cents']===null?null:(int)$receipt['source_opening_cents'],'calculatedClosingCents'=>$receipt['calculated_closing_cents']===null?null:(int)$receipt['calculated_closing_cents'],'sourceClosingCents'=>$receipt['source_closing_cents']===null?null:(int)$receipt['source_closing_cents'],'differenceCents'=>$receipt['difference_cents']===null?null:(int)$receipt['difference_cents'],'priorStatementBalanceCents'=>$receipt['prior_statement_balance_cents']===null?null:(int)$receipt['prior_statement_balance_cents'],'projectedStatementBalanceCents'=>$receipt['projected_statement_balance_cents']===null?null:(int)$receipt['projected_statement_balance_cents'],'bookBalanceBeforeCents'=>(int)$receipt['book_balance_before_cents'],'bookBalanceAfterCents'=>(int)$receipt['book_balance_after_cents'],'completenessState'=>(string)$receipt['completeness_state'],'createdAt'=>(string)$receipt['created_at']]:null;
    json_response(['account'=>['id'=>(string)$bank['id'],'name'=>(string)$bank['name'],'accountType'=>(string)$bank['account_type'],'maskedNumber'=>(string)($bank['masked_number']??''),'currency'=>(string)$bank['currency'],'ledgerAccountId'=>(string)$bank['ledger_account_id'],'ledgerLabel'=>(string)$bank['ledger_code'].' — '.(string)$bank['ledger_name']],'coverageStart'=>$coverageStart,'coverageEnd'=>$coverageEnd,'statementOpeningCents'=>$opening,'moneyInCents'=>$moneyIn,'moneyOutCents'=>$moneyOut,'calculatedStatementClosingCents'=>$calculated,'statementClosingCents'=>$statementClosing,'differenceCents'=>$difference,'bookBalanceCents'=>$book,'balanceState'=>$opening===null?'history_gap':($statementClosing===null?'balance_check_unavailable':($difference===0?'checks_passed_review_required':'difference_found')),'orderVerified'=>$orderVerified,'openingEvidence'=>$anchor?['anchorDate'=>(string)$anchor['anchor_date'],'provenance'=>(string)$anchor['provenance'],'revision'=>(int)$anchor['revision']]:null,'closingEvidence'=>$closingAnchor?['anchorDate'=>(string)$closingAnchor['anchor_date'],'provenance'=>(string)$closingAnchor['provenance'],'revision'=>(int)$closingAnchor['revision']]:null,'rows'=>$mapped,'lastImportReceipt'=>$receiptOut]);
}

function operations_payroll_verification(array $user,array $company): never
{
    require_company_permission($company,'payroll.view');
    $companyId=(string)$company['id'];
    if(request_method()==='GET'){
        $runId=clean_text($_GET['runId']??'','Payroll run',64);
        $stmt=db()->prepare('SELECT * FROM payroll_runs WHERE id=? AND company_id=?');$stmt->execute([$runId,$companyId]);$run=$stmt->fetch();if(!$run)fail('Payroll run not found.',404,'payroll_run_not_found');
        $stmt=db()->prepare('SELECT pri.*,pe.employee_number,pe.first_name,pe.last_name,pe.province_of_employment FROM payroll_run_items pri JOIN payroll_employees pe ON pe.id=pri.employee_id WHERE pri.payroll_run_id=? ORDER BY pe.last_name,pe.first_name');$stmt->execute([$runId]);
        $items=array_map(static fn(array $r):array=>['id'=>(string)$r['id'],'employeeNumber'=>(string)$r['employee_number'],'employeeName'=>(string)$r['first_name'].' '.(string)$r['last_name'],'province'=>(string)$r['province_of_employment'],'grossPayCents'=>(int)$r['gross_pay_cents'],'pensionablePayCents'=>(int)$r['pensionable_pay_cents'],'insurablePayCents'=>(int)$r['insurable_pay_cents'],'employeeCppCents'=>(int)$r['employee_cpp_cents'],'employeeCpp2Cents'=>(int)$r['employee_cpp2_cents'],'employeeEiCents'=>(int)$r['employee_ei_cents'],'estimatedIncomeTaxCents'=>(int)$r['estimated_income_tax_cents'],'verifiedIncomeTaxCents'=>$r['verified_income_tax_cents']===null?null:(int)$r['verified_income_tax_cents'],'verificationStatus'=>(string)$r['verification_status']],$stmt->fetchAll());
        json_response(['run'=>['id'=>$runId,'periodStart'=>(string)$run['period_start'],'periodEnd'=>(string)$run['period_end'],'payDate'=>(string)$run['pay_date'],'frequency'=>(string)$run['frequency'],'status'=>(string)$run['status'],'calculationVersion'=>(string)$run['calculation_version'],'verificationReference'=>$run['verification_reference']!==null?(string)$run['verification_reference']:null],'items'=>$items,'calculatorUrl'=>SR_OFFICIAL_PAYROLL_CALCULATOR_URL]);
    }
    require_method('POST');require_csrf();require_company_role($company,'owner','bookkeeper');$input=request_json();$runId=clean_text($input['runId']??'','Payroll run',64);$itemId=trim((string)($input['itemId']??''))?:null;$method=(string)($input['method']??'official_calculator');if(!in_array($method,['formula','official_calculator'],true))fail('Verification method is invalid.');
    $stmt=db()->prepare('SELECT id,status FROM payroll_runs WHERE id=? AND company_id=?');$stmt->execute([$runId,$companyId]);$run=$stmt->fetch();if(!$run)fail('Payroll run not found.',404,'payroll_run_not_found');
    if($itemId!==null){$stmt=db()->prepare('SELECT * FROM payroll_run_items WHERE id=? AND payroll_run_id=? FOR UPDATE');$stmt->execute([$itemId,$runId]);$item=$stmt->fetch();if(!$item)fail('Payroll item not found.',404,'payroll_item_not_found');}else $item=null;
    $cpp=isset($input['employeeCppCents'])?safe_cents($input['employeeCppCents'],'CPP',true):null;$cpp2=isset($input['employeeCpp2Cents'])?safe_cents($input['employeeCpp2Cents'],'CPP2',true):null;$ei=isset($input['employeeEiCents'])?safe_cents($input['employeeEiCents'],'EI',true):null;$tax=isset($input['incomeTaxCents'])?safe_cents($input['incomeTaxCents'],'Income tax',true):null;$difference=0;
    if($item){foreach([['employee_cpp_cents',$cpp],['employee_cpp2_cents',$cpp2],['employee_ei_cents',$ei],['estimated_income_tax_cents',$tax]] as [$field,$value])if($value!==null)$difference+=abs((int)$item[$field]-$value);}
    db()->beginTransaction();try{
        db()->prepare('INSERT INTO payroll_verifications (id,company_id,payroll_run_id,payroll_run_item_id,method,calculator_url,employee_cpp_cents,employee_cpp2_cents,employee_ei_cents,income_tax_cents,difference_cents,note,verified_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')->execute([new_id('payverify'),$companyId,$runId,$itemId,$method,$method==='official_calculator'?SR_OFFICIAL_PAYROLL_CALCULATOR_URL:null,$cpp,$cpp2,$ei,$tax,$difference,optional_text($input['note']??null,1000)??'',$user['id']]);
        if($itemId!==null){$status=$method==='official_calculator'?($difference<=2?'official_verified':'difference'):'formula_verified';if($tax!==null&&(string)$run['status']==='draft'){$item['verified_income_tax_cents']=$tax;$item['net_pay_cents']=(int)$item['gross_pay_cents']-(int)$item['employee_cpp_cents']-(int)$item['employee_cpp2_cents']-(int)$item['employee_ei_cents']-$tax-(int)$item['other_deductions_cents'];if($item['net_pay_cents']<0)fail('Verified deductions exceed gross pay.');db()->prepare('UPDATE payroll_run_items SET verified_income_tax_cents=?,net_pay_cents=?,verification_status=?,locked_hash=? WHERE id=?')->execute([$tax,$item['net_pay_cents'],$status,payroll_item_integrity_hash($item),$itemId]);payroll_recalculate_run_totals($runId);}else db()->prepare('UPDATE payroll_run_items SET verification_status=? WHERE id=?')->execute([$status,$itemId]);}
        audit_event($user,$companyId,'payroll.calculation_verified','payroll_run',$runId,['method'=>$method,'itemId'=>$itemId,'differenceCents'=>$difference]);db()->commit();
    }catch(Throwable $e){if(db()->inTransaction())db()->rollBack();throw $e;}
    json_response(['verified'=>true,'differenceCents'=>$difference,'status'=>$difference<=2?'verified':'difference']);
}

function handle_operations(string $action): never
{
    $user=require_user();$company=require_company($user);
    match($action){
        'workspace'=>operations_workspace($user,$company),
        'statement-preview'=>request_method()==='GET'?operations_statement_preview_get($company):(request_method()==='PUT'?operations_statement_preview_update($user,$company):(request_method()==='DELETE'?operations_statement_preview_delete($user,$company):operations_statement_preview($user,$company))),
        'statement-approve'=>operations_statement_approve($user,$company),
        'statement-controls'=>operations_statement_controls($company),
        'period-locks'=>operations_period_locks($user,$company),
        'bank-bulk'=>operations_bulk_bank($user,$company),
        'bank-ledger'=>operations_bank_ledger($company),
        'reconciliation-workspace'=>operations_reconciliation_workspace_v2($company),
        'reconciliation-position'=>operations_reconciliation_position_r122($company),
        'control-balances'=>operations_control_balances_r122($company),
        'reconciliation-suggestions'=>operations_reconciliation_suggestions($company),
        'reconciliation-match'=>operations_reconciliation_match($user,$company),
        'reconciliation-match-bulk'=>operations_reconciliation_match_bulk($user,$company),
        'reconciliation-complete'=>operations_reconciliation_complete($user,$company),
        'review-payment-suggestions'=>operations_review_payment_suggestions($company),
        'reconciliation-unmatch'=>operations_reconciliation_unmatch($user,$company),
        'reconciliation-report'=>operations_reconciliation_report($user,$company),
        'reconciliation-reopen'=>operations_reconciliation_reopen($user,$company),
        'rates'=>operations_rates($user,$company),
        'levy-profile'=>operations_levy_profile($user,$company),
        'levy-rates'=>operations_levy_rates($user,$company),
        'levy-calculate'=>operations_levy_calculate($company),
        'account-mappings'=>operations_account_mappings($user,$company),
        'tax-report'=>operations_tax_report($company),
        'company-settings'=>operations_company_settings($user,$company),
        'company-delete'=>operations_company_delete($user,$company),
        'payroll-verification'=>operations_payroll_verification($user,$company),
        default=>fail('Operations route not found.',404,'route_not_found'),
    };
}
