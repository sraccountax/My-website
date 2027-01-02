<?php
declare(strict_types=1);

// Stage B: Bank statement import, preview and approval. Moved unchanged from operations.php, which loads this file.

function operations_statement_row_fingerprint(string $companyId,string $bankAccountId,string $currency,array $row,int $occurrence): string
{
    $base=$companyId.'|'.$bankAccountId.'|'.(string)$row['date'].'|'.mb_strtoupper(trim((string)($row['fullDescription']??$row['description']))).'|'.(int)$row['foreignAmountCents'].'|'.strtoupper($currency);
    return hash('sha256',$base.'|occurrence:'.$occurrence);
}

function operations_statement_rows_with_keys(string $companyId,string $bankAccountId,string $currency,array $rows): array
{
    $occ=[];$result=[];
    foreach($rows as $row){
        $wording=mb_strtoupper(trim((string)($row['fullDescription']??$row['description'])));
        $base=(string)$row['date'].'|'.$wording.'|'.(int)$row['foreignAmountCents'].'|'.strtoupper($currency);
        $number=($occ[$base]??0)+1;$occ[$base]=$number;
        $fingerprint=operations_statement_row_fingerprint($companyId,$bankAccountId,$currency,$row,$number);
        $legacyBase=$companyId.'|'.$bankAccountId.'|'.(string)$row['date'].'|'.$wording.'|'.(int)$row['foreignAmountCents'];
        $row['selectionKey']='stmt_'.substr($fingerprint,0,40);$row['sourceFingerprint']=$fingerprint;
        $row['legacySourceFingerprint']=hash('sha256',$legacyBase.($number===1?'':'|occurrence:'.$number));
        $row['sourceBankAccountId']=$bankAccountId;$row['sourceCurrency']=strtoupper($currency);$row['sourceOccurrence']=$number;
        $result[]=$row;
    }
    return $result;
}

/**
 * Recompute duplicate status from committed current-company evidence. Long
 * descriptions keep their full identity; an older compact-only record can be
 * a possible duplicate but is never silently treated as a proven duplicate.
 */
function operations_statement_mark_duplicates(string $companyId,array $rows): array
{
    $fingerprints=[];
    foreach($rows as $row)foreach(['sourceFingerprint','legacySourceFingerprint'] as $field)if(!empty($row[$field]))$fingerprints[(string)$row[$field]]=true;
    $existing=[];
    foreach(array_chunk(array_keys($fingerprints),400) as $chunk){
        $placeholders=implode(',',array_fill(0,count($chunk),'?'));
        $stmt=db()->prepare("SELECT source_hash FROM bank_transactions WHERE company_id=? AND source_hash IN ($placeholders)");
        $stmt->execute(array_merge([$companyId],$chunk));foreach($stmt->fetchAll(PDO::FETCH_COLUMN) as $hash)$existing[(string)$hash]=true;
    }
    $dateGroups=[];
    foreach($rows as $row)if(mb_strlen((string)$row['description'])>=499&&!empty($row['sourceBankAccountId']))$dateGroups[(string)$row['sourceBankAccountId']][(string)$row['date']]=true;
    $candidates=[];$previewIds=[];
    foreach($dateGroups as $bankId=>$dates)foreach(array_chunk(array_keys($dates),400) as $chunk){
        $placeholders=implode(',',array_fill(0,count($chunk),'?'));
        $stmt=db()->prepare("SELECT bt.id,bt.bank_account_id,bt.transaction_date,bt.description,bt.foreign_amount_cents,bt.amount_cents,bt.currency,bt.source_hash,ib.preview_id FROM bank_transactions bt LEFT JOIN import_batches ib ON ib.id=bt.import_batch_id AND ib.company_id=bt.company_id WHERE bt.company_id=? AND bt.bank_account_id=? AND bt.transaction_date IN ($placeholders) AND CHAR_LENGTH(bt.description)>=499");
        $stmt->execute(array_merge([$companyId,$bankId],$chunk));
        foreach($stmt->fetchAll() as $candidate){$key=(string)$candidate['bank_account_id'].'|'.(string)$candidate['transaction_date'].'|'.mb_strtoupper(trim((string)$candidate['description'])).'|'.(int)($candidate['foreign_amount_cents']??$candidate['amount_cents']).'|'.strtoupper((string)$candidate['currency']);$candidates[$key][]=$candidate;if(!empty($candidate['preview_id']))$previewIds[(string)$candidate['preview_id']]=true;}
    }
    // Read each potentially relevant preview once, not once per transaction.
    $fullEvidence=[];
    foreach(array_chunk(array_keys($previewIds),100) as $chunk){
        $placeholders=implode(',',array_fill(0,count($chunk),'?'));
        $stmt=db()->prepare("SELECT id,rows_json FROM statement_previews WHERE company_id=? AND id IN ($placeholders)");$stmt->execute(array_merge([$companyId],$chunk));
        foreach($stmt->fetchAll() as $preview){$stored=json_decode((string)$preview['rows_json'],true);if(!is_array($stored))continue;foreach($stored as $row)if(is_array($row)&&isset($row['fullDescription'],$row['sourceFingerprint']))$fullEvidence[(string)$preview['id']][(string)$row['sourceFingerprint']]=['description'=>mb_strtoupper(trim((string)$row['fullDescription'])),'occurrence'=>isset($row['sourceOccurrence'])?(int)$row['sourceOccurrence']:null];}
    }
    foreach($rows as &$row){
        $duplicate=isset($existing[(string)($row['sourceFingerprint']??'')])||isset($existing[(string)($row['legacySourceFingerprint']??'')]);$ambiguous=[];
        if(!$duplicate&&mb_strlen((string)$row['description'])>=499){
            $key=(string)($row['sourceBankAccountId']??'').'|'.(string)$row['date'].'|'.mb_strtoupper(trim((string)$row['description'])).'|'.(int)$row['foreignAmountCents'].'|'.strtoupper((string)($row['sourceCurrency']??$row['currency']??''));
            foreach($candidates[$key]??[] as $candidate){$known=$fullEvidence[(string)($candidate['preview_id']??'')][(string)$candidate['source_hash']]??null;
                if($known!==null){
                    $wording=mb_strtoupper(trim((string)($row['fullDescription']??$row['description'])));
                    if($known['description']!==$wording)continue; // Proven different full wording, including the tail.
                    if($known['occurrence']!==null&&$known['occurrence']>0){
                        if($known['occurrence']===(int)($row['sourceOccurrence']??0)){$duplicate=true;$ambiguous=[];break;}
                        continue; // Same wording, but a separately retained occurrence.
                    }
                }
                $ambiguous[]=(string)$candidate['id'];
            }
        }
        $row['duplicate']=$duplicate;$row['requiresDuplicateReview']=!$duplicate&&$ambiguous!==[];$row['legacyDuplicateIds']=array_values(array_unique($ambiguous));
        $row['eligible']=!$duplicate&&empty($row['userExcluded']);
        $row['validationReason']=$duplicate?'Already imported for this financial account; this source line cannot be selected again.':(!empty($row['userExcluded'])?'Excluded during statement review.':($ambiguous!==[]?'Possible duplicate: an older imported record has the same date, amount and first 500 description characters. Compare the source statements before confirming this is a separate transaction.':'Ready for selection.'));
    }unset($row);
    // R182: a line may also be a transaction entered by hand.
    if(function_exists('r182_flag_manual_duplicates'))$rows=r182_flag_manual_duplicates($companyId,$rows);
    return $rows;
}

