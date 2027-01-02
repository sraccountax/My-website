<?php
declare(strict_types=1);

// Stage B: Bank reconciliation (workspace, suggestions, matching, reports, reopen). Moved unchanged from operations.php, which loads this file.

function operations_reconciliation_workspace_v2(array $company): never
{
    require_method('GET');
    $bankId=clean_text($_GET['bankAccountId']??'','Financial account',64);
    $start=safe_date($_GET['start']??date('Y-m-01'),'From date');$end=safe_date($_GET['end']??canadian_today(),'To date');
    if(($_GET['includeMatched']??'')==='1'){
        require_company_permission($company,'banking.view');
        $ids=[$bankId];if($bankId==='all'){$q=db()->prepare("SELECT id FROM bank_accounts WHERE company_id=? AND active=1 AND account_type IN ('bank','credit_card') ORDER BY name,id");$q->execute([$company['id']]);$ids=array_column($q->fetchAll(),'id');}
        $result=['bankSide'=>[],'bookSide'=>[],'matchGroups'=>[],'suggestions'=>[]];
        foreach($ids as $id){$data=operations_reconciliation_workspace_data($company,(string)$id,$start,$end);$data['bookSide']=array_merge($data['bookSide'],operations_reconciliation_matched_books($company,(string)$id,$start,$end));foreach(['bankSide','bookSide','matchGroups','suggestions'] as $key)foreach($data[$key]??[] as $row){$row['bankAccountId']=(string)$id;$result[$key][]=$row;}}
        json_response($result);
    }
    json_response(operations_reconciliation_workspace_data($company,$bankId,$start,$end));
}

/**
 * Add human-readable source evidence to book rows without changing accounting
 * eligibility. These values are presentation/ranking hints only; commit-time
 * authority remains the journal and bank records selected by ID.
 *
 * @param array<int,array<string,mixed>> $rows
 * @return array<int,array<string,mixed>>
 */
function operations_reconciliation_matched_books(array $company,string $bankId,string $start,string $end): array
{
    $q=db()->prepare("SELECT je.id journalEntryId,je.entry_date date,je.memo description,je.source_type sourceType,v.voucher_number transactionNumber,g.id matchGroupId,SUM(jl.debit_cents-jl.credit_cents) amountCents FROM bank_match_groups g JOIN bank_match_book_items bi ON bi.match_group_id=g.id JOIN journal_entries je ON je.id=bi.journal_entry_id AND je.company_id=g.company_id JOIN bank_accounts ba ON ba.id=g.bank_account_id AND ba.company_id=g.company_id JOIN journal_lines jl ON jl.journal_entry_id=je.id AND jl.account_id=ba.ledger_account_id LEFT JOIN vouchers v ON v.company_id=je.company_id AND v.source_type=je.source_type AND v.source_id=je.source_id WHERE g.company_id=? AND g.bank_account_id=? AND g.status='matched' AND je.entry_date BETWEEN ? AND ? GROUP BY je.id,je.entry_date,je.memo,je.source_type,v.voucher_number,g.id ORDER BY je.entry_date,je.id");
    $q->execute([$company['id'],$bankId,$start,$end]);$rows=$q->fetchAll();foreach($rows as &$row){$row['amountCents']=(int)$row['amountCents'];$row['matched']=true;}unset($row);return $rows;
}

function operations_reconciliation_book_evidence(string $companyId,array $rows): array
{
    $invoiceIds=[];$billIds=[];$paymentIds=[];
    foreach($rows as $row){$type=(string)($row['sourceType']??'');$id=trim((string)($row['sourceId']??''));if($id==='')continue;
        if(in_array($type,['invoice','invoice_reversal'],true))$invoiceIds[$id]=true;
        elseif(in_array($type,['bill','bill_reversal'],true))$billIds[$id]=true;
        elseif(in_array($type,['customer_payment','customer_payment_reversal','vendor_payment','vendor_payment_reversal'],true))$paymentIds[$id]=true;
    }
    $evidence=[];
    $load=static function(array $ids,string $sql,string $kind)use($companyId,&$evidence):void{
        if(!$ids)return;$keys=array_keys($ids);$q=db()->prepare(str_replace(':ids',implode(',',array_fill(0,count($keys),'?')),$sql));$q->execute(array_merge([$companyId],$keys));foreach($q->fetchAll() as $row)$evidence[$kind.':'.(string)$row['id']]=['counterparty'=>(string)($row['counterparty']??''),'sourceReference'=>(string)($row['source_reference']??'')];
    };
    $load($invoiceIds,"SELECT i.id,c.name counterparty,i.number source_reference FROM invoices i JOIN customers c ON c.id=i.customer_id AND c.company_id=i.company_id WHERE i.company_id=? AND i.id IN (:ids)",'invoice');
    $load($billIds,"SELECT b.id,v.name counterparty,b.number source_reference FROM bills b JOIN vendors v ON v.id=b.vendor_id AND v.company_id=b.company_id WHERE b.company_id=? AND b.id IN (:ids)",'bill');
    $load($paymentIds,"SELECT pp.id,COALESCE(c.name,v.name,'') counterparty,pp.reference source_reference FROM party_payments pp LEFT JOIN customers c ON pp.payment_type='customer' AND c.id=pp.party_id AND c.company_id=pp.company_id LEFT JOIN vendors v ON pp.payment_type='vendor' AND v.id=pp.party_id AND v.company_id=pp.company_id WHERE pp.company_id=? AND pp.id IN (:ids)",'payment');
    foreach($rows as &$row){$type=(string)($row['sourceType']??'');$id=(string)($row['sourceId']??'');$kind=in_array($type,['invoice','invoice_reversal'],true)?'invoice':(in_array($type,['bill','bill_reversal'],true)?'bill':(in_array($type,['customer_payment','customer_payment_reversal','vendor_payment','vendor_payment_reversal'],true)?'payment':''));$hint=$kind!==''?($evidence[$kind.':'.$id]??[]):[];$row['counterparty']=(string)($hint['counterparty']??(str_starts_with($type,'payroll')?'Payroll':''));$row['sourceReference']=(string)($hint['sourceReference']??'');}unset($row);
    return $rows;
}