function operations_parse_statement_upload(array $company, array $bankAccount): array
{
    $companyId=(string)$company['id'];
    $upload=save_private_upload($companyId,'statement-previews',statement_allowed_extensions(),statement_allowed_mimes());
    try {
        $excluded=0;$extraction=null;
        if($upload['extension']==='csv')$rows=parse_csv_statement($upload['absolutePath'],$excluded);
        else $rows=parse_xlsx_statement_v5990($upload['absolutePath'],$excluded);
        if($rows===[])fail('No transaction rows were found in the statement.');
        return ['upload'=>$upload,'rows'=>$rows,'excluded'=>$excluded,'extraction'=>$extraction];
    }catch(Throwable $e){delete_private_file($upload['relativePath']);throw $e;}
}

function operations_statement_preview_rows(array $rows,int $rate,?int &$opening,array &$dates,?int &$closing=null): array
{
    // R121: a blank running-balance cell is "not provided", never 0. When the
    // statement carries its own balance column and no opening balance was
    // entered, the opening is derived from the first row so continuity is
    // still checked and the preview shows real balances instead of $0.00.
    $first=$rows[0]??null;
    if($opening===null&&is_array($first)&&isset($first['sourceRunningBalanceCents'])&&$first['sourceRunningBalanceCents']!==null)$opening=(int)$first['sourceRunningBalanceCents']-(int)$first['amountCents'];
    $last=$rows===[]?null:$rows[array_key_last($rows)];
    if($closing===null&&is_array($last)&&isset($last['sourceRunningBalanceCents'])&&$last['sourceRunningBalanceCents']!==null)$closing=(int)$last['sourceRunningBalanceCents'];
    $running=$opening??0;$mapped=[];foreach($rows as $index=>$row){$running+=(int)$row['amountCents'];$dates[]=(string)$row['date'];$source=isset($row['sourceRunningBalanceCents'])&&$row['sourceRunningBalanceCents']!==null?(int)$row['sourceRunningBalanceCents']:null;if($source!==null&&$opening!==null&&$source!==$running)fail('Running balance does not reconcile at source row '.($row['sourceRow']??($index+2)).'.',422,'statement_running_balance_difference');$shown=$source??($opening!==null?$running:null);$mapped[]=['sequence'=>$index+1,'date'=>(string)$row['date'],'description'=>(string)$row['description'],'reference'=>(string)($row['reference']??''),'foreignAmountCents'=>(int)$row['amountCents'],'amountCents'=>convert_to_base_cents((int)$row['amountCents'],tegh_r181_statement_row_rate((string)$row['date'],$rate)),'runningBalanceCents'=>$shown,'runningBalanceSource'=>$source!==null?'source':($opening!==null?'calculated':'unavailable')]+statement_description_metadata($row)+(isset($row['sourcePage'])?statement_converter_row_metadata($row):[])+tegh_r181_statement_row_fields((string)$row['date'],$rate);}return $mapped;
}

function operations_statement_preview_from_upload(
    array $user,
    array $company,
    array $bank,
    array $upload,
    string $clientExtraction,
    string $currency,
    int $rate,
    ?int $opening = null,
    ?int $closing = null,
    string $uploadTransport = 'multipart'
): array {
    $companyId=(string)$company['id'];
    try {
        $excluded=0;$extraction=null;
        if($upload['extension']==='csv')$rows=parse_csv_statement($upload['absolutePath'],$excluded);
        else $rows=parse_xlsx_statement_v5990($upload['absolutePath'],$excluded);
        if($rows===[])fail('No transaction rows were found in the statement.');
        foreach($rows as $row)if(!empty($row['currency'])&&strtoupper((string)$row['currency'])!==$currency)fail('A statement Currency value does not match the selected financial account currency.',422,'statement_currency_mismatch');
        $sum=array_sum(array_map(static fn(array $r):int=>(int)$r['amountCents'],$rows));
        $dates=[];$mapped=operations_statement_preview_rows($rows,$rate,$opening,$dates,$closing);$mapped=operations_statement_mark_duplicates($companyId,operations_statement_rows_with_keys($companyId,(string)$bank['id'],$currency,$mapped));
        $calculatedClosing=$opening===null?null:$opening+$sum;$variance=($closing!==null&&$calculatedClosing!==null)?$closing-$calculatedClosing:null;
        $sha=hash_file('sha256',$upload['absolutePath']);$previewId=new_id('preview');
        // R143 (DEF-10): a draft left open by a refreshed or closed page blocked re-uploading the same file, and
        // nothing on screen listed it. Drafts create no bank transactions or GL entries, so a new upload of the
        // same file for the same account replaces the stale draft.
        $stale=db()->prepare("SELECT id,source_path FROM statement_previews WHERE company_id=? AND bank_account_id=? AND source_sha256=? AND status='draft'");$stale->execute([$companyId,$bank['id'],$sha]);
        foreach($stale->fetchAll() as $old){db()->prepare("DELETE FROM statement_previews WHERE id=? AND company_id=? AND status='draft'")->execute([$old['id'],$companyId]);if((string)$old['source_path']!=='')delete_private_file((string)$old['source_path']);audit_event($user,$companyId,'statement.preview_replaced','statement_preview',(string)$old['id'],['filename'=>$upload['originalName'],'replacedBy'=>$previewId]);}
        try{
            db()->prepare('INSERT INTO statement_previews (id,company_id,bank_account_id,filename,file_type,source_path,source_sha256,currency,exchange_rate_micros,opening_balance_cents,closing_balance_cents,first_transaction_date,last_transaction_date,row_count,excluded_count,rows_json,status,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,\'draft\',?)')
                ->execute([$previewId,$companyId,$bank['id'],$upload['originalName'],$upload['mime'],$upload['relativePath'],$sha,$currency,$rate,$opening,$closing,min($dates),max($dates),count($mapped),$excluded,json_encode($mapped,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR),$user['id']]);
        }catch(PDOException $e){if((string)$e->getCode()==='23000')fail('This statement file already has an active preview for the selected account. Cancel that preview before uploading it again.',409,'statement_preview_duplicate');throw $e;}
        audit_event($user,$companyId,'statement.previewed','statement_preview',$previewId,['filename'=>$upload['originalName'],'rowCount'=>count($mapped),'openingBalanceCents'=>$opening,'closingBalanceCents'=>$closing,'calculatedClosingBalanceCents'=>$calculatedClosing,'varianceCents'=>$variance,'uploadTransport'=>$uploadTransport]);
        return ['id'=>$previewId,'bankAccountId'=>(string)$bank['id'],'filename'=>$upload['originalName'],'currency'=>$currency,'openingBalanceCents'=>$opening,'closingBalanceCents'=>$closing,'calculatedClosingBalanceCents'=>$calculatedClosing,'varianceCents'=>$variance,'rowCount'=>count($mapped),'duplicateCount'=>count(array_filter($mapped,static fn(array $row):bool=>!empty($row['duplicate']))),'excludedCount'=>$excluded,'rows'=>$mapped];
    } catch(Throwable $e){delete_private_file($upload['relativePath']);throw $e;}
}