function operations_reconciliation_workspace_data(array $company, string $bankId, string $start, string $end, bool $enforceUserPermission = true): array
{
    if($enforceUserPermission)require_company_permission($company,'banking.view');
    $companyId=(string)$company['id'];
    if($start>$end)fail('From date cannot be after To date.');
    $q=db()->prepare("SELECT * FROM bank_accounts WHERE id=? AND company_id=? AND account_type IN ('bank','credit_card') AND active=1");
    $q->execute([$bankId,$companyId]);$bank=$q->fetch();if(!$bank)fail('Choose a valid financial account.');

    $q=db()->prepare("SELECT bt.id,bt.transaction_date,bt.description,bt.normalized_merchant,bt.reference,bt.amount_cents,bt.status,bt.import_batch_id,bt.journal_entry_id,bt.foreign_amount_cents,bt.currency,bt.remarks,
      (SELECT g.id FROM bank_match_bank_items bi JOIN bank_match_groups g ON g.id=bi.match_group_id WHERE bi.bank_transaction_id=bt.id AND g.status='matched' ORDER BY g.matched_at DESC LIMIT 1) active_match_group_id,
      CASE WHEN bt.status='posted' AND bt.journal_entry_id IS NOT NULL THEN 1 ELSE 0 END direct_accounting_link,
      ".(function_exists('r186_document_link_sql')&&schema_table_exists('party_payments')&&schema_table_exists('party_payment_applications')?r186_document_link_sql('bt'):'0')." linked_document,
      CASE WHEN EXISTS(SELECT 1 FROM reconciliation_items ri JOIN reconciliations r ON r.id=ri.reconciliation_id WHERE ri.bank_transaction_id=bt.id AND r.status='complete') THEN 1 ELSE 0 END reconciled
      FROM bank_transactions bt WHERE bt.company_id=? AND bt.bank_account_id=? AND bt.transaction_date BETWEEN ? AND ? AND bt.status NOT IN ('duplicate','excluded') ORDER BY bt.transaction_date,bt.created_at,COALESCE(bt.source_sequence,bt.source_row_number,0),bt.id");
    $q->execute([$companyId,$bankId,$start,$end]);
    $bankSide=array_map(static fn(array $r):array=>[
        'id'=>(string)$r['id'],'date'=>(string)$r['transaction_date'],'description'=>(string)$r['description'],'normalizedMerchant'=>(string)($r['normalized_merchant']??''),'reference'=>$r['reference'],
        'amountCents'=>(int)$r['amount_cents'],'foreignAmountCents'=>(int)$r['foreign_amount_cents'],'currency'=>(string)$r['currency'],'remarks'=>(string)($r['remarks']??''),'status'=>(string)$r['status'],'matched'=>$r['active_match_group_id']!==null,
        'matchGroupId'=>$r['active_match_group_id'],'directAccountingLink'=>(bool)$r['direct_accounting_link'],
        'linkedJournalEntryId'=>$r['journal_entry_id']!==null?(string)$r['journal_entry_id']:null,'reconciled'=>(bool)$r['reconciled'],'linkedDocument'=>(bool)$r['linked_document'],
        'indicator'=>$r['import_batch_id']!==null?'imported':'manual'
    ],$q->fetchAll());

    // Book Side is based on accounting eligibility, not source origin. A posted
    // financial-account line created by Bank Review is still a real book entry
    // and must be available for reconciliation against its source statement row.
    $q=db()->prepare("SELECT je.id,je.entry_date,je.source_type,je.source_id,je.memo,SUM(jl.debit_cents-jl.credit_cents) bank_impact_cents,v.voucher_number,
      (SELECT linked_bt.id FROM bank_transactions linked_bt WHERE linked_bt.company_id=je.company_id AND linked_bt.bank_account_id=? AND linked_bt.journal_entry_id=je.id AND linked_bt.status='posted' ORDER BY linked_bt.created_at LIMIT 1) direct_bank_transaction_id
      FROM journal_entries je JOIN journal_lines jl ON jl.journal_entry_id=je.id
      LEFT JOIN vouchers v ON v.company_id=je.company_id AND v.source_type=je.source_type AND v.source_id=je.source_id
      WHERE je.company_id=? AND je.status='posted' AND jl.account_id=? AND je.entry_date BETWEEN ? AND ?
        AND je.source_type NOT IN ('bank_reconciliation_adjustment','bank_reconciliation_adjustment_reversal','opening_balance')
        AND NOT EXISTS(SELECT 1 FROM bank_match_book_items bmi JOIN bank_match_groups g ON g.id=bmi.match_group_id WHERE bmi.journal_entry_id=je.id AND g.company_id=je.company_id AND g.bank_account_id=? AND g.status='matched')
        AND NOT EXISTS(SELECT 1 FROM bank_transactions rbt JOIN reconciliation_items ri ON ri.bank_transaction_id=rbt.id JOIN reconciliations rr ON rr.id=ri.reconciliation_id WHERE rbt.company_id=je.company_id AND rbt.bank_account_id=? AND rbt.journal_entry_id=je.id AND rr.status='complete')
      GROUP BY je.id,je.entry_date,je.source_type,je.source_id,je.memo,v.voucher_number ORDER BY je.entry_date,je.created_at");
    $q->execute([$bankId,$companyId,$bank['ledger_account_id'],$start,$end,$bankId,$bankId]);
    $bookSide=array_map(static fn(array $r):array=>[
        'journalEntryId'=>(string)$r['id'],'date'=>(string)$r['entry_date'],'sourceType'=>(string)$r['source_type'],'sourceId'=>$r['source_id'],
        'description'=>(string)$r['memo'],'transactionNumber'=>$r['voucher_number'],'amountCents'=>(int)$r['bank_impact_cents'],
        'matched'=>false,'matchGroupId'=>null,'directBankTransactionId'=>$r['direct_bank_transaction_id']!==null?(string)$r['direct_bank_transaction_id']:null
    ],$q->fetchAll());
    $bookSide=operations_reconciliation_book_evidence($companyId,$bookSide);

    $bookById=[];foreach($bookSide as $row)$bookById[(string)$row['journalEntryId']]=$row;
    $suggestions=[];$suggestedBank=[];$suggestedBook=[];$reservedBank=[];$reservedBook=[];
    foreach($bankSide as $row){$jid=trim((string)($row['linkedJournalEntryId']??''));if(!empty($row['directAccountingLink'])&&$jid!==''){$reservedBank[(string)$row['id']]=true;$reservedBook[$jid]=true;}}
    foreach($bookSide as $row){$bid=trim((string)($row['directBankTransactionId']??''));if($bid!==''){$reservedBook[(string)$row['journalEntryId']]=true;$reservedBank[$bid]=true;}}
    foreach($bankSide as $bankRow){
        if($bankRow['matched']||$bankRow['reconciled']||!$bankRow['directAccountingLink']||$bankRow['linkedJournalEntryId']===null)continue;
        $jid=(string)$bankRow['linkedJournalEntryId'];$bookRow=$bookById[$jid]??null;if(!$bookRow)continue;
        if((int)$bookRow['amountCents']!==(int)$bankRow['amountCents'])continue;
        $suggestions[]=['kind'=>'exact_source','bankTransactionId'=>(string)$bankRow['id'],'journalEntryId'=>$jid,'score'=>100,'reason'=>'Exact source link · same financial account and amount'];
        $suggestedBank[(string)$bankRow['id']]=true;$suggestedBook[$jid]=true;
    }
    foreach($bankSide as $bankRow){
        if($bankRow['matched']||$bankRow['reconciled']||isset($suggestedBank[(string)$bankRow['id']])||isset($reservedBank[(string)$bankRow['id']]))continue;
        foreach($bookSide as $bookRow){
            $jid=(string)$bookRow['journalEntryId'];if(isset($suggestedBook[$jid])||isset($reservedBook[$jid]))continue;$evidence=operations_reconciliation_pair_evidence($bankRow,$bookRow);if($evidence===null)continue;
            $suggestions[]=['kind'=>$evidence['kind'],'bankTransactionId'=>(string)$bankRow['id'],'journalEntryId'=>$jid,'score'=>$evidence['score'],'reason'=>$evidence['reason']];
            $suggestedBank[(string)$bankRow['id']]=true;$suggestedBook[$jid]=true;break;
        }
    }

    $q=db()->prepare("SELECT g.id,g.status,g.bank_amount_cents,g.book_amount_cents,g.adjustment_journal_entry_id,g.adjustment_reversal_journal_entry_id,g.matched_at,
        g.unreconciled_at,g.unreconcile_reason_code,g.unreconcile_reason,mu.display_name matched_by_name,uu.display_name unreconciled_by_name
      FROM bank_match_groups g LEFT JOIN users mu ON mu.id=g.matched_by LEFT JOIN users uu ON uu.id=g.unreconciled_by
      WHERE g.company_id=? AND g.bank_account_id=? ORDER BY g.matched_at DESC LIMIT 200");
    $q->execute([$companyId,$bankId]);
    $matchGroups=array_map(static fn(array $r):array=>[
        'id'=>(string)$r['id'],'status'=>(string)$r['status'],'bankAmountCents'=>(int)$r['bank_amount_cents'],'bookAmountCents'=>(int)$r['book_amount_cents'],
        'hasAdjustment'=>$r['adjustment_journal_entry_id']!==null,'hasAdjustmentReversal'=>$r['adjustment_reversal_journal_entry_id']!==null,
        'matchedAt'=>$r['matched_at'],'matchedBy'=>$r['matched_by_name'],'unreconciledAt'=>$r['unreconciled_at'],'unreconciledBy'=>$r['unreconciled_by_name'],'unreconcileReasonCode'=>$r['unreconcile_reason_code'],'unreconcileReason'=>$r['unreconcile_reason']
    ],$q->fetchAll());
    $availableBank=count(array_filter($bankSide,static fn($r)=>!$r['matched']&&!$r['reconciled']));
    return ['account'=>['id'=>$bankId,'name'=>(string)$bank['name'],'currency'=>(string)$bank['currency'],'accountType'=>(string)$bank['account_type']],'start'=>$start,'end'=>$end,'bankSide'=>$bankSide,'bookSide'=>$bookSide,'suggestions'=>$suggestions,'matchGroups'=>$matchGroups,'summary'=>['bankItems'=>count($bankSide),'availableBankItems'=>$availableBank,'bookEntries'=>count($bookSide),'matchedGroups'=>count(array_filter($matchGroups,static fn($g)=>$g['status']==='matched')),'suggestedMatches'=>count($suggestions)]];
}

function operations_reconciliation_match_score(array $bankRows,array $bookRows,string $kind,string $reason,?int $evidenceScore=null): array
{
    $bankTotal=array_sum(array_map(static fn(array $r):int=>(int)$r['amountCents'],$bankRows));
    $bookTotal=array_sum(array_map(static fn(array $r):int=>(int)$r['amountCents'],$bookRows));
    $dates=[];
    foreach($bankRows as $r)$dates[]=(string)$r['date'];foreach($bookRows as $r)$dates[]=(string)$r['date'];
    sort($dates);$dateDifferenceDays=count($dates)>1?(int)round((strtotime(end($dates))-strtotime($dates[0]))/86400):0;
    if($evidenceScore!==null)$score=$evidenceScore;
    elseif($kind==='exact_source')$score=100;
    elseif($kind==='reference')$score=max(88,98-min(10,$dateDifferenceDays));
    elseif($kind==='identity')$score=max(82,94-min(12,$dateDifferenceDays));
    elseif($kind==='description')$score=max(76,89-min(14,$dateDifferenceDays));
    elseif($kind==='amount_date')$score=max(70,94-min(18,$dateDifferenceDays*4));
    else $score=max(66,88-min(18,$dateDifferenceDays*3));
    $tiers=operations_reconciliation_score_tiers($kind,$reason,$dateDifferenceDays,$bankTotal===$bookTotal);
    return [
        'id'=>'proposal_'.substr(hash('sha256',implode('|',array_map(static fn($r)=>(string)$r['id'],$bankRows)).'::'.implode('|',array_map(static fn($r)=>(string)$r['journalEntryId'],$bookRows))),0,18),
        'kind'=>$kind,'confidence'=>$score>=96?'exact':($score>=82?'strong':'likely'),'score'=>$score,'reason'=>$reason,
        'bankTransactionIds'=>array_values(array_map(static fn($r)=>(string)$r['id'],$bankRows)),
        'journalEntryIds'=>array_values(array_map(static fn($r)=>(string)$r['journalEntryId'],$bookRows)),
        'bankTotalCents'=>$bankTotal,'bookTotalCents'=>$bookTotal,'differenceCents'=>$bankTotal-$bookTotal,
        'dateDifferenceDays'=>$dateDifferenceDays,'scoreTiers'=>$tiers,'bankRows'=>$bankRows,'bookRows'=>$bookRows,
    ];
}

/** @return array{amount:int,reference:int,identity:int,description:int,dateProximity:int} */
function operations_reconciliation_score_tiers(string $kind,string $reason,int $dateDifferenceDays,bool $exactAmount): array
{
    return [
        'amount'=>$exactAmount?100:0,
        'reference'=>in_array($kind,['exact_source','reference'],true)?100:0,
        'identity'=>$kind==='identity'?100:(str_contains(mb_strtolower($reason),'customer')||str_contains(mb_strtolower($reason),'vendor')?75:0),
        'description'=>$kind==='description'?100:0,
        'dateProximity'=>max(0,100-min(100,$dateDifferenceDays*10)),
    ];
}

function operations_persist_reconciliation_proposals(string $companyId,string $bankId,string $start,string $end,array $proposals): int
{
    if(!schema_table_exists('reconciliation_match_proposals'))return 0;
    $stmt=db()->prepare("INSERT INTO reconciliation_match_proposals (id,company_id,bank_account_id,period_start,period_end,proposal_hash,match_kind,score,score_tiers_json,bank_transaction_ids_json,journal_entry_ids_json,bank_total_cents,book_total_cents,difference_cents,reason,evidence_json,status,first_seen_at,last_seen_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'open',UTC_TIMESTAMP(),UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE score=VALUES(score),score_tiers_json=VALUES(score_tiers_json),difference_cents=VALUES(difference_cents),reason=VALUES(reason),evidence_json=VALUES(evidence_json),status='open',last_seen_at=UTC_TIMESTAMP()");
    $persisted=0;
    foreach($proposals as $proposal){
        $hash=hash('sha256',json_encode([$companyId,$bankId,$start,$end,$proposal['bankTransactionIds'],$proposal['journalEntryIds']],JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));
        $evidence=['proposalId'=>$proposal['id'],'confidence'=>$proposal['confidence'],'dateDifferenceDays'=>$proposal['dateDifferenceDays'],'conflicts'=>$proposal['conflicts']??[],'selectedByDefault'=>$proposal['selectedByDefault']??false];
        $stmt->execute([new_id('rproposal'),$companyId,$bankId,$start,$end,$hash,$proposal['kind'],(int)$proposal['score'],json_encode($proposal['scoreTiers'],JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR),json_encode($proposal['bankTransactionIds'],JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR),json_encode($proposal['journalEntryIds'],JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR),(int)$proposal['bankTotalCents'],(int)$proposal['bookTotalCents'],(int)$proposal['differenceCents'],mb_substr((string)$proposal['reason'],0,500),json_encode($evidence,JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR)]);$persisted++;
    }
    return $persisted;
}

function operations_reconciliation_normalize_evidence(string $value): string
{
    $value=mb_strtolower(trim($value));$value=(string)preg_replace('/[^\pL\pN]+/u',' ',$value);
    $value=(string)preg_replace('/\b(?:online|purchase|payment|paid|debit|credit|card|visa|mastercard|interac|etransfer|transfer|deposit|withdrawal|pos|terminal|reference|ref)\b/u',' ',$value);
    return trim((string)preg_replace('/\s+/u',' ',$value));
}

/** @return array<int,string> */
function operations_reconciliation_reference_tokens(string $value): array
{
    preg_match_all('/\b(?=[A-Z0-9-]{4,}\b)(?=[A-Z0-9-]*\d)[A-Z0-9]+(?:-[A-Z0-9]+)*\b/i',$value,$matches);
    $out=[];foreach($matches[0]??[] as $token){$normalized=strtoupper(str_replace('-','',(string)$token));if(strlen($normalized)>=4)$out[$normalized]=true;}return array_keys($out);
}

function operations_reconciliation_text_similarity(string $left,string $right): float
{
    $a=operations_reconciliation_normalize_evidence($left);$b=operations_reconciliation_normalize_evidence($right);if($a===''||$b==='')return 0.0;if($a===$b)return 1.0;
    $at=array_values(array_unique(array_filter(preg_split('/\s+/u',$a)?:[],static fn($v)=>mb_strlen((string)$v)>=3)));$bt=array_values(array_unique(array_filter(preg_split('/\s+/u',$b)?:[],static fn($v)=>mb_strlen((string)$v)>=3)));$union=array_values(array_unique(array_merge($at,$bt)));$jaccard=$union?count(array_intersect($at,$bt))/count($union):0.0;
    $aa=substr($a,0,255);$bb=substr($b,0,255);$max=max(strlen($aa),strlen($bb));$edit=$max?max(0.0,1.0-levenshtein($aa,$bb)/$max):0.0;
    return max($jaccard,$edit*.85);
}

/**
 * Find a bounded, deterministic set of same-direction row groups whose integer-
 * cent total equals the target. This is candidate generation only: the commit
 * service still locks and revalidates every row and exact total.
 *
 * @return array<int,array<int,array<string,mixed>>>
 */
function operations_reconciliation_group_subsets(array $rows,int $target,int $maxSize=4,int $maxRows=24,int $maxResults=12): array
{
    if($target===0)return [];$maxSize=max(2,min(6,$maxSize));$maxRows=max(2,min(40,$maxRows));$maxResults=max(1,min(40,$maxResults));
    $eligible=array_values(array_filter($rows,static function($row)use($target):bool{
        if(!is_array($row))return false;$amount=(int)($row['amountCents']??0);
        return $amount!==0&&(($target<0)===($amount<0))&&abs($amount)<=abs($target);
    }));
    $eligible=array_slice($eligible,0,$maxRows);$results=[];$walk=null;
    $walk=static function(int $start,array $chosen,int $sum)use(&$walk,&$results,$eligible,$target,$maxSize,$maxResults):void{
        if(count($results)>=$maxResults)return;
        for($index=$start,$count=count($eligible);$index<$count;$index++){
            $row=$eligible[$index];$nextSum=$sum+(int)$row['amountCents'];$next=$chosen;$next[]=$row;$size=count($next);
            if($nextSum===$target){if($size>=2)$results[]=$next;if(count($results)>=$maxResults)return;continue;}
            if($size>=$maxSize)continue;
            if(($target>0&&$nextSum>=$target)||($target<0&&$nextSum<=$target))continue;
            $walk($index+1,$next,$nextSum);
            if(count($results)>=$maxResults)return;
        }
    };
    $walk(0,[],0);return $results;
}

/**
 * Deterministic evidence order: amount, external reference, counterparty,
 * normalized description, then date proximity. Amount equality is mandatory.
 *
 * @return array{kind:string,score:int,reason:string,days:int}|null
 */
function operations_reconciliation_pair_evidence(array $bank,array $book): ?array
{
    if((int)($bank['amountCents']??0)!==(int)($book['amountCents']??0))return null;
    $days=abs((int)round((strtotime((string)$book['date'])-strtotime((string)$bank['date']))/86400));
    $bankText=implode(' ',[(string)($bank['reference']??''),(string)($bank['description']??''),(string)($bank['normalizedMerchant']??'')]);
    $bookText=implode(' ',[(string)($book['transactionNumber']??''),(string)($book['sourceReference']??''),(string)($book['description']??''),(string)($book['counterparty']??'')]);
    $references=array_values(array_intersect(operations_reconciliation_reference_tokens($bankText),operations_reconciliation_reference_tokens(implode(' ',[(string)($book['transactionNumber']??''),(string)($book['sourceReference']??'')]))));
    if($references&&$days<=45)return ['kind'=>'reference','score'=>max(88,98-min(10,$days)),'reason'=>'Exact amount · matching invoice/payment reference '.$references[0].($days?' · '.$days.' day'.($days===1?'':'s').' apart':' · same date'),'days'=>$days];
    $party=operations_reconciliation_normalize_evidence((string)($book['counterparty']??''));$bankNormalized=operations_reconciliation_normalize_evidence($bankText);
    if($party!==''&&mb_strlen($party)>=3&&(str_contains(' '.$bankNormalized.' ',' '.$party.' ')||operations_reconciliation_text_similarity($party,$bankNormalized)>=.72)&&$days<=45)return ['kind'=>'identity','score'=>max(82,94-min(12,$days)),'reason'=>'Exact amount · matching customer/vendor identity'.($days?' · '.$days.' day'.($days===1?'':'s').' apart':' · same date'),'days'=>$days];
    $similarity=operations_reconciliation_text_similarity($bankText,$bookText);
    if($similarity>=.55&&$days<=21)return ['kind'=>'description','score'=>max(76,min(92,(int)round(78+$similarity*14-min(10,$days)))),'reason'=>'Exact amount · similar normalized description ('.(int)round($similarity*100).'%)'.($days?' · '.$days.' day'.($days===1?'':'s').' apart':' · same date'),'days'=>$days];
    if($days<=7)return ['kind'=>'amount_date','score'=>max(70,90-$days*3),'reason'=>$days===0?'Exact amount · same date':'Exact amount · '.$days.' day'.($days===1?'':'s').' apart','days'=>$days];
    return null;
}

/**
 * Build candidate groups from the already validated reconciliation workspace.
 * Generated evidence is persisted for audit reconstruction; accounting and
 * reconciliation state remain unchanged.
 *
 * @param array<int,string> $selectedBankIds
 * @param array<int,string> $selectedBookIds
 * @return array<string,mixed>
 */
function operations_reconciliation_suggestions_data(array $company,string $bankId,string $start,string $end,array $selectedBankIds=[],array $selectedBookIds=[],bool $enforceUserPermission=true): array
{
    $workspace=operations_reconciliation_workspace_data($company,$bankId,$start,$end,$enforceUserPermission);
    $bankRows=array_values(array_filter($workspace['bankSide'],static fn(array $r):bool=>!$r['matched']&&!$r['reconciled']));
    $bookRows=array_values($workspace['bookSide']);
    $selectedBankIds=array_values(array_unique(array_filter(array_map('strval',$selectedBankIds))));
    $selectedBookIds=array_values(array_unique(array_filter(array_map('strval',$selectedBookIds))));
    if($selectedBankIds){
        $allowed=array_fill_keys($selectedBankIds,true);
        $bankRows=array_values(array_filter($bankRows,static fn(array $r):bool=>isset($allowed[(string)$r['id']])));
    }
    if($selectedBookIds){
        $allowed=array_fill_keys($selectedBookIds,true);
        $bookRows=array_values(array_filter($bookRows,static fn(array $r):bool=>isset($allowed[(string)$r['journalEntryId']])));
    }
    $bookById=[];foreach($bookRows as $r)$bookById[(string)$r['journalEntryId']]=$r;

    // Exact source relationships are exclusive candidate evidence. If a posted
    // bank row already points to a journal entry, neither side may be offered
    // in a fuzzy amount/date or grouped proposal. The authoritative match
    // service enforces the same rule, so the preview must never suggest a
    // combination that would later be rejected.
    $reservedExactBank=[];$reservedExactBook=[];
    foreach($bankRows as $b){
        $jid=trim((string)($b['linkedJournalEntryId']??''));
        if(!empty($b['directAccountingLink'])&&$jid!==''){
            $reservedExactBank[(string)$b['id']]=true;
            $reservedExactBook[$jid]=true;
        }
    }
    foreach($bookRows as $j){
        $bid=trim((string)($j['directBankTransactionId']??''));
        if($bid!==''){
            $reservedExactBook[(string)$j['journalEntryId']]=true;
            $reservedExactBank[$bid]=true;
        }
    }
    $nonExactBankRows=array_values(array_filter($bankRows,static fn(array $r):bool=>!isset($reservedExactBank[(string)$r['id']])));
    $nonExactBookRows=array_values(array_filter($bookRows,static fn(array $r):bool=>!isset($reservedExactBook[(string)$r['journalEntryId']])));

    $proposals=[];$proposalKeys=[];
    $add=function(array $bankSet,array $bookSet,string $kind,string $reason,?int $evidenceScore=null)use(&$proposals,&$proposalKeys):void{
        if(!$bankSet||!$bookSet)return;
        $bankTotal=array_sum(array_map(static fn($r)=>(int)$r['amountCents'],$bankSet));
        $bookTotal=array_sum(array_map(static fn($r)=>(int)$r['amountCents'],$bookSet));
        if($bankTotal!==$bookTotal)return;
        $key=implode(',',array_map(static fn($r)=>(string)$r['id'],$bankSet)).'|'.implode(',',array_map(static fn($r)=>(string)$r['journalEntryId'],$bookSet));
        if(isset($proposalKeys[$key]))return;$proposalKeys[$key]=true;
        $proposals[]=operations_reconciliation_match_score($bankSet,$bookSet,$kind,$reason,$evidenceScore);
    };
    foreach($bankRows as $b){
        $jid=(string)($b['linkedJournalEntryId']??'');
        if($jid!==''&&isset($bookById[$jid])&&(int)$bookById[$jid]['amountCents']===(int)$b['amountCents']){
            $add([$b],[$bookById[$jid]],'exact_source','Exact source link · same financial account and amount',100);
        }
    }
    foreach($nonExactBankRows as $b){
        foreach($nonExactBookRows as $j){
            $evidence=operations_reconciliation_pair_evidence($b,$j);if($evidence===null)continue;
            $add([$b],[$j],$evidence['kind'],$evidence['reason'],$evidence['score']);
        }
    }
    $maxBook=min(count($nonExactBookRows),80);$maxBank=min(count($nonExactBankRows),80);
    foreach(array_slice($nonExactBankRows,0,$maxBank) as $b){
        foreach(operations_reconciliation_group_subsets($nonExactBookRows,(int)$b['amountCents']) as $bookSet){$count=count($bookSet);$add([$b],$bookSet,'group_total','Exact group total · one bank item equals '.$count.' book entries');}
    }
    foreach(array_slice($nonExactBookRows,0,$maxBook) as $j){
        foreach(operations_reconciliation_group_subsets($nonExactBankRows,(int)$j['amountCents']) as $bankSet){$count=count($bankSet);$add($bankSet,[$j],'group_total','Exact group total · '.$count.' bank items equal one book entry');}
    }
    if(count($nonExactBankRows)>=2&&count($nonExactBookRows)>=2){
        for($bi=0;$bi<min($maxBank,30);$bi++)for($bj=$bi+1;$bj<min($maxBank,30);$bj++){
            $bt=(int)$nonExactBankRows[$bi]['amountCents']+(int)$nonExactBankRows[$bj]['amountCents'];
            for($ji=0;$ji<min($maxBook,30);$ji++)for($jj=$ji+1;$jj<min($maxBook,30);$jj++){
                if($bt===(int)$nonExactBookRows[$ji]['amountCents']+(int)$nonExactBookRows[$jj]['amountCents'])$add([$nonExactBankRows[$bi],$nonExactBankRows[$bj]],[$nonExactBookRows[$ji],$nonExactBookRows[$jj]],'group_total','Exact group total · two bank items equal two book entries');
            }
        }
    }
    usort($proposals,static fn(array $a,array $b):int=>($b['score']<=>$a['score'])?:($a['dateDifferenceDays']<=>$b['dateDifferenceDays']));
    $proposals=array_slice($proposals,0,80);
    $usedBank=[];$usedBook=[];
    foreach($proposals as &$proposal){
        $conflicts=[];
        foreach($proposal['bankTransactionIds'] as $id)if(isset($usedBank[$id]))$conflicts[]='bank:'.$id;
        foreach($proposal['journalEntryIds'] as $id)if(isset($usedBook[$id]))$conflicts[]='book:'.$id;
        $proposal['conflicts']=$conflicts;
        // Only a canonical one-to-one source link is safe to preselect.
        // Amount/date, fuzzy identity and grouped-total proposals require an
        // explicit user choice even when they do not conflict with another row.
        $proposal['selectedByDefault']=empty($conflicts)
            && (string)$proposal['kind']==='exact_source'
            && count((array)$proposal['bankTransactionIds'])===1
            && count((array)$proposal['journalEntryIds'])===1;
        if($proposal['selectedByDefault']){
            foreach($proposal['bankTransactionIds'] as $id)$usedBank[$id]=true;
            foreach($proposal['journalEntryIds'] as $id)$usedBook[$id]=true;
        }
    }unset($proposal);
    $coveredBank=[];$coveredBook=[];
    foreach($proposals as $proposal){foreach($proposal['bankTransactionIds'] as $id)$coveredBank[$id]=true;foreach($proposal['journalEntryIds'] as $id)$coveredBook[$id]=true;}
    $persisted=operations_persist_reconciliation_proposals((string)$company['id'],$bankId,$start,$end,$proposals);
    return [
        'account'=>$workspace['account'],'start'=>$start,'end'=>$end,'summary'=>$workspace['summary'],
        'proposals'=>$proposals,
        'unmatchedBank'=>array_values(array_filter($bankRows,static fn($r)=>!isset($coveredBank[(string)$r['id']]))),
        'unmatchedBooks'=>array_values(array_filter($bookRows,static fn($r)=>!isset($coveredBook[(string)$r['journalEntryId']]))),
        'analysisSource'=>'deterministic','accountingEntryCreated'=>false,'persistedProposalCount'=>$persisted,
    ];
}

function operations_reconciliation_suggestions(array $company): never
{
    require_method('POST');require_csrf();require_company_permission($company,'banking.view');
    $input=request_json();
    $bankId=clean_text($input['bankAccountId']??'','Financial account',64);
    $start=safe_date($input['start']??date('Y-m-01'),'From date');$end=safe_date($input['end']??canadian_today(),'To date');
    $bankIds=is_array($input['bankTransactionIds']??null)?array_slice($input['bankTransactionIds'],0,100):[];
    $bookIds=is_array($input['journalEntryIds']??null)?array_slice($input['journalEntryIds'],0,100):[];
    json_response(operations_reconciliation_suggestions_data($company,$bankId,$start,$end,$bankIds,$bookIds));
}

/**
 * Reconciliation metadata cannot be changed across a locked accounting date.
 * Load the relevant locks once so bulk selection does not issue one query per
 * bank or journal row.
 *
 * @param array<int,string> $dates
 */
function operations_assert_reconciliation_dates_open(string $companyId,array $dates): void
{
    $dates=array_values(array_unique(array_filter(array_map('strval',$dates))));
    if(!$dates)return;
    sort($dates,SORT_STRING);$first=$dates[0];$last=$dates[count($dates)-1];$locks=[];
    if(schema_table_exists('period_locks')){
        $stmt=db()->prepare('SELECT id,period_start,period_end,reason FROM period_locks WHERE company_id=? AND locked=1 AND period_start<=? AND period_end>=? ORDER BY period_end DESC');
        $stmt->execute([$companyId,$last,$first]);$locks=$stmt->fetchAll();
    }
    $stmt=db()->prepare('SELECT closed_through_date FROM accounting_controls WHERE company_id=?');$stmt->execute([$companyId]);$closed=$stmt->fetchColumn();
    foreach($dates as $date){
        foreach($locks as $lock)if($date>=(string)$lock['period_start']&&$date<=(string)$lock['period_end'])fail('This reconciliation date is in a locked period. Reopen the period in Settings → Period Locking before matching.',409,'period_locked');
        if($closed!==false&&$closed!==null&&$date<=(string)$closed)fail('This reconciliation date is in a locked period. Reopen the period in Settings → Period Locking before matching.',409,'period_locked');
    }
}

function operations_assert_reconciliation_range_open(string $companyId,string $start,string $end): void
{
    if(schema_table_exists('period_locks')){
        $stmt=db()->prepare('SELECT id,period_start,period_end,reason FROM period_locks WHERE company_id=? AND locked=1 AND period_start<=? AND period_end>=? ORDER BY period_end DESC LIMIT 1');
        $stmt->execute([$companyId,$end,$start]);$lock=$stmt->fetch();
        if($lock)fail('This reconciliation period overlaps a locked period. Reopen it in Settings → Period Locking before completing reconciliation.',409,'period_locked');
    }
    $stmt=db()->prepare('SELECT closed_through_date FROM accounting_controls WHERE company_id=?');$stmt->execute([$companyId]);$closed=$stmt->fetchColumn();
    if($closed!==false&&$closed!==null&&$start<=(string)$closed)fail('This reconciliation period overlaps a locked period. Reopen it in Settings → Period Locking before completing reconciliation.',409,'period_locked');
}

function operations_reconciliation_complete(array $user,array $company): never
{
    require_method('POST');require_csrf();require_company_permission($company,'banking.reconcile');$input=request_json();
    $end=safe_date($input['periodEnd']??'','Period end');$start=trim((string)($input['periodStart']??''));$start=$start===''?substr($end,0,8).'01':safe_date($start,'Period start');
    if($start>$end)fail('Period start cannot be after period end.');operations_assert_reconciliation_range_open((string)$company['id'],$start,$end);
    handle_reconciliations();
}

/**
 * Revalidate and create one metadata-only match group. When called by the
 * bulk service, the caller owns the transaction so every proposed group is
 * all-or-nothing.
 *
 * @param array<string,mixed> $input
 * @return array<string,mixed>
 */
function operations_reconciliation_match_service(array $user,array $company,array $input,bool $manageTransaction=true): array
{
    $companyId=(string)$company['id'];$bankId=clean_text($input['bankAccountId']??'','Financial account',64);
    $bankIds=array_values(array_unique(array_filter(array_map('strval',is_array($input['bankTransactionIds']??null)?$input['bankTransactionIds']:[]))));
    $journalIds=array_values(array_unique(array_filter(array_map('strval',is_array($input['journalEntryIds']??null)?$input['journalEntryIds']:[]))));
    if(!$bankIds)fail('Select at least one bank-side transaction.');if(!$journalIds)fail('Select at least one existing book-side entry. Record any missing accounting entry through its normal workflow first.',409,'book_entry_required');
    $q=db()->prepare("SELECT * FROM bank_accounts WHERE id=? AND company_id=? AND account_type IN ('bank','credit_card') AND active=1");$q->execute([$bankId,$companyId]);$bank=$q->fetch();if(!$bank)fail('Choose a valid financial account.');
    if($manageTransaction)db()->beginTransaction();try{
        $ph=implode(',',array_fill(0,count($bankIds),'?'));
        $q=db()->prepare("SELECT id,transaction_date,amount_cents,status,journal_entry_id FROM bank_transactions WHERE company_id=? AND bank_account_id=? AND id IN ($ph) AND status NOT IN ('duplicate','excluded') FOR UPDATE");
        $q->execute(array_merge([$companyId,$bankId],$bankIds));$bankRows=$q->fetchAll();if(count($bankRows)!==count($bankIds))fail('One or more bank transactions are unavailable.',409,'bank_match_unavailable');
        $dup=db()->prepare("SELECT COUNT(*) FROM bank_match_bank_items bi JOIN bank_match_groups g ON g.id=bi.match_group_id WHERE bi.bank_transaction_id IN ($ph) AND g.status='matched'");$dup->execute($bankIds);if((int)$dup->fetchColumn()>0)fail('One of the selected bank transactions is already matched. Unreconcile it first.',409,'bank_already_matched');
        $reconciled=db()->prepare("SELECT COUNT(*) FROM reconciliation_items ri JOIN reconciliations r ON r.id=ri.reconciliation_id WHERE ri.bank_transaction_id IN ($ph) AND r.company_id=? AND r.status='complete'");$reconciled->execute(array_merge($bankIds,[$companyId]));if((int)$reconciled->fetchColumn()>0)fail('One of the selected bank transactions is already reconciled.',409,'bank_already_reconciled');
        $bankAmount=array_sum(array_map(static fn($r)=>(int)$r['amount_cents'],$bankRows));
        $matchDateInput=trim((string)($input['matchDate']??''));$matchDate=$matchDateInput===''?max(array_map(static fn($r)=>(string)$r['transaction_date'],$bankRows)):safe_date($matchDateInput,'Match date');assert_not_future_date($matchDate,'Match date');

        $jph=implode(',',array_fill(0,count($journalIds),'?'));
        $lockJ=db()->prepare("SELECT id,entry_date,source_type,source_id FROM journal_entries WHERE company_id=? AND status='posted' AND id IN ($jph) FOR UPDATE");$lockJ->execute(array_merge([$companyId],$journalIds));$locked=$lockJ->fetchAll();if(count($locked)!==count($journalIds))fail('One or more book-side entries are unavailable.',409,'book_match_unavailable');
        $q=db()->prepare("SELECT je.id,SUM(jl.debit_cents-jl.credit_cents) amount_cents FROM journal_entries je JOIN journal_lines jl ON jl.journal_entry_id=je.id WHERE je.company_id=? AND je.status='posted' AND jl.account_id=? AND je.id IN ($jph) GROUP BY je.id");$q->execute(array_merge([$companyId,$bank['ledger_account_id']],$journalIds));$bookRows=$q->fetchAll();if(count($bookRows)!==count($journalIds))fail('One or more book-side entries do not post to this financial account.',409,'book_match_unavailable');
        $dup=db()->prepare("SELECT COUNT(*) FROM bank_match_book_items bi JOIN bank_match_groups g ON g.id=bi.match_group_id WHERE bi.journal_entry_id IN ($jph) AND g.status='matched' AND g.bank_account_id=?");$dup->execute(array_merge($journalIds,[$bankId]));if((int)$dup->fetchColumn()>0)fail('One of the selected accounting entries is already matched. Unreconcile it first.',409,'book_already_matched');

        // A bank-posted journal is not "already reconciled" merely because it is
        // source-linked. It may be matched, but only to the exact source bank row.
        $selectedBankSet=array_fill_keys($bankIds,true);$selectedJournalSet=array_fill_keys($journalIds,true);$hasDirectSource=false;
        foreach($bankRows as $row){if((string)$row['status']==='posted'&&$row['journal_entry_id']!==null){$hasDirectSource=true;if(!isset($selectedJournalSet[(string)$row['journal_entry_id']]))fail('A posted bank transaction must be matched to its exact linked accounting entry.',409,'exact_source_book_entry_required');}}
        $linked=db()->prepare("SELECT id,journal_entry_id FROM bank_transactions WHERE company_id=? AND bank_account_id=? AND status='posted' AND journal_entry_id IN ($jph) FOR UPDATE");$linked->execute(array_merge([$companyId,$bankId],$journalIds));
        foreach($linked->fetchAll() as $row){$hasDirectSource=true;if(!isset($selectedBankSet[(string)$row['id']]))fail('A selected book entry is directly linked to a different bank transaction. Match the exact source pair instead.',409,'book_linked_to_other_bank_transaction');}
        if($hasDirectSource&&(count($bankIds)!==1||count($journalIds)!==1))fail('A directly linked bank transaction and accounting entry must be matched as their exact one-to-one source pair, without additional rows.',409,'exact_source_pair_only');

        $bookAmount=array_sum(array_map(static fn($r)=>(int)$r['amount_cents'],$bookRows));
        $accountingDates=[$matchDate];foreach($bankRows as $row)$accountingDates[]=(string)$row['transaction_date'];foreach($locked as $row)$accountingDates[]=(string)$row['entry_date'];operations_assert_reconciliation_dates_open($companyId,$accountingDates);

        $groupId=new_id('bmatch');
        $difference=$bankAmount-$bookAmount;$adjustmentJournalEntryId=null;
        $tolerance=max(0,min(5000,(int)(config('accounting.reconciliation_tolerance_cents')??500)));
        if($difference!==0){
            if(abs($difference)>$tolerance)fail('Selected bank and book amounts differ by more than the configured reconciliation tolerance. Record the missing transaction through its source workflow.',409,'reconciliation_amount_mismatch');
            $feeAccount=account_by_code($companyId,'6800');
            $adjustmentLines=$difference<0
                ? [['accountId'=>$feeAccount,'debitCents'=>abs($difference),'creditCents'=>0,'memo'=>'Bank fee reconciliation tolerance'],['accountId'=>(string)$bank['ledger_account_id'],'debitCents'=>0,'creditCents'=>abs($difference),'memo'=>'Statement adjustment']]
                : [['accountId'=>(string)$bank['ledger_account_id'],'debitCents'=>$difference,'creditCents'=>0,'memo'=>'Statement adjustment'],['accountId'=>$feeAccount,'debitCents'=>0,'creditCents'=>$difference,'memo'=>'Bank fee/interest reconciliation tolerance']];
            $adjustmentJournalEntryId=add_journal_entry($user,$companyId,$matchDate,'bank_reconciliation_adjustment',$groupId,'Reconciliation tolerance adjustment · '.number_format(abs($difference)/100,2),$adjustmentLines);
            $bookRows[]=['id'=>$adjustmentJournalEntryId,'amount_cents'=>$difference];$bookAmount+=$difference;
            if(function_exists('voucher_register_saved'))voucher_register_saved($user,$companyId,'BJ','BS','bank_reconciliation_adjustment',$groupId,$matchDate,'Reconciliation tolerance adjustment',abs($difference),$adjustmentJournalEntryId,true);
        }
        if($bankAmount!==$bookAmount)throw new RuntimeException('Reconciliation adjustment failed the bank-to-books invariant.');
        db()->prepare("INSERT INTO bank_match_groups (id,company_id,bank_account_id,status,bank_amount_cents,book_amount_cents,adjustment_journal_entry_id,matched_by,matched_at) VALUES (?,?,?,'matched',?,?,?,?,UTC_TIMESTAMP())")->execute([$groupId,$companyId,$bankId,$bankAmount,$bookAmount,$adjustmentJournalEntryId,$user['id']]);
        $bi=db()->prepare('INSERT INTO bank_match_bank_items (match_group_id,bank_transaction_id,amount_cents) VALUES (?,?,?)');foreach($bankRows as $r)$bi->execute([$groupId,$r['id'],$r['amount_cents']]);
        $ji=db()->prepare('INSERT INTO bank_match_book_items (match_group_id,journal_entry_id,amount_cents) VALUES (?,?,?)');foreach($bookRows as $r)$ji->execute([$groupId,$r['id'],$r['amount_cents']]);
        audit_event($user,$companyId,'reconciliation.match_created','bank_match_group',$groupId,['bankTransactionCount'=>count($bankRows),'bookEntryCount'=>count($bookRows),'amountCents'=>$bankAmount,'matchDate'=>$matchDate,'accountingEntryCreated'=>$adjustmentJournalEntryId!==null,'adjustmentJournalEntryId'=>$adjustmentJournalEntryId,'adjustmentCents'=>$difference,'toleranceCents'=>$tolerance]);
        if($manageTransaction)db()->commit();
    }catch(Throwable $e){if($manageTransaction&&db()->inTransaction())db()->rollBack();throw $e;}
    return ['matchGroupId'=>$groupId,'amountCents'=>$bankAmount,'matchDate'=>$matchDate,'adjustmentJournalEntryId'=>$adjustmentJournalEntryId,'accountingEntryCreated'=>$adjustmentJournalEntryId!==null,'adjustmentCents'=>$difference];
}

function operations_reconciliation_match(array $user,array $company): never
{
    require_method('POST');require_csrf();require_company_permission($company,'banking.reconcile');
    json_response(operations_reconciliation_match_service($user,$company,request_json()),201);
}

function operations_reconciliation_match_bulk(array $user,array $company): never
{
    require_method('POST');require_csrf();require_company_permission($company,'banking.reconcile');$input=request_json();$bankId=clean_text($input['bankAccountId']??'','Financial account',64);$matchDate=trim((string)($input['matchDate']??''));$groups=is_array($input['groups']??null)?array_slice($input['groups'],0,40):[];if(!$groups)fail('Select at least one balanced proposal.',422,'reconciliation_bulk_empty');
    $usedBank=[];$usedBook=[];$prepared=[];
    foreach($groups as $index=>$group){if(!is_array($group))fail('A selected proposal is invalid.',422,'reconciliation_bulk_invalid');$bankIds=array_values(array_unique(array_filter(array_map('strval',is_array($group['bankTransactionIds']??null)?$group['bankTransactionIds']:[]))));$bookIds=array_values(array_unique(array_filter(array_map('strval',is_array($group['journalEntryIds']??null)?$group['journalEntryIds']:[]))));if(!$bankIds||!$bookIds)fail('Every selected proposal needs both bank and book records.',422,'reconciliation_bulk_invalid');foreach($bankIds as $id){if(isset($usedBank[$id]))fail('A bank transaction appears in more than one selected proposal.',409,'reconciliation_bulk_conflict');$usedBank[$id]=true;}foreach($bookIds as $id){if(isset($usedBook[$id]))fail('A book entry appears in more than one selected proposal.',409,'reconciliation_bulk_conflict');$usedBook[$id]=true;}$prepared[]=['bankAccountId'=>$bankId,'bankTransactionIds'=>$bankIds,'journalEntryIds'=>$bookIds,'matchDate'=>$matchDate];}
    $results=[];db()->beginTransaction();try{foreach($prepared as $group)$results[]=operations_reconciliation_match_service($user,$company,$group,false);$adjustmentCount=count(array_filter($results,static fn(array $result):bool=>!empty($result['accountingEntryCreated'])));audit_event($user,(string)$company['id'],'reconciliation.bulk_match_created','bank_account',$bankId,['matchGroupCount'=>count($results),'bankTransactionCount'=>count($usedBank),'bookEntryCount'=>count($usedBook),'accountingEntryCreated'=>$adjustmentCount>0,'adjustmentCount'=>$adjustmentCount]);db()->commit();}catch(Throwable $error){if(db()->inTransaction())db()->rollBack();throw $error;}
    json_response(['matched'=>count($results),'groups'=>$results,'accountingEntryCreated'=>$adjustmentCount>0,'adjustmentCount'=>$adjustmentCount],201);
}

/** @return array{score:int,reasons:array<int,string>} */
function operations_review_document_score(array $transaction,array $document): array
{
    $amount=abs((int)$transaction['foreign_amount_cents']);$balance=(int)$document['foreign_balance_cents'];$score=$amount===$balance?72:56;$reasons=[$amount===$balance?'Exact remaining balance':'Valid partial payment amount'];
    $bankText=implode(' ',[(string)($transaction['reference']??''),(string)$transaction['description'],(string)($transaction['normalized_merchant']??'')]);$documentRef=(string)$document['number'];$refs=array_intersect(operations_reconciliation_reference_tokens($bankText),operations_reconciliation_reference_tokens($documentRef));if($refs){$score+=18;$reasons[]='Matching invoice/payment reference '.array_values($refs)[0];}
    $party=operations_reconciliation_normalize_evidence((string)$document['party_name']);$bankNormalized=operations_reconciliation_normalize_evidence($bankText);if($party!==''&&(str_contains(' '.$bankNormalized.' ',' '.$party.' ')||operations_reconciliation_text_similarity($party,$bankNormalized)>=.72)){$score+=12;$reasons[]='Customer/vendor name appears on the statement';}
    $similarity=operations_reconciliation_text_similarity($bankText,implode(' ',[$documentRef,(string)$document['party_name']]));if($similarity>=.55){$score+=min(8,(int)round($similarity*8));$reasons[]='Similar normalized description';}
    $date=(string)($document['document_date']??'');if($date!==''){$days=(int)round((strtotime((string)$transaction['transaction_date'])-strtotime($date))/86400);if($days>=0&&$days<=60){$score+=4;$reasons[]=$days===0?'Same date':'Statement date is '.$days.' day'.($days===1?'':'s').' after the document';}elseif($days<0){$score-=10;$reasons[]='Statement date precedes the document';}}
    return ['score'=>max(0,min(98,$score)),'reasons'=>$reasons];
}

/** @return array{score:int,reasons:array<int,string>} */
function operations_review_existing_payment_score(array $transaction,array $payment): array
{
    $score=70;$reasons=['Exact amount and financial account'];
    $bankText=implode(' ',[(string)($transaction['reference']??''),(string)($transaction['description']??''),(string)($transaction['normalized_merchant']??'')]);
    $paymentText=implode(' ',[(string)($payment['reference']??''),(string)($payment['document_number']??''),(string)($payment['party_name']??'')]);
    $refs=array_values(array_intersect(operations_reconciliation_reference_tokens($bankText),operations_reconciliation_reference_tokens($paymentText)));
    if($refs){$score+=16;$reasons[]='Matching invoice/payment reference '.$refs[0];}
    $party=operations_reconciliation_normalize_evidence((string)($payment['party_name']??''));$bankNormalized=operations_reconciliation_normalize_evidence($bankText);
    if($party!==''&&mb_strlen($party)>=3&&(str_contains(' '.$bankNormalized.' ',' '.$party.' ')||operations_reconciliation_text_similarity($party,$bankNormalized)>=.72)){$score+=10;$reasons[]='Customer/vendor name appears on the statement';}
    $similarity=operations_reconciliation_text_similarity($bankText,$paymentText);if($similarity>=.55){$score+=min(8,(int)round($similarity*8));$reasons[]='Similar normalized description';}
    $days=abs((int)round((strtotime((string)$payment['payment_date'])-strtotime((string)$transaction['transaction_date']))/86400));$datePoints=max(0,8-intdiv($days,7));$score+=$datePoints;$reasons[]=$days===0?'Same date':'Payment and statement are '.$days.' day'.($days===1?'':'s').' apart';
    return ['score'=>max(0,min(98,$score)),'reasons'=>$reasons];
}

function operations_review_payment_suggestions(array $company): never
{
    require_method('POST');require_csrf();require_company_permission($company,'banking.view');$input=request_json();$ids=array_values(array_unique(array_filter(array_map('strval',is_array($input['transactionIds']??null)?$input['transactionIds']:[]))));$ids=array_slice($ids,0,100);if(!$ids)fail('Select at least one pending bank transaction.',422,'review_suggestion_empty');
    $companyId=(string)$company['id'];$ph=implode(',',array_fill(0,count($ids),'?'));$q=db()->prepare("SELECT bt.id,bt.bank_account_id,bt.transaction_date,bt.description,bt.normalized_merchant,bt.reference,bt.amount_cents,bt.foreign_amount_cents,bt.currency,ba.ledger_account_id FROM bank_transactions bt JOIN bank_accounts ba ON ba.id=bt.bank_account_id AND ba.company_id=bt.company_id WHERE bt.company_id=? AND bt.id IN ($ph) AND bt.status='pending' ORDER BY bt.transaction_date,bt.id");$q->execute(array_merge([$companyId],$ids));$transactions=$q->fetchAll();$suggestions=[];
    foreach($transactions as $transaction){$incoming=(int)$transaction['amount_cents']>0;$foreign=abs((int)$transaction['foreign_amount_cents']);if($foreign<=0)continue;$candidates=[];
        if(($incoming&&company_role_can((string)$company['role'],'invoices.view'))||(!$incoming&&company_role_can((string)$company['role'],'bills.view'))){
            $paymentType=$incoming?'customer':'vendor';$payment=db()->prepare("SELECT pp.id,pp.reference,pp.payment_date,pp.foreign_amount_cents,COALESCE(c.name,v.name,'') party_name,COALESCE(i.number,b.number,'') document_number FROM party_payments pp LEFT JOIN customers c ON pp.payment_type='customer' AND c.id=pp.party_id AND c.company_id=pp.company_id LEFT JOIN vendors v ON pp.payment_type='vendor' AND v.id=pp.party_id AND v.company_id=pp.company_id LEFT JOIN invoices i ON pp.payment_type='customer' AND i.id=pp.document_id AND i.company_id=pp.company_id LEFT JOIN bills b ON pp.payment_type='vendor' AND b.id=pp.document_id AND b.company_id=pp.company_id WHERE pp.company_id=? AND pp.payment_type=? AND pp.status='posted' AND pp.bank_transaction_id IS NULL AND pp.payment_account_id=? AND pp.currency=? AND pp.foreign_amount_cents=? AND ABS(DATEDIFF(pp.payment_date,?))<=60 ORDER BY ABS(DATEDIFF(pp.payment_date,?)),pp.created_at LIMIT 5");$payment->execute([$companyId,$paymentType,$transaction['ledger_account_id'],$transaction['currency'],$foreign,$transaction['transaction_date'],$transaction['transaction_date']]);foreach($payment->fetchAll() as $row){$rank=operations_review_existing_payment_score($transaction,$row);if($rank['score']<72)continue;$reasons=$rank['reasons'];$reasons[]='Payment is already posted; matching will not post it twice';$candidates[]=['kind'=>'posted_payment','targetId'=>(string)$row['id'],'title'=>$incoming?'Match Posted Customer Receipt':'Match Posted Vendor Payment','party'=>(string)$row['party_name'],'reference'=>(string)($row['document_number']?:$row['reference']),'documentDate'=>(string)$row['payment_date'],'amountCents'=>(int)$row['foreign_amount_cents'],'score'=>$rank['score'],'confidence'=>$rank['score']>=90?'High':($rank['score']>=80?'Strong':'Possible'),'reasons'=>$reasons,'proposedDecision'=>['id'=>(string)$transaction['id'],'paymentId'=>(string)$row['id']]];}
            if($incoming){$docs=db()->prepare("SELECT i.id,i.number,i.issue_date document_date,i.due_date,i.foreign_balance_cents,c.name party_name FROM invoices i JOIN customers c ON c.id=i.customer_id AND c.company_id=i.company_id WHERE i.company_id=? AND i.status='sent' AND i.currency=? AND i.foreign_balance_cents>=? ORDER BY CASE WHEN i.foreign_balance_cents=? THEN 0 ELSE 1 END,ABS(DATEDIFF(i.due_date,?)),i.due_date LIMIT 25");$docs->execute([$companyId,$transaction['currency'],$foreign,$foreign,$transaction['transaction_date']]);}
            else{$docs=db()->prepare("SELECT b.id,b.number,b.bill_date document_date,b.due_date,b.foreign_balance_cents,v.name party_name FROM bills b JOIN vendors v ON v.id=b.vendor_id AND v.company_id=b.company_id WHERE b.company_id=? AND b.status='open' AND b.currency=? AND b.foreign_balance_cents>=? ORDER BY CASE WHEN b.foreign_balance_cents=? THEN 0 ELSE 1 END,ABS(DATEDIFF(b.due_date,?)),b.due_date LIMIT 25");$docs->execute([$companyId,$transaction['currency'],$foreign,$foreign,$transaction['transaction_date']]);}
            foreach($docs->fetchAll() as $document){$rank=operations_review_document_score($transaction,$document);if($rank['score']<68)continue;$candidates[]=['kind'=>$incoming?'invoice_payment':'bill_payment','targetId'=>(string)$document['id'],'title'=>$incoming?'Prepare Customer Invoice Payment':'Prepare Vendor Invoice Payment','party'=>(string)$document['party_name'],'reference'=>(string)$document['number'],'documentDate'=>(string)$document['document_date'],'amountCents'=>$foreign,'openBalanceCents'=>(int)$document['foreign_balance_cents'],'score'=>$rank['score'],'confidence'=>$rank['score']>=90?'High':($rank['score']>=78?'Strong':'Possible'),'reasons'=>$rank['reasons'],'proposedDecision'=>['id'=>(string)$transaction['id'],($incoming?'invoiceId':'billId')=>(string)$document['id']]];}
        }
        if(!$incoming&&company_role_can((string)$company['role'],'payroll.view')){$existing=db()->prepare("SELECT je.id,je.entry_date,je.source_type,je.memo,SUM(jl.debit_cents-jl.credit_cents) bank_impact_cents FROM journal_entries je JOIN journal_lines jl ON jl.journal_entry_id=je.id WHERE je.company_id=? AND je.status='posted' AND je.source_type IN ('payroll_payment','payroll_remittance') AND jl.account_id=? AND ABS(DATEDIFF(je.entry_date,?))<=60 AND NOT EXISTS(SELECT 1 FROM bank_match_book_items bmi JOIN bank_match_groups g ON g.id=bmi.match_group_id WHERE bmi.journal_entry_id=je.id AND g.company_id=je.company_id AND g.status='matched') AND NOT EXISTS(SELECT 1 FROM bank_transactions linked WHERE linked.company_id=je.company_id AND linked.journal_entry_id=je.id AND linked.status='posted') GROUP BY je.id,je.entry_date,je.source_type,je.memo HAVING bank_impact_cents=? ORDER BY ABS(DATEDIFF(je.entry_date,?)),je.entry_date LIMIT 5");$existing->execute([$companyId,$transaction['ledger_account_id'],$transaction['transaction_date'],(int)$transaction['amount_cents'],$transaction['transaction_date']]);foreach($existing->fetchAll() as $row){$days=abs((int)round((strtotime((string)$row['entry_date'])-strtotime((string)$transaction['transaction_date']))/86400));$score=max(78,96-min(18,$days*3));$candidates[]=['kind'=>'reconcile_existing','targetId'=>(string)$row['id'],'title'=>'Reconcile Existing '.(str_contains((string)$row['source_type'],'remittance')?'Payroll Remittance':'Payroll Payment'),'party'=>'Payroll','reference'=>(string)$row['memo'],'documentDate'=>(string)$row['entry_date'],'amountCents'=>$foreign,'score'=>$score,'confidence'=>$score>=90?'High':'Strong','reasons'=>['Exact bank-account impact','Existing posted liability payment; do not post it again'],'navigation'=>'bank-reconciliation'];}}
        if(!$incoming&&company_role_can((string)$company['role'],'journals.view')){$liabilities=db()->prepare("SELECT je.id,je.entry_date,je.source_type,je.memo,SUM(jl.debit_cents-jl.credit_cents) bank_impact_cents FROM journal_entries je JOIN journal_lines jl ON jl.journal_entry_id=je.id WHERE je.company_id=? AND je.status='posted' AND jl.account_id=? AND ABS(DATEDIFF(je.entry_date,?))<=60 AND je.source_type NOT IN ('bank_transaction','customer_payment','customer_payment_reversal','vendor_payment','vendor_payment_reversal','payroll_payment','payroll_remittance','bank_reconciliation_adjustment','bank_reconciliation_adjustment_reversal','opening_balance') AND EXISTS(SELECT 1 FROM journal_lines liability_line JOIN accounts liability_account ON liability_account.id=liability_line.account_id AND liability_account.company_id=je.company_id WHERE liability_line.journal_entry_id=je.id AND liability_account.account_type='liability' AND liability_line.debit_cents>0) AND NOT EXISTS(SELECT 1 FROM bank_match_book_items bmi JOIN bank_match_groups g ON g.id=bmi.match_group_id WHERE bmi.journal_entry_id=je.id AND g.company_id=je.company_id AND g.status='matched') AND NOT EXISTS(SELECT 1 FROM bank_transactions linked WHERE linked.company_id=je.company_id AND linked.journal_entry_id=je.id AND linked.status='posted') GROUP BY je.id,je.entry_date,je.source_type,je.memo HAVING bank_impact_cents=? ORDER BY ABS(DATEDIFF(je.entry_date,?)),je.entry_date LIMIT 5");$liabilities->execute([$companyId,$transaction['ledger_account_id'],$transaction['transaction_date'],(int)$transaction['amount_cents'],$transaction['transaction_date']]);foreach($liabilities->fetchAll() as $row){$days=abs((int)round((strtotime((string)$row['entry_date'])-strtotime((string)$transaction['transaction_date']))/86400));$similarity=operations_reconciliation_text_similarity(implode(' ',[(string)($transaction['reference']??''),(string)$transaction['description']]),(string)$row['memo']);$score=min(96,68+max(0,8-intdiv($days,7))+($similarity>=.55?min(14,(int)round($similarity*14)):0));if($score<72)continue;$reasons=['Exact bank-account impact','Existing posted journal settles a liability; do not post it again',$days===0?'Same date':'Entry and statement are '.$days.' day'.($days===1?'':'s').' apart'];if($similarity>=.55)$reasons[]='Similar normalized description';$candidates[]=['kind'=>'reconcile_existing','targetId'=>(string)$row['id'],'title'=>'Reconcile Existing Liability Payment','party'=>'Existing Books','reference'=>(string)$row['memo'],'documentDate'=>(string)$row['entry_date'],'amountCents'=>$foreign,'score'=>$score,'confidence'=>$score>=90?'High':($score>=80?'Strong':'Possible'),'reasons'=>$reasons,'navigation'=>'bank-reconciliation'];}}
        usort($candidates,static fn($a,$b)=>$b['score']<=>$a['score']?:strcmp((string)$a['targetId'],(string)$b['targetId']));if($candidates)$suggestions[]=['transaction'=>['id'=>(string)$transaction['id'],'bankAccountId'=>(string)$transaction['bank_account_id'],'date'=>(string)$transaction['transaction_date'],'description'=>(string)$transaction['description'],'reference'=>(string)($transaction['reference']??''),'amountCents'=>(int)$transaction['foreign_amount_cents'],'currency'=>(string)$transaction['currency'],'direction'=>$incoming?'receipt':'withdrawal'],'best'=>$candidates[0],'alternatives'=>array_slice($candidates,1,3)];
    }
    json_response(['suggestions'=>$suggestions,'selectedCount'=>count($ids),'suggestedCount'=>count($suggestions),'analysisSource'=>'deterministic_company_records','posted'=>0,'canPreparePayment'=>company_role_can((string)$company['role'],'banking.match')]);
}

function operations_unreconcile_reason_code(mixed $value): string
{
    $code=trim((string)$value);if($code==='')$code='other';
    if(!in_array($code,['bank_error','duplicate','wrong_book_entry','wrong_period','reconciliation_reopened','other'],true))fail('Choose a supported unreconcile reason.',422,'unreconcile_reason_invalid');
    return $code;
}

function operations_unreconcile_group(array $user,string $companyId,array $group,string $reason,string $date,string $reasonCode='other'): ?string
{
    $dates=db()->prepare("SELECT bt.transaction_date affected_date FROM bank_match_bank_items bi JOIN bank_transactions bt ON bt.id=bi.bank_transaction_id WHERE bi.match_group_id=? AND bt.company_id=? UNION SELECT je.entry_date affected_date FROM bank_match_book_items bi JOIN journal_entries je ON je.id=bi.journal_entry_id WHERE bi.match_group_id=? AND je.company_id=?");
    $dates->execute([$group['id'],$companyId,$group['id'],$companyId]);
    operations_assert_reconciliation_dates_open($companyId,array_column($dates->fetchAll(),'affected_date'));
    $reversal=$group['adjustment_reversal_journal_entry_id']??null;
    if(($group['adjustment_journal_entry_id']??null)!==null && $reversal===null){
        $reversal=add_reversing_journal_entry($user,$companyId,(string)$group['adjustment_journal_entry_id'],$date,'bank_reconciliation_adjustment_reversal',(string)$group['id'],'Reverse reconciliation adjustment: '.$reason);
        if(function_exists('voucher_register_saved')){
            $amountStmt=db()->prepare('SELECT COALESCE(SUM(debit_cents),0) FROM journal_lines WHERE journal_entry_id=?');$amountStmt->execute([$reversal]);$reversalAmount=(int)$amountStmt->fetchColumn();
            voucher_register_saved($user,$companyId,'BJ','BS','bank_reconciliation_adjustment_reversal',(string)$group['id'],$date,'Reversal · reconciliation adjustment',$reversalAmount,$reversal,true);
        }
    }
    db()->prepare("UPDATE bank_match_groups SET status='unreconciled',unreconciled_by=?,unreconciled_at=UTC_TIMESTAMP(),unreconcile_reason_code=?,unreconcile_reason=?,adjustment_reversal_journal_entry_id=? WHERE id=? AND company_id=?")
        ->execute([$user['id'],operations_unreconcile_reason_code($reasonCode),$reason,$reversal,$group['id'],$companyId]);
    return $reversal!==null?(string)$reversal:null;
}

function operations_reconciliation_unmatch(array $user,array $company): never
{
    require_method('POST');require_csrf();require_company_role($company,'owner');$input=request_json();
    $id=clean_text($input['matchGroupId']??'','Match group',64);$reason=clean_text($input['reason']??'','Unreconcile reason',1000);
    $reasonCode=operations_unreconcile_reason_code($input['reasonCode']??'other');
    $date=safe_date($input['unreconcileDate']??canadian_today(),'Unreconcile date');assert_not_future_date($date,'Unreconcile date');
    db()->beginTransaction();try{
        $q=db()->prepare("SELECT * FROM bank_match_groups WHERE id=? AND company_id=? FOR UPDATE");$q->execute([$id,$company['id']]);$g=$q->fetch();if(!$g)fail('Bank match not found.',404,'bank_match_not_found');
        if((string)$g['status']!=='matched'){db()->commit();json_response(['unreconciled'=>true,'alreadyUnreconciled'=>true,'adjustmentReversalJournalEntryId'=>$g['adjustment_reversal_journal_entry_id']]);}
        $q=db()->prepare("SELECT COUNT(*) FROM reconciliation_match_groups rmg JOIN reconciliations r ON r.id=rmg.reconciliation_id WHERE rmg.match_group_id=? AND r.status='complete'");$q->execute([$id]);
        if((int)$q->fetchColumn()>0)fail('This match is inside a completed reconciliation. Reopen that reconciliation first.',409,'reconciliation_reopen_required');
        $reversal=operations_unreconcile_group($user,(string)$company['id'],$g,$reason,$date,$reasonCode);
        audit_event($user,(string)$company['id'],'reconciliation.match_unreconciled','bank_match_group',$id,['reasonCode'=>$reasonCode,'reason'=>$reason,'unreconcileDate'=>$date,'adjustmentJournalEntryId'=>$g['adjustment_journal_entry_id'],'adjustmentReversalJournalEntryId'=>$reversal]);
        db()->commit();
    }catch(Throwable $e){if(db()->inTransaction())db()->rollBack();throw $e;}
    json_response(['unreconciled'=>true,'adjustmentReversalJournalEntryId'=>$reversal]);
}

function operations_reconciliation_report(array $user,array $company): never
{
    require_method('GET');require_company_permission($company,'banking.view');require_company_permission($company,'reports.view');$id=clean_text($_GET['reconciliationId']??'','Reconciliation',64);$companyId=(string)$company['id'];$pdo=db();
    if($pdo->inTransaction())throw new LogicException('Reconciliation reports require an independent read transaction.');
    try{
        $pdo->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');$pdo->beginTransaction();
        $stmt=$pdo->prepare('SELECT r.*,ba.name AS bank_name,ba.masked_number,ba.currency,ba.ledger_account_id,u.display_name AS prepared_name,rv.display_name AS reviewed_name,ru.display_name AS reopened_name FROM reconciliations r JOIN bank_accounts ba ON ba.id=r.bank_account_id AND ba.company_id=r.company_id LEFT JOIN users u ON u.id=COALESCE(r.prepared_by,r.created_by) LEFT JOIN users rv ON rv.id=r.reviewed_by LEFT JOIN users ru ON ru.id=r.reopened_by WHERE r.id=? AND r.company_id=?');$stmt->execute([$id,$companyId]);$r=$stmt->fetch(PDO::FETCH_ASSOC);if(!$r)fail('Reconciliation not found.',404,'reconciliation_not_found');
        $start=(string)($r['period_start']??substr((string)$r['period_end'],0,8).'01');$end=(string)$r['period_end'];$bankId=(string)$r['bank_account_id'];$ledgerId=(string)$r['ledger_account_id'];

        $statementStmt=$pdo->prepare("SELECT bt.id,bt.transaction_date,bt.description,bt.reference,bt.amount_cents,bt.status,bt.journal_entry_id,CASE WHEN ri.bank_transaction_id IS NULL THEN 0 ELSE 1 END AS cleared,(SELECT g.id FROM bank_match_bank_items bbi JOIN bank_match_groups g ON g.id=bbi.match_group_id AND g.company_id=bt.company_id JOIN reconciliation_match_groups rmg ON rmg.match_group_id=g.id AND rmg.reconciliation_id=? WHERE bbi.bank_transaction_id=bt.id ORDER BY g.matched_at,g.id LIMIT 1) selected_match_group_id FROM bank_transactions bt LEFT JOIN reconciliation_items ri ON ri.bank_transaction_id=bt.id AND ri.reconciliation_id=? WHERE bt.company_id=? AND bt.bank_account_id=? AND bt.transaction_date BETWEEN ? AND ? AND bt.status NOT IN ('duplicate','excluded') ORDER BY bt.transaction_date,bt.created_at,bt.id");$statementStmt->execute([$id,$id,$companyId,$bankId,$start,$end]);$statementRows=$statementStmt->fetchAll(PDO::FETCH_ASSOC);

        $bookStmt=$pdo->prepare("SELECT je.id journal_entry_id,je.entry_date,je.memo,je.source_type,je.status journal_status,v.voucher_number,g.id match_group_id,g.status match_status,SUM(jl.debit_cents-jl.credit_cents) amount_cents FROM reconciliation_match_groups rmg JOIN bank_match_groups g ON g.id=rmg.match_group_id AND g.company_id=? JOIN bank_match_book_items bmi ON bmi.match_group_id=g.id JOIN journal_entries je ON je.id=bmi.journal_entry_id AND je.company_id=g.company_id JOIN journal_lines jl ON jl.journal_entry_id=je.id AND jl.account_id=? LEFT JOIN vouchers v ON v.company_id=je.company_id AND v.source_type=je.source_type AND v.source_id=je.source_id WHERE rmg.reconciliation_id=? GROUP BY je.id,je.entry_date,je.memo,je.source_type,je.status,v.voucher_number,g.id,g.status ORDER BY je.entry_date,je.id");$bookStmt->execute([$companyId,$ledgerId,$id]);$matchedBooks=$bookStmt->fetchAll(PDO::FETCH_ASSOC);$booksByGroup=[];foreach($matchedBooks as $book){$booksByGroup[(string)$book['match_group_id']][]=$book;}

        $unmatchedBookStmt=$pdo->prepare("SELECT je.id journal_entry_id,je.entry_date,je.memo,je.source_type,v.voucher_number,SUM(jl.debit_cents-jl.credit_cents) amount_cents FROM journal_entries je JOIN journal_lines jl ON jl.journal_entry_id=je.id AND jl.account_id=? LEFT JOIN vouchers v ON v.company_id=je.company_id AND v.source_type=je.source_type AND v.source_id=je.source_id WHERE je.company_id=? AND je.status='posted' AND je.entry_date BETWEEN ? AND ? AND je.source_type NOT IN ('bank_reconciliation_adjustment_reversal','opening_balance') AND NOT EXISTS(SELECT 1 FROM reconciliation_match_groups rmg JOIN bank_match_book_items bmi ON bmi.match_group_id=rmg.match_group_id WHERE rmg.reconciliation_id=? AND bmi.journal_entry_id=je.id) GROUP BY je.id,je.entry_date,je.memo,je.source_type,v.voucher_number ORDER BY je.entry_date,je.id");$unmatchedBookStmt->execute([$ledgerId,$companyId,$start,$end,$id]);$unmatchedBookRows=$unmatchedBookStmt->fetchAll(PDO::FETCH_ASSOC);

        $groupStmt=$pdo->prepare('SELECT g.id,g.status,g.bank_amount_cents,g.book_amount_cents,g.adjustment_journal_entry_id,g.adjustment_reversal_journal_entry_id,g.matched_at,g.unreconciled_at,g.unreconcile_reason_code,g.unreconcile_reason FROM reconciliation_match_groups rmg JOIN bank_match_groups g ON g.id=rmg.match_group_id AND g.company_id=? WHERE rmg.reconciliation_id=? ORDER BY g.matched_at,g.id');$groupStmt->execute([$companyId,$id]);$groups=$groupStmt->fetchAll(PDO::FETCH_ASSOC);
        $eventsStmt=$pdo->prepare('SELECT re.action,re.note,re.created_at,u.display_name actor FROM reconciliation_events re JOIN users u ON u.id=re.actor_user_id WHERE re.reconciliation_id=? AND re.company_id=? ORDER BY re.created_at,re.id');$eventsStmt->execute([$id,$companyId]);$eventRows=$eventsStmt->fetchAll(PDO::FETCH_ASSOC);
        $anchorStmt=$pdo->prepare("SELECT id,anchor_date,balance_cents,currency,provenance,source_checksum,revision,status FROM bank_statement_balance_anchors WHERE company_id=? AND bank_account_id=? AND anchor_date<=? ORDER BY anchor_date DESC,revision DESC LIMIT 1");$anchorStmt->execute([$companyId,$bankId,$end]);$anchor=$anchorStmt->fetch(PDO::FETCH_ASSOC)?:null;
        $receiptStmt=$pdo->prepare('SELECT id,coverage_start,coverage_end,parsed_count,selected_count,existing_count,invalid_count,omitted_count,source_closing_cents,difference_cents,completeness_state,created_at FROM bank_import_control_receipts WHERE company_id=? AND bank_account_id=? AND (coverage_end IS NULL OR coverage_end<=?) ORDER BY created_at DESC,id DESC LIMIT 1');$receiptStmt->execute([$companyId,$bankId,$end]);$receipt=$receiptStmt->fetch(PDO::FETCH_ASSOC)?:null;
        $currentBookCents=operations_bank_balance($companyId,$ledgerId,$end);

        $cleared=[];$unmatchedBank=[];$clearedDeposits=$clearedWithdrawals=0;
        foreach($statementRows as $row){$amount=(int)$row['amount_cents'];$groupId=(string)($row['selected_match_group_id']??'');$bookRefs=[];foreach($booksByGroup[$groupId]??[] as $book)$bookRefs[]=(string)($book['voucher_number']??$book['journal_entry_id']);$item=['id'=>(string)$row['id'],'date'=>(string)$row['transaction_date'],'reference'=>(string)($row['reference']??''),'description'=>(string)$row['description'],'amountCents'=>$amount,'status'=>(string)$row['status'],'matchGroupId'=>$groupId!==''?$groupId:null,'bookEntry'=>$bookRefs?implode(', ',array_values(array_unique($bookRefs))):null,'clearingState'=>(bool)$row['cleared']?'Cleared':'Outstanding'];if((bool)$row['cleared']){$cleared[]=$item;if($amount>=0)$clearedDeposits+=$amount;else$clearedWithdrawals+=abs($amount);}if($groupId===''){$item['exceptionReason']='No match group belongs to this reconciliation snapshot.';$unmatchedBank[]=$item;}}

        $unmatchedBooks=[];$depositsInTransit=[];$outstandingPayments=[];$depositCents=$outstandingPaymentCents=0;
        foreach($unmatchedBookRows as $row){$amount=(int)$row['amount_cents'];$item=['journalEntryId'=>(string)$row['journal_entry_id'],'date'=>(string)$row['entry_date'],'reference'=>(string)($row['voucher_number']??''),'description'=>(string)$row['memo'],'amountCents'=>$amount,'sourceType'=>(string)$row['source_type'],'matchGroupId'=>null,'clearingState'=>'Unmatched','exceptionReason'=>'Posted book movement is not linked to this reconciliation snapshot.'];$unmatchedBooks[]=$item;if($amount>0){$depositsInTransit[]=$item;$depositCents+=$amount;}elseif($amount<0){$outstandingPayments[]=$item;$outstandingPaymentCents+=abs($amount);}}

        $exceptions=[];foreach($groups as $group){if((string)$group['status']!=='matched')$exceptions[]=['code'=>'snapshot_match_changed','severity'=>'high','reference'=>(string)$group['id'],'message'=>'A match group included in this snapshot is now unreconciled.'.(!empty($group['unreconcile_reason'])?' Reason: '.(string)$group['unreconcile_reason']:'')];if((int)$group['bank_amount_cents']!==(int)$group['book_amount_cents'])$exceptions[]=['code'=>'match_control_difference','severity'=>'high','reference'=>(string)$group['id'],'message'=>'A saved match group no longer has equal bank and book totals.'];}
        if($anchor&&$anchor['status']==='disputed')$exceptions[]=['code'=>'statement_evidence_disputed','severity'=>'high','reference'=>(string)$anchor['id'],'message'=>'The statement balance evidence for this period is disputed.'];
        if((string)$r['status']==='complete'&&$currentBookCents!==(int)$r['book_balance_cents'])$exceptions[]=['code'=>'book_evidence_changed','severity'=>'high','reference'=>$id,'message'=>'Posted book activity through this period end differs from the stored completed snapshot. The historical balance has not been silently restated.'];
        if((string)$r['status']==='complete'&&(int)$r['difference_cents']!==0)$exceptions[]=['code'=>'completed_snapshot_difference','severity'=>'high','reference'=>$id,'message'=>'The completed snapshot contains a non-zero stored difference.'];
        foreach($statementRows as $row)if((bool)$row['cleared']&&empty($row['selected_match_group_id']))$exceptions[]=['code'=>'cleared_item_missing_match','severity'=>'high','reference'=>(string)$row['id'],'message'=>'A cleared statement item no longer has its saved match-group evidence.'];

        // R122: the bridge uses the calculated position: bank balance from the opening balance plus imported transactions, reconciling items, book balance.
        $bankRow=['id'=>$bankId,'name'=>(string)$r['bank_name'],'currency'=>(string)$r['currency'],'ledger_account_id'=>$ledgerId];$position=tegh_recon_position_r122($companyId,$bankRow,$start,$end);$groupsR122=$position['reconcilingItems'];
        $depositsInTransit=[];$outstandingPayments=[];$depositCents=0;$outstandingPaymentCents=0;foreach(array_merge($groupsR122['bookOnly']['items'],$groupsR122['bookTiming']['items']) as $item){if((int)$item['amountCents']>0){$depositsInTransit[]=$item;$depositCents+=(int)$item['amountCents'];}else{$outstandingPayments[]=$item;$outstandingPaymentCents+=abs((int)$item['amountCents']);}}
        $outstandingIds=[];foreach(array_merge($groupsR122['unposted']['items'],$groupsR122['bankTiming']['items']) as $item)$outstandingIds[(string)$item['id']]=true;
        $cleared=[];$clearedDeposits=0;$clearedWithdrawals=0;foreach($position['transactions'] as $tx){if(isset($outstandingIds[(string)$tx['id']]))continue;$amount=(int)$tx['amountCents'];$cleared[]=['id'=>(string)$tx['id'],'date'=>(string)$tx['date'],'reference'=>(string)$tx['reference'],'description'=>(string)$tx['description'],'amountCents'=>$amount,'status'=>(string)$tx['status'],'matchGroupId'=>null,'bookEntry'=>null,'clearingState'=>'Cleared'];if($amount>=0)$clearedDeposits+=$amount;else $clearedWithdrawals+=abs($amount);}
        $unmatchedBank=array_map(static fn(array $item):array=>$item+['clearingState'=>'Outstanding','matchGroupId'=>null,'bookEntry'=>null,'status'=>'pending'],array_merge($groupsR122['unposted']['items'],$groupsR122['bankTiming']['items']));
        $unmatchedBooks=array_map(static fn(array $item):array=>$item+['clearingState'=>'Outstanding','matchGroupId'=>null],array_merge($groupsR122['bookOnly']['items'],$groupsR122['bookTiming']['items']));
        $statementEnding=(string)$r['status']==='complete'?(int)$r['statement_balance_cents']:(int)$position['bank']['closingCents'];$bookBalance=(string)$r['status']==='complete'?(int)$r['book_balance_cents']:(int)$position['book']['closingCents'];$bankAdjustments=-((int)$groupsR122['unposted']['totalCents']+(int)$groupsR122['bankTiming']['totalCents']);$bookAdjustments=0;$adjustedBank=$statementEnding+$depositCents-$outstandingPaymentCents+$bankAdjustments;$adjustedBook=$bookBalance+$bookAdjustments;$bridgeDifference=$adjustedBank-$adjustedBook;
        if($bridgeDifference!==(int)$r['difference_cents'])$exceptions[]=['code'=>'bridge_differs_from_stored_snapshot','severity'=>'review','reference'=>$id,'message'=>'The expanded outstanding-item bridge differs from the stored completion difference. The stored snapshot remains unchanged.'];

        $auditEvents=array_map(static fn(array $row):array=>['action'=>(string)$row['action'],'note'=>(string)$row['note'],'createdAt'=>(string)$row['created_at'],'actor'=>(string)$row['actor']],$eventRows);
        $controlTotals=['statementItems'=>count($statementRows),'clearedItems'=>count($cleared),'unmatchedBankItems'=>count($unmatchedBank),'matchedBookEntries'=>count($matchedBooks),'unmatchedBookEntries'=>count($unmatchedBooks),'matchGroups'=>count($groups),'clearedDepositsCents'=>$clearedDeposits,'clearedWithdrawalsCents'=>$clearedWithdrawals,'depositsInTransitCents'=>$depositCents,'outstandingPaymentsCents'=>$outstandingPaymentCents];
        $balances=['bankOpeningCents'=>(int)$position['bank']['openingCents'],'bankDepositsCents'=>(int)$position['bank']['depositsCents'],'bankWithdrawalsCents'=>(int)$position['bank']['withdrawalsCents'],'unpostedBankCents'=>(int)$groupsR122['unposted']['totalCents'],'bankTimingCents'=>(int)$groupsR122['bankTiming']['totalCents'],'statementEndingCents'=>$statementEnding,'depositsInTransitCents'=>$depositCents,'outstandingPaymentsCents'=>$outstandingPaymentCents,'bankAdjustmentsCents'=>$bankAdjustments,'adjustedBankCents'=>$adjustedBank,'bookBalanceCents'=>$bookBalance,'bookAdjustmentsCents'=>$bookAdjustments,'adjustedBookCents'=>$adjustedBook,'differenceCents'=>$bridgeDifference,'storedDifferenceCents'=>(int)$r['difference_cents'],'currentBookEvidenceCents'=>$currentBookCents];
        $statusKey=(string)$r['status']==='complete'?'complete':($r['reopened_at']!==null?'reopened':'draft');$statusLabel=$statusKey==='complete'?'Reconciled':ucfirst($statusKey);$generatedAt=gmdate('Y-m-d\TH:i:s\Z');
        $sourceMaterial=json_encode(['reconciliationId'=>$id,'status'=>$statusKey,'balances'=>$balances,'controlTotals'=>$controlTotals,'groups'=>$groups,'anchor'=>$anchor,'receipt'=>$receipt,'events'=>$auditEvents],JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);$sourceHash=hash('sha256',$sourceMaterial);$totalsDigest=hash('sha256',json_encode(['balances'=>$balances,'controlTotals'=>$controlTotals],JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));$reference='BRR-'.strtoupper(substr(secret_hash($id.'|'.$sourceHash),0,24));
        $report=['id'=>$id,'snapshot'=>['reference'=>$reference,'generatedAt'=>$generatedAt,'sourceRevisionHash'=>$sourceHash,'totalsDigest'=>$totalsDigest,'immutable'=>$statusKey==='complete','liveDraft'=>$statusKey!=='complete'],'account'=>['id'=>$bankId,'name'=>(string)$r['bank_name'],'maskedNumber'=>(string)($r['masked_number']??''),'currency'=>(string)$r['currency']],'period'=>['start'=>$start,'end'=>$end],'status'=>['key'=>$statusKey,'label'=>$statusLabel],'preparedBy'=>$r['prepared_name'],'reviewedBy'=>$r['reviewed_name'],'completedAt'=>$r['completed_at'],'reopenedBy'=>$r['reopened_name'],'reopenedAt'=>$r['reopened_at'],'reopenReason'=>$r['reopen_reason'],'notes'=>(string)($r['notes']??''),'balances'=>$balances,'sections'=>['clearedMatched'=>$cleared,'depositsInTransit'=>$depositsInTransit,'outstandingPayments'=>$outstandingPayments,'unmatchedBank'=>$unmatchedBank,'unmatchedBooks'=>$unmatchedBooks,'bookAdjustments'=>[],'bankSideErrors'=>array_values(array_filter($exceptions,static fn(array $x):bool=>in_array($x['code'],['statement_evidence_disputed','snapshot_match_changed','cleared_item_missing_match'],true)))],'exceptions'=>$exceptions,'auditEvents'=>$auditEvents,'controlTotals'=>$controlTotals,'evidence'=>['statementAnchor'=>$anchor,'importControlReceipt'=>$receipt],'disclosure'=>'Read-only management report — unaudited. This report does not post, match, clear, reopen or alter accounting records.','accountingWrites'=>0,
            'reconcilingItems'=>$groupsR122,'bankTransactions'=>$position['transactions'],'bankName'=>(string)$r['bank_name'],'currency'=>(string)$r['currency'],'periodStart'=>$start,'periodEnd'=>$end,'statementBalanceCents'=>$statementEnding,'bookBalanceCents'=>$bookBalance,'differenceCents'=>$bridgeDifference,'transactions'=>$cleared,'events'=>$auditEvents];
        $pdo->commit();
    }catch(Throwable $error){if($pdo->inTransaction())$pdo->rollBack();throw $error;}
    $fresh=require_company($user);if((string)$fresh['id']!==$companyId)fail('The company changed while generating the reconciliation report.',409,'report_scope_changed',false);require_company_permission($fresh,'banking.view');require_company_permission($fresh,'reports.view');
    json_response(['contractVersion'=>'2.0','report'=>$report]);
}

/** @return array{attempted:int,accepted:int,failed:int} */
function operations_notify_locked_reconciliation_reopen(array $user,array $company,array $reconciliation,string $reason): array
{
    $stmt=db()->prepare("SELECT u.id,u.email,u.display_name FROM company_members cm JOIN users u ON u.id=cm.user_id AND u.active=1 WHERE cm.company_id=? AND cm.status='active' ORDER BY u.id");
    $stmt->execute([(string)$company['id']]);$members=$stmt->fetchAll();$accepted=0;$failed=0;
    $subject='Locked-period reconciliation reopened · '.(string)$company['name'];
    foreach($members as $member){
        if(function_exists('platform_notification_create'))platform_notification_create((string)$company['id'],(string)$member['id'],'reconciliation_reopened','Locked-period reconciliation reopened','A completed reconciliation through '.(string)$reconciliation['period_end'].' was reopened. Reason: '.$reason,'bank-reconciliation','critical','reconciliation-reopened-'.(string)$reconciliation['id'].'-'.(string)$member['id'],'Review reconciliation');
        try{
            $delivery=sr_mail_send((string)$company['id'],(string)$user['id'],(string)$member['email'],'locked_reconciliation_reopened',$subject,
                "A completed reconciliation for ".(string)$company['name']." was reopened.\n\nPeriod end: ".(string)$reconciliation['period_end']."\nReason: ".$reason."\n\nReview Bank Reconciliation and the audit history promptly.");
            if(!empty($delivery['sent'])||in_array((string)($delivery['outcome']??''),['accepted','sent'],true))$accepted++;else$failed++;
        }catch(Throwable $error){$failed++;error_log('Locked reconciliation reopen email failed class='.$error::class);}
    }
    return ['attempted'=>count($members),'accepted'=>$accepted,'failed'=>$failed];
}

function operations_reconciliation_reopen(array $user,array $company): never
{
    require_method('POST');require_csrf();require_company_role($company,'owner');$input=request_json();
    $id=clean_text($input['reconciliationId']??'','Reconciliation',64);$reason=clean_text($input['reason']??'','Reopening reason',1000);
    $date=safe_date($input['reopenDate']??canadian_today(),'Reopen date');assert_not_future_date($date,'Reopen date');
    db()->beginTransaction();try{
        $stmt=db()->prepare("SELECT * FROM reconciliations WHERE id=? AND company_id=? FOR UPDATE");$stmt->execute([$id,$company['id']]);$r=$stmt->fetch();
        if(!$r)fail('Reconciliation not found.',404,'reconciliation_not_found');if($r['status']!=='complete')fail('Only a completed reconciliation can be reopened.',409,'reconciliation_not_complete');
        // Reopen newest-first so later statement balances cannot remain certified
        // against a period whose clearing state has been changed underneath them.
        $latest=db()->prepare("SELECT id FROM reconciliations WHERE company_id=? AND bank_account_id=? AND status='complete' ORDER BY period_end DESC,completed_at DESC,id DESC LIMIT 1");
        $latest->execute([$company['id'],$r['bank_account_id']]);if((string)$latest->fetchColumn()!==$id)fail('Reopen reconciliations newest first for this financial account.',409,'reconciliation_reopen_order');
        $lock=db()->prepare("SELECT COUNT(*) FROM period_locks WHERE company_id=? AND locked=1 AND period_start<=? AND period_end>=?");
        $lock->execute([$company['id'],$r['period_end'],$r['period_start']??$r['period_end']]);$locked=(int)$lock->fetchColumn()>0;
        if($locked&&empty($input['confirmLockedPeriod']))fail('This reconciliation overlaps a locked accounting period. Company Owner confirmation is required before reopening it.',409,'locked_period_confirmation_required');

        db()->prepare("UPDATE reconciliations SET status='draft',completed_at=NULL,reopened_by=?,reopened_at=UTC_TIMESTAMP(),reopen_reason=? WHERE id=?")
            ->execute([$user['id'],$reason,$id]);
        $groups=db()->prepare("SELECT g.* FROM bank_match_groups g JOIN reconciliation_match_groups rmg ON rmg.match_group_id=g.id WHERE rmg.reconciliation_id=? AND g.status='matched' ORDER BY g.matched_at,g.id FOR UPDATE");
        $groups->execute([$id]);$matchRows=$groups->fetchAll();$adjustmentReversals=[];
        foreach($matchRows as $g){$rev=operations_unreconcile_group($user,(string)$company['id'],$g,$reason,$date,'reconciliation_reopened');if($rev!==null)$adjustmentReversals[]=$rev;}

        // Restore the financial-account reconciliation marker to the most recent
        // still-completed statement, rather than leaving the reopened balance visible.
        $prior=db()->prepare("SELECT period_end,statement_balance_cents FROM reconciliations WHERE company_id=? AND bank_account_id=? AND status='complete' AND id<>? ORDER BY period_end DESC,completed_at DESC,id DESC LIMIT 1");
        $prior->execute([$company['id'],$r['bank_account_id'],$id]);$previous=$prior->fetch();
        db()->prepare('UPDATE bank_accounts SET statement_balance_cents=?,last_reconciled_date=? WHERE id=? AND company_id=?')
            ->execute([$previous?(int)$previous['statement_balance_cents']:0,$previous?(string)$previous['period_end']:null,$r['bank_account_id'],$company['id']]);
        db()->prepare("INSERT INTO reconciliation_events (id,reconciliation_id,company_id,action,note,actor_user_id) VALUES (?,?,?,'reopened',?,?)")
            ->execute([new_id('revent'),$id,$company['id'],$reason,$user['id']]);
        audit_event($user,(string)$company['id'],'reconciliation.reopened','reconciliation',$id,['reason'=>$reason,'reopenDate'=>$date,'lockedPeriod'=>$locked,'unreconciledMatchCount'=>count($matchRows), 'adjustmentReversalCount'=>count($adjustmentReversals),'adjustmentReversalJournalEntryIds'=>$adjustmentReversals]);
        db()->commit();
    }catch(Throwable $e){if(db()->inTransaction())db()->rollBack();throw $e;}
    $notifications=$locked?operations_notify_locked_reconciliation_reopen($user,$company,$r,$reason):['attempted'=>0,'accepted'=>0,'failed'=>0];
    json_response(['reopened'=>true,'adjustmentReversalJournalEntryIds'=>$adjustmentReversals,'memberNotifications'=>$notifications]);
}