function operations_statement_preview(array $user,array $company): never
{
    require_method('POST');require_csrf();require_company_role($company,'owner','bookkeeper');
    $companyId=(string)$company['id'];$bankId=clean_text($_POST['bankAccountId']??'','Bank account',64);
    $stmt=db()->prepare('SELECT * FROM bank_accounts WHERE id=? AND company_id=? AND active=1');$stmt->execute([$bankId,$companyId]);$bank=$stmt->fetch();
    if(!$bank)fail('Choose a valid bank or credit-card account.');
    $parsed=operations_parse_statement_upload($company,$bank);$upload=$parsed['upload'];$rows=$parsed['rows'];
    $currency=safe_currency_code($_POST['currency']??$bank['currency'],'Currency');
    $currencyRow=company_currency($companyId,$currency);if(!$currencyRow)fail('The selected currency is not active for this company.');
    $rate=safe_exchange_rate_micros($_POST['exchangeRateMicros']??$currencyRow['rate_to_base_micros'],$currency,(string)$company['currency']);
    $rate=tegh_r181_statement_begin($company,$currency,$_POST['exchangeRateMicros']??null,$currencyRow,$_POST,$rate)??$rate;
    $openingRaw=trim((string)($_POST['openingBalanceCents']??''));$closingRaw=trim((string)($_POST['closingBalanceCents']??''));
    $opening=$openingRaw===''?null:safe_cents($openingRaw,'Opening balance',true);$closing=$closingRaw===''?null:safe_cents($closingRaw,'Closing balance',true);
    $sum=array_sum(array_map(static fn(array $r):int=>(int)$r['amountCents'],$rows));
    $dates=[];$mapped=operations_statement_preview_rows($rows,$rate,$opening,$dates,$closing);$mapped=operations_statement_mark_duplicates($companyId,operations_statement_rows_with_keys($companyId,$bankId,$currency,$mapped));
    $calculatedClosing=$opening===null?null:$opening+$sum;$variance=($closing!==null&&$calculatedClosing!==null)?$closing-$calculatedClosing:null;
    $sha=hash_file('sha256',$upload['absolutePath']);$previewId=new_id('preview');
    try{
        db()->prepare('INSERT INTO statement_previews (id,company_id,bank_account_id,filename,file_type,source_path,source_sha256,currency,exchange_rate_micros,opening_balance_cents,closing_balance_cents,first_transaction_date,last_transaction_date,row_count,excluded_count,rows_json,status,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,\'draft\',?)')
            ->execute([$previewId,$companyId,$bankId,$upload['originalName'],$upload['mime'],$upload['relativePath'],$sha,$currency,$rate,$opening,$closing,min($dates),max($dates),count($mapped),(int)$parsed['excluded'],json_encode($mapped,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR),$user['id']]);
    }catch(PDOException $e){delete_private_file($upload['relativePath']);if((string)$e->getCode()==='23000')fail('This statement file was already previewed for the selected account.',409,'statement_preview_duplicate');throw $e;}
    audit_event($user,$companyId,'statement.previewed','statement_preview',$previewId,['filename'=>$upload['originalName'],'rowCount'=>count($mapped),'openingBalanceCents'=>$opening,'closingBalanceCents'=>$closing,'calculatedClosingBalanceCents'=>$calculatedClosing,'varianceCents'=>$variance]);
    json_response(['preview'=>['id'=>$previewId,'filename'=>$upload['originalName'],'currency'=>$currency,'openingBalanceCents'=>$opening,'closingBalanceCents'=>$closing,'calculatedClosingBalanceCents'=>$calculatedClosing,'varianceCents'=>$variance,'rowCount'=>count($mapped),'duplicateCount'=>count(array_filter($mapped,static fn(array $row):bool=>!empty($row['duplicate']))),'excludedCount'=>(int)$parsed['excluded'],'rows'=>$mapped]],201);
}

function operations_statement_preview_get(array $company): never
{
    require_method('GET');$id=clean_text($_GET['previewId']??'','Statement preview',64);
    $stmt=db()->prepare('SELECT * FROM statement_previews WHERE id=? AND company_id=?');$stmt->execute([$id,$company['id']]);$p=$stmt->fetch();if(!$p)fail('Statement preview not found.',404,'statement_preview_not_found');
    json_response(['preview'=>['id'=>(string)$p['id'],'bankAccountId'=>(string)$p['bank_account_id'],'filename'=>(string)$p['filename'],'currency'=>(string)$p['currency'],'openingBalanceCents'=>$p['opening_balance_cents']===null?null:(int)$p['opening_balance_cents'],'closingBalanceCents'=>$p['closing_balance_cents']===null?null:(int)$p['closing_balance_cents'],'rowCount'=>(int)$p['row_count'],'excludedCount'=>(int)$p['excluded_count'],'status'=>(string)$p['status'],'rows'=>operations_json_decode((string)$p['rows_json'],'Statement preview rows')]]);
}

function operations_statement_preview_update(array $user,array $company): never
{
    require_method('PUT'); require_csrf(); require_company_role($company,'owner','bookkeeper');
    $input=request_json(); $id=clean_text($input['previewId']??'','Statement preview',64);
    $stmt=db()->prepare("SELECT * FROM statement_previews WHERE id=? AND company_id=? AND status='draft' FOR UPDATE");
    db()->beginTransaction();
    try {
        $stmt->execute([$id,$company['id']]); $preview=$stmt->fetch();
        if(!$preview) fail('Editable statement preview not found.',404,'statement_preview_not_found');
        $rows=$input['rows']??operations_json_decode((string)$preview['rows_json'],'Statement rows');
        if(!is_array($rows)||count($rows)<1||count($rows)>5000) fail('The preview must contain between 1 and 5,000 transactions.');
        $opening=array_key_exists('openingBalanceCents',$input)&&$input['openingBalanceCents']!==null?safe_cents($input['openingBalanceCents'],'Opening balance',true):($preview['opening_balance_cents']===null?null:(int)$preview['opening_balance_cents']);
        $closing=array_key_exists('closingBalanceCents',$input)&&$input['closingBalanceCents']!==null?safe_cents($input['closingBalanceCents'],'Closing balance',true):($preview['closing_balance_cents']===null?null:(int)$preview['closing_balance_cents']);
        $rate=(int)$preview['exchange_rate_micros']; $running=$opening; $clean=[]; $dates=[];
        tegh_r181_statement_resume($company,(string)$preview['currency'],operations_json_decode((string)$preview['rows_json'],'Statement rows'));
        foreach($rows as $index=>$row){
            if(!is_array($row)) fail('A statement row is invalid.');
            $date=safe_date($row['date']??'','Transaction date');assert_not_future_date($date,'Transaction date');
            $full=(string)($row['fullDescription']??'');$descriptionFields=statement_description_fields($full!==''&&mb_substr($full,0,500)===(string)($row['description']??'')?$full:($row['description']??''),'Description in statement row '.($index+1));$description=$descriptionFields['description'];$row=array_replace($row,$descriptionFields);
            $foreign=safe_cents($row['foreignAmountCents']??$row['amountCents']??0,'Transaction amount',true);
            if($foreign===0) fail('A genuine bank transaction cannot have a zero amount.');
            if($running!==null)$running+=$foreign; $dates[]=$date;$source=array_key_exists('sourceRunningBalanceCents',$row)&&$row['sourceRunningBalanceCents']!==null?safe_cents($row['sourceRunningBalanceCents'],'Source running balance',true):null;if($source!==null&&$running!==null&&$source!==$running)fail('Running balance does not reconcile at statement row '.($index+1).'.',422,'statement_running_balance_difference');$shown=$source??$running;
            $clean[]=['sequence'=>$index+1,'date'=>$date,'description'=>$description,'reference'=>optional_text($row['reference']??'',160)??'','foreignAmountCents'=>$foreign,
                'amountCents'=>convert_to_base_cents($foreign,tegh_r181_statement_row_rate($date,$rate)),'runningBalanceCents'=>$shown,'runningBalanceSource'=>$source!==null?'source':($shown!==null?'calculated':'unavailable')]+statement_description_metadata($row)+(isset($row['sourcePage'])?statement_converter_row_metadata($row):[])+tegh_r181_statement_row_fields($date,$rate);
        }
        if((strtotime(max($dates))-strtotime(min($dates)))>366*86400)fail('Validated transactions span more than 366 days.',422,'statement_period_invalid');
        $clean=operations_statement_mark_duplicates((string)$company['id'],operations_statement_rows_with_keys((string)$company['id'],(string)$preview['bank_account_id'],(string)$preview['currency'],$clean));$calculated=$running; $variance=($closing!==null&&$calculated!==null)?$closing-$calculated:null;
        db()->prepare('UPDATE statement_previews SET opening_balance_cents=?,closing_balance_cents=?,first_transaction_date=?,last_transaction_date=?,row_count=?,rows_json=? WHERE id=?')
          ->execute([$opening,$closing,min($dates),max($dates),count($clean),json_encode($clean,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR),$id]);
        audit_event($user,(string)$company['id'],'statement.preview_updated','statement_preview',$id,['rowCount'=>count($clean),'varianceCents'=>$variance]);
        db()->commit();
    } catch(Throwable $e){if(db()->inTransaction())db()->rollBack();throw $e;}
    json_response(['preview'=>['id'=>$id,'openingBalanceCents'=>$opening,'closingBalanceCents'=>$closing,'calculatedClosingBalanceCents'=>$calculated,'varianceCents'=>$variance,'rows'=>$clean]]);
}

function operations_statement_preview_cancel_service(array $user,array $company,string $id): array
{
    $companyId=(string)$company['id'];$sourcePath='';$filename='';
    db()->beginTransaction();try{$stmt=db()->prepare("SELECT source_path,filename,status FROM statement_previews WHERE id=? AND company_id=? FOR UPDATE");$stmt->execute([$id,$companyId]);$preview=$stmt->fetch();if(!$preview)fail('Statement preview not found.',404,'statement_preview_not_found');if((string)$preview['status']!=='draft')fail('Only a draft statement preview can be cancelled.',409,'statement_preview_decided');$sourcePath=(string)$preview['source_path'];$filename=(string)$preview['filename'];db()->prepare('DELETE FROM statement_previews WHERE id=? AND company_id=?')->execute([$id,$companyId]);audit_event($user,$companyId,'statement.preview_cancelled','statement_preview',$id,['filename'=>$filename]);db()->commit();}catch(Throwable $e){if(db()->inTransaction())db()->rollBack();throw $e;}
    if($sourcePath!=='')delete_private_file($sourcePath);return ['cancelled'=>true,'previewId'=>$id];
}

function operations_statement_preview_delete(array $user,array $company): never
{
    require_method('DELETE');require_csrf();require_company_role($company,'owner','bookkeeper');$input=request_json();$id=clean_text($input['previewId']??'','Statement preview',64);json_response(operations_statement_preview_cancel_service($user,$company,$id));
}

function operations_statement_approve_service(array $user,array $company,string $previewId,?array $selectedKeys=null,array $reviewedDuplicateKeys=[],bool $balanceGapAcknowledged=false,string $operationKey=''): array
{
    if(count($reviewedDuplicateKeys)>5000||array_filter($reviewedDuplicateKeys,static fn(mixed $key):bool=>!is_string($key)||preg_match('/^stmt_[a-f0-9]{40}$/',$key)!==1))fail('The reviewed duplicate selections are invalid.',422,'statement_duplicate_review_invalid');$reviewedDuplicateKeys=array_values(array_unique($reviewedDuplicateKeys));$reviewedLegacyIds=[];
    $companyId=(string)$company['id'];$legacySelectAll=$selectedKeys===null;$selectedKeys=$legacySelectAll?[]:array_values(array_unique(array_map(static fn(mixed $key):string=>trim((string)$key),$selectedKeys)));if(!$legacySelectAll&&(count($selectedKeys)<1||count($selectedKeys)>5000))fail('Select between 1 and 5,000 statement transactions.',422,'statement_selection_required');
    $operationKey=$operationKey!==''?clean_text($operationKey,'Import operation key',120):'statement:'.$previewId;
    $payloadHash=hash('sha256',json_encode(['companyId'=>$companyId,'userId'=>(string)$user['id'],'previewId'=>$previewId,'selectedKeys'=>$selectedKeys,'legacySelectAll'=>$legacySelectAll,'reviewedDuplicateKeys'=>$reviewedDuplicateKeys,'balanceGapAcknowledged'=>$balanceGapAcknowledged],JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));
    $priorReceipt=db()->prepare('SELECT payload_hash,result_json FROM bank_import_control_receipts WHERE company_id=? AND user_id=? AND operation_key=? LIMIT 1');$priorReceipt->execute([$companyId,(string)$user['id'],$operationKey]);$prior=$priorReceipt->fetch();
    if($prior){if(!hash_equals((string)$prior['payload_hash'],$payloadHash))fail('This import operation key was already used for a different approval.',409,'statement_operation_conflict');$saved=json_decode((string)$prior['result_json'],true,64,JSON_THROW_ON_ERROR);if(!is_array($saved))throw new RuntimeException('The saved import receipt is invalid.');return $saved;}
    db()->beginTransaction();try{
        $stmt=db()->prepare("SELECT sp.*,ba.account_type,ba.masked_number FROM statement_previews sp JOIN bank_accounts ba ON ba.id=sp.bank_account_id AND ba.company_id=sp.company_id AND ba.active=1 WHERE sp.id=? AND sp.company_id=? FOR UPDATE");$stmt->execute([$previewId,$companyId]);$p=$stmt->fetch();
        if(!$p)fail('Statement preview not found.',404,'statement_preview_not_found');if($p['status']!=='draft')fail('This statement preview has already been decided.',409,'statement_preview_decided');
        $accountLock=db()->prepare('SELECT id,ledger_account_id,currency,account_type FROM bank_accounts WHERE id=? AND company_id=? AND active=1 FOR UPDATE');$accountLock->execute([$p['bank_account_id'],$companyId]);$bank=$accountLock->fetch();if(!$bank)fail('The selected financial account is no longer available.',409,'statement_account_unavailable');
        $bookBefore=operations_bank_balance($companyId,(string)$bank['ledger_account_id'],'9999-12-31');
        $rows=operations_json_decode((string)$p['rows_json'],'Statement rows');$rows=operations_statement_mark_duplicates($companyId,operations_statement_rows_with_keys($companyId,(string)$p['bank_account_id'],(string)$p['currency'],$rows));$byKey=[];foreach($rows as $row)$byKey[(string)$row['selectionKey']]=$row;if($legacySelectAll)$selectedKeys=array_keys(array_filter($byKey,static fn(array $row):bool=>!empty($row['eligible'])));$selectedRows=[];foreach($selectedKeys as $key){if(!isset($byKey[$key]))fail('The selected statement rows no longer match this preview.',409,'statement_selection_changed');if(empty($byKey[$key]['eligible']))fail('A selected statement row was already imported and is no longer eligible.',409,'statement_duplicate_selection');if(!empty($byKey[$key]['requiresDuplicateReview'])){if(!in_array($key,$reviewedDuplicateKeys,true))fail('Review the possible duplicate against the older source statement and explicitly confirm that it is a separate transaction.',409,'statement_duplicate_review_required');$reviewedLegacyIds=array_merge($reviewedLegacyIds,$byKey[$key]['legacyDuplicateIds']??[]);}$selectedRows[]=$byKey[$key];}$eligibleCount=count(array_filter($rows,static fn(array $row):bool=>!empty($row['eligible'])));$allSelected=count($selectedRows)===count($rows);
        if($p['opening_balance_cents']!==null&&$p['closing_balance_cents']!==null){$sum=array_sum(array_map(static fn(array $r):int=>(int)$r['foreignAmountCents'],$rows));$variance=(int)$p['closing_balance_cents']-((int)$p['opening_balance_cents']+$sum);if($variance!==0)fail('The statement running balance does not agree with the stated closing balance. Correct the preview before approving it.',409,'statement_balance_mismatch',['varianceCents'=>$variance]);}
        elseif(!$balanceGapAcknowledged)fail('Balance check unavailable — review the complete rows and explicitly acknowledge the missing independent opening/closing balance.',422,'statement_balance_acknowledgement_required');
        $batchId=new_id('import');
        db()->prepare("INSERT INTO import_batches (id,company_id,bank_account_id,filename,file_type,source_path,preview_id,status,row_count,duplicate_count,currency,exchange_rate_micros,opening_balance_cents,closing_balance_cents) VALUES (?,?,?,?,?,?,?,'extracted',0,0,?,?,?,?)")
            ->execute([$batchId,$companyId,$p['bank_account_id'],$p['filename'],$p['file_type'],$p['source_path'],$previewId,$p['currency'],$p['exchange_rate_micros'],$allSelected?$p['opening_balance_cents']:null,$allSelected?$p['closing_balance_cents']:null]);
        $accountCodes=account_code_map($companyId);$inserted=0;$voucherItems=[];$duplicates=count(array_filter($rows,static fn(array $row):bool=>!empty($row['duplicate'])));$created=[];
        $dupe=db()->prepare('SELECT id FROM bank_transactions WHERE company_id=? AND source_hash=? LIMIT 1');
        $ins=db()->prepare("INSERT INTO bank_transactions (id,company_id,bank_account_id,import_batch_id,transaction_date,description,reference,normalized_merchant,amount_cents,currency,foreign_amount_cents,exchange_rate_micros,suggested_account_id,tax_code,confidence,suggestion_source,source_hash,source_row_number,source_sequence,source_running_balance_cents,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'pending')");
        foreach($selectedRows as $row){$foreign=(int)$row['foreignAmountCents'];$base=(int)$row['amountCents'];$hash=(string)$row['sourceFingerprint'];$dupe->execute([$companyId,$hash]);if($dupe->fetchColumn()!==false){$duplicates++;continue;}$s=statement_import_row_suggestion($companyId,$row,$base,$accountCodes);$transactionId=new_id('btx');$ins->execute([$transactionId,$companyId,$p['bank_account_id'],$batchId,$row['date'],$row['description'],$row['reference']??null,$s['merchant'],$base,$p['currency'],$foreign,(int)($row['exchangeRateMicros']??$p['exchange_rate_micros']),$s['accountId'],$s['taxCode'],$s['confidence'],$s['source'],$hash,isset($row['sourceRow'])?(int)$row['sourceRow']:null,isset($row['sequence'])?(int)$row['sequence']:null,$row['runningBalanceCents']??null]);$voucherItems[]=['sourceId'=>$transactionId,'date'=>(string)$row['date'],'description'=>'Bank statement · '.(string)$row['description'],'totalCents'=>abs($base)];if(schema_table_exists('bank_transaction_source_text'))db()->prepare('INSERT INTO bank_transaction_source_text(transaction_id,company_id,source_fingerprint,full_description) VALUES(?,?,?,?)')->execute([$transactionId,$companyId,$hash,(string)($row['fullDescription']??$row['description'])]);$created[]=['id'=>$transactionId,'description'=>(string)$row['description'],'reference'=>(string)($row['reference']??''),'date'=>(string)$row['date'],'runningBalanceCents'=>$row['runningBalanceCents']??null];$inserted++;}
        if($inserted===0&&$duplicates>0)fail('This statement has already been imported. No duplicate batch was created.',409,'statement_duplicate');
        // V-98: vouchers are numbered after the rows are written, in one block, so the company sequence lock (which
        // every save in the company waits on) is held only from here to the commit, not for the whole statement.
        voucher_register_saved_many($user,$companyId,'BT','BS','bank_transaction',$voucherItems);
        db()->prepare("UPDATE import_batches SET status='needs_review',row_count=?,duplicate_count=? WHERE id=?")->execute([$inserted,$duplicates,$batchId]);
        // Release the original full-file hash after the decision so a user may
        // re-upload the same source file later and select previously omitted
        // lines. Per-line fingerprints still prevent duplicate transactions.
        db()->prepare("UPDATE statement_previews SET status='approved',approved_batch_id=?,source_sha256=SHA2(CONCAT(source_sha256,'|approved|',id),256) WHERE id=?")->execute([$batchId,$previewId]);
        $omitted=max(0,count($rows)-$duplicates-count($selectedRows));$coverageDates=array_values(array_filter(array_map(static fn(array $row):string=>(string)($row['date']??''),$rows)));sort($coverageDates);$coverageStart=$coverageDates[0]??null;$coverageEnd=$coverageDates!==[]?$coverageDates[count($coverageDates)-1]:null;
        $moneyIn=array_sum(array_map(static fn(array $row):int=>max(0,(int)$row['foreignAmountCents']),$rows));$moneyOut=array_sum(array_map(static fn(array $row):int=>max(0,-(int)$row['foreignAmountCents']),$rows));$sourceOpening=$p['opening_balance_cents']===null?null:(int)$p['opening_balance_cents'];$sourceClosing=$p['closing_balance_cents']===null?null:(int)$p['closing_balance_cents'];$calculatedClosing=$sourceOpening===null?null:$sourceOpening+$moneyIn-$moneyOut;$difference=$sourceClosing!==null&&$calculatedClosing!==null?$sourceClosing-$calculatedClosing:null;
        $anchorStmt=db()->prepare("SELECT balance_cents,anchor_date,revision FROM bank_statement_balance_anchors WHERE company_id=? AND bank_account_id=? AND status='active' ORDER BY anchor_date DESC,revision DESC LIMIT 1 FOR UPDATE");$anchorStmt->execute([$companyId,$p['bank_account_id']]);$priorAnchor=$anchorStmt->fetch();$priorStatement=$priorAnchor?(int)$priorAnchor['balance_cents']:null;$projected=$allSelected&&$sourceClosing!==null?$sourceClosing:($priorStatement!==null?$priorStatement+array_sum(array_map(static fn(array $row):int=>(int)$row['foreignAmountCents'],$selectedRows)):null);
        $invalid=count(array_filter($rows,static fn(array $row):bool=>!empty($row['userExcluded'])||empty($row['date'])||!isset($row['foreignAmountCents'])));$state=$sourceOpening===null||$sourceClosing===null?'balance_check_unavailable':($difference!==0?'difference_found':(!$allSelected||$omitted>0?'partial_import':($priorStatement===null&&$sourceOpening===null?'history_gap':'checks_passed_review_required')));
        if($allSelected&&$sourceClosing!==null&&$coverageEnd!==null){$revision=(int)($priorAnchor['revision']??0)+1;$sourceChecksum=(string)$p['source_sha256'];db()->prepare("UPDATE bank_statement_balance_anchors SET status='superseded' WHERE company_id=? AND bank_account_id=? AND status='active' AND anchor_date<=?")->execute([$companyId,$p['bank_account_id'],$coverageEnd]);db()->prepare("INSERT INTO bank_statement_balance_anchors(id,company_id,bank_account_id,anchor_date,balance_cents,currency,provenance,source_checksum,evidence_json,revision,status,created_by) VALUES(?,?,?,?,?,?,'source_file',?,?,?,'active',?)")->execute([new_id('stmtanchor'),$companyId,$p['bank_account_id'],$coverageEnd,$sourceClosing,$p['currency'],$sourceChecksum,json_encode(['previewId'=>$previewId,'importBatchId'=>$batchId,'openingBalanceCents'=>$sourceOpening,'closingBalanceCents'=>$sourceClosing,'calculatedClosingBalanceCents'=>$calculatedClosing],JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR),$revision,$user['id']]);}
        $result=['id'=>$batchId,'status'=>'needs_review','rowCount'=>$inserted,'selectedCount'=>count($selectedRows),'omittedCount'=>$omitted,'duplicateCount'=>$duplicates,'created'=>$created,'control'=>['operationKey'=>$operationKey,'coverageStart'=>$coverageStart,'coverageEnd'=>$coverageEnd,'currency'=>(string)$p['currency'],'parsedCount'=>count($rows),'eligibleCount'=>$eligibleCount,'existingCount'=>$duplicates,'invalidCount'=>$invalid,'moneyInCents'=>$moneyIn,'moneyOutCents'=>$moneyOut,'sourceOpeningCents'=>$sourceOpening,'calculatedClosingCents'=>$calculatedClosing,'sourceClosingCents'=>$sourceClosing,'differenceCents'=>$difference,'priorStatementBalanceCents'=>$priorStatement,'projectedStatementBalanceCents'=>$projected,'bookBalanceBeforeCents'=>$bookBefore,'bookBalanceAfterCents'=>$bookBefore,'completenessState'=>$state]];
        db()->prepare('INSERT INTO bank_import_control_receipts(id,company_id,user_id,preview_id,import_batch_id,bank_account_id,operation_key,payload_hash,source_checksum,coverage_start,coverage_end,currency,parsed_count,selected_count,existing_count,invalid_count,omitted_count,money_in_cents,money_out_cents,source_opening_cents,calculated_closing_cents,source_closing_cents,difference_cents,prior_statement_balance_cents,projected_statement_balance_cents,book_balance_before_cents,book_balance_after_cents,completeness_state,result_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')->execute([new_id('importreceipt'),$companyId,$user['id'],$previewId,$batchId,$p['bank_account_id'],$operationKey,$payloadHash,$p['source_sha256'],$coverageStart,$coverageEnd,$p['currency'],count($rows),count($selectedRows),$duplicates,$invalid,$omitted,$moneyIn,$moneyOut,$sourceOpening,$calculatedClosing,$sourceClosing,$difference,$priorStatement,$projected,$bookBefore,$bookBefore,$state,json_encode($result,JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR)]);
        audit_event($user,$companyId,'statement.approved','import_batch',$batchId,['previewId'=>$previewId,'operationKey'=>$operationKey,'selectedCount'=>count($selectedRows),'selectedKeys'=>$selectedKeys,'omittedCount'=>$omitted,'insertedCount'=>$inserted,'duplicateCount'=>$duplicates,'reviewedDuplicateKeys'=>array_values(array_intersect($selectedKeys,$reviewedDuplicateKeys)),'reviewedLegacyTransactionIds'=>array_values(array_unique($reviewedLegacyIds)),'balanceGapAcknowledged'=>$balanceGapAcknowledged,'completenessState'=>$state]);db()->commit();
    }catch(Throwable $e){if(db()->inTransaction())db()->rollBack();throw $e;}
    return $result;
}

function operations_statement_approve(array $user,array $company): never
{
    require_method('POST');require_csrf();require_company_role($company,'owner','bookkeeper');$input=request_json();$previewId=clean_text($input['previewId']??'','Statement preview',64);$keys=$input['selectedKeys']??null;if(!is_array($keys))fail('Choose at least one statement transaction.',422,'statement_selection_required');$reviewed=$input['reviewedDuplicateKeys']??[];if(!is_array($reviewed))fail('The reviewed duplicate selections must be a list.',422,'statement_duplicate_review_invalid');json_response(['batch'=>operations_statement_approve_service($user,$company,$previewId,$keys,$reviewed,($input['balanceGapAcknowledged']??false)===true,clean_text($input['operationKey']??('statement:'.$previewId),'Import operation key',120))],201);
}
