<?php
declare(strict_types=1);

// Stage B: Assistant confirmation, authorization and authorized execution. Moved unchanged from ai_actions_v5600.php, which loads this file.

function tegh_confirmation_window_minutes(string $actionId,array $payload,?int $requested=null): int
{
    $windows=config('ai.confirmation_windows_minutes');$configured=is_array($windows)&&array_key_exists($actionId,$windows)?(int)$windows[$actionId]:null;$minutes=$configured??$requested??15;$minutes=max(1,min(60,$minutes));
    if($actionId==='bank.transactions.delete')$minutes=min($minutes,5);
    if($actionId==='journal.post'){$journal=is_array($payload['journal']??null)?$payload['journal']:$payload;$total=(int)($journal['debitsCents']??0);$threshold=max(100000,min(1000000000,(int)(config('ai.journal_step_up_threshold_cents')??1000000)));if($total>$threshold)$minutes=min($minutes,5);}
    return $minutes;
}

function tegh_agent_authorization(array $user,array $company,string $actionId,array $payload,?int $minutes=null,string $conversationId='',string $planId='',string $taskId=''): string
{
    $action=tegh_action_get($actionId);tegh_action_assert_permission($company,$action);$companyId=(string)$company['id'];$userId=(string)$user['id'];$minutes=tegh_confirmation_window_minutes($actionId,$payload,$minutes);
    if(tegh_action_execution_class($action)!=='authorized')fail('That action is not an authorized commit class.',409,'authorization_class_invalid');
    if(empty($action['supports_ai_execution']))fail('That protected action must be completed in its existing Tegh workflow.',409,'authorization_adapter_unavailable');
    $canonical=tegh_json($payload);$payloadHash=hash('sha256',$canonical);$id=new_id('aiaction');
    if($conversationId===''&&function_exists('tegh_human_conversation')&&schema_table_exists('ai_agent_conversations')){$conv=tegh_human_conversation($user,$company,'','guided');$conversationId=(string)$conv['id'];}
    $clientOperationKey=trim((string)($payload['_teghOperationKey']??''));
    $operationKey=$clientOperationKey!==''
        ? hash('sha256','user-operation|'.$companyId.'|'.$userId.'|'.$actionId.'|'.$clientOperationKey)
        : (function_exists('tegh_human_operation_key')?tegh_human_operation_key($user,$company,$actionId,$payload,$conversationId,$planId,''):hash('sha256',$companyId.'|'.$userId.'|'.$actionId.'|'.$canonical));
    if(schema_column_exists('ai_agent_action_authorizations','operation_key')){
        $existing=db()->prepare("SELECT id,status,result_status,result_json,payload_hash,payload_json FROM ai_agent_action_authorizations WHERE company_id=? AND user_id=? AND operation_key=? AND action_type=? AND status IN ('pending','authorized','completed') ORDER BY created_at DESC LIMIT 1");
        $existing->execute([$companyId,$userId,$operationKey,'app:'.$actionId]);$prior=$existing->fetch();if($prior){
            if(!hash_equals((string)$prior['payload_hash'],$payloadHash)){
                $previous=json_decode((string)$prior['payload_json'],true);$samePreparedWork=is_array($previous)
                    && (string)($previous['_teghOperationKey']??'')===$clientOperationKey
                    && (string)($previous['companyId']??'')===$companyId
                    && (string)($previous['userId']??'')===$userId
                    && (string)($previous['sourceRevisionHash']??'')===(string)($payload['sourceRevisionHash']??'')
                    && tegh_json($previous['decisions']??[])===tegh_json($payload['decisions']??[]);
                if(!$samePreparedWork)fail('That operation key was already used for different prepared work.',409,'operation_key_conflict');
            }
            return (string)$prior['id'];
        }
    }
    db()->prepare("UPDATE ai_agent_action_authorizations SET status='expired' WHERE company_id=? AND user_id=? AND status='pending' AND expires_at<UTC_TIMESTAMP()")->execute([$companyId,$userId]);
    // Latest pending confirmation wins. Authorized/completed operations are not cancelled by a new request.
    db()->prepare("UPDATE ai_agent_action_authorizations SET status='cancelled',result_status=IF(result_status='none','failed',result_status) WHERE company_id=? AND user_id=? AND status='pending' AND action_type LIKE 'app:%'")->execute([$companyId,$userId]);
    if(schema_column_exists('ai_agent_action_authorizations','operation_key')){
        db()->prepare("INSERT INTO ai_agent_action_authorizations (id,company_id,user_id,action_type,payload_json,payload_hash,status,expires_at,conversation_id,plan_id,task_id,operation_key,result_status) VALUES (?,?,?,?,?,?,'pending',DATE_ADD(UTC_TIMESTAMP(),INTERVAL $minutes MINUTE),?,?,?,?, 'none')")
            ->execute([$id,$companyId,$userId,'app:'.$actionId,$canonical,$payloadHash,$conversationId?:null,$planId?:null,$taskId?:null,$operationKey]);
    } else {
        db()->prepare("INSERT INTO ai_agent_action_authorizations (id,company_id,user_id,action_type,payload_json,payload_hash,status,expires_at) VALUES (?,?,?,?,?,?,'pending',DATE_ADD(UTC_TIMESTAMP(),INTERVAL $minutes MINUTE))")
            ->execute([$id,$companyId,$userId,'app:'.$actionId,$canonical,$payloadHash]);
    }
    audit_event($user,$companyId,'ai_agent.authorization_prepared','ai_agent_action',$id,['actionId'=>$actionId,'payloadHash'=>$payloadHash,'operationKeyHash'=>hash('sha256',$operationKey),'conversationIdHash'=>$conversationId!==''?hash('sha256',$conversationId):null,'planIdHash'=>$planId!==''?hash('sha256',$planId):null]);
    return $id;
}

function tegh_agent_result_get(string $id,array $user,array $company): array
{
    tegh_agent_schema_ready();
    $stmt=db()->prepare('SELECT * FROM ai_agent_result_sets WHERE id=? AND company_id=? AND user_id=? AND expires_at>UTC_TIMESTAMP() LIMIT 1');
    $stmt->execute([$id,(string)$company['id'],(string)$user['id']]);$row=$stmt->fetch();
    if(!$row) fail('That Ask Tegh result list is no longer available. Run the query again.',409,'result_set_stale');
    foreach(['query_json'=>'query','record_ids_json'=>'recordIds','selected_ids_json'=>'selectedIds','status_snapshot_json'=>'statusSnapshot'] as $src=>$dst){$row[$dst]=json_decode((string)$row[$src],true)?:[];}
    return $row;
}

/** Build the exact accounting identity protected between preview and commit. */
function tegh_agent_snapshot_identity(array $row): array
{
    if(is_array($row['_teghIdentity']??null)){
        $identity=(array)$row['_teghIdentity'];unset($identity['recordHash']);ksort($identity);
    }else{
        // Keep this field order stable: existing schema-34 result sets already
        // carry hashes produced from this canonical bank-transaction identity.
        $identity=['status'=>(string)($row['status']??''),'amountCents'=>(int)($row['amount_cents']??0),'accountId'=>(string)($row['decided_account_id']??''),'taxCode'=>(string)($row['tax_code']??''),'sourceHash'=>(string)($row['source_hash']??''),'updatedAt'=>(string)($row['updated_at']??'')];
    }
    $identity['recordHash']=hash('sha256',tegh_json($identity));return $identity;
}

/** @param array<int,array<string,mixed>> $rows */
function tegh_agent_status_snapshot(array $rows): array
{
    $snapshot=[];foreach($rows as $row){$id=(string)($row['id']??'');if($id!=='')$snapshot[$id]=tegh_agent_snapshot_identity($row);}return $snapshot;
}

function tegh_agent_result_save(array $user,array $company,array $query,array $rows,?string $existingId=null,array $selected=[]): array
{
    $conversationId='';if(function_exists('tegh_human_conversation')&&schema_table_exists('ai_agent_conversations')){try{$conv=tegh_human_conversation($user,$company,'','guided');$conversationId=(string)$conv['id'];}catch(Throwable){}}
    $ids=array_map(static fn(array $r):string=>(string)$r['id'],$rows);$snapshot=tegh_agent_status_snapshot($rows);
    if($existingId){
        $current=tegh_agent_result_get($existingId,$user,$company);
        $selected=array_values(array_intersect($selected?:($current['selectedIds']??[]),$ids));
        $scopeChanged=tegh_json($current['query']??[])!==tegh_json($query) || tegh_json($current['recordIds']??[])!==tegh_json($ids) || tegh_json($current['selectedIds']??[])!==tegh_json($selected);
        $confirmationInvalidated=false;
        if($scopeChanged){
            // A prepared approval is bound to the exact visible/selected scope shown in its preview.
            $stmt=db()->prepare("SELECT pending_confirmation_id FROM ai_agent_tasks WHERE company_id=? AND user_id=? AND result_set_id=? AND status='waiting_confirmation'");
            $stmt->execute([(string)$company['id'],(string)$user['id'],$existingId]);$pendingTasks=$stmt->fetchAll();$confirmationInvalidated=count($pendingTasks)>0;
            foreach($pendingTasks as $task){$cid=trim((string)($task['pending_confirmation_id']??''));if($cid!=='')db()->prepare("UPDATE ai_agent_action_authorizations SET status='cancelled' WHERE id=? AND company_id=? AND user_id=? AND status='pending'")->execute([$cid,(string)$company['id'],(string)$user['id']]);}
            db()->prepare("UPDATE ai_agent_tasks SET status='cancelled',workflow_state='result_scope_changed',pending_confirmation_id=NULL WHERE company_id=? AND user_id=? AND result_set_id=? AND status='waiting_confirmation'")
                ->execute([(string)$company['id'],(string)$user['id'],$existingId]);
        }
        if($conversationId!==''&&schema_column_exists('ai_agent_result_sets','conversation_id'))db()->prepare('UPDATE ai_agent_result_sets SET query_json=?,record_ids_json=?,selected_ids_json=?,status_snapshot_json=?,conversation_id=?,expires_at=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 60 MINUTE) WHERE id=? AND company_id=? AND user_id=?')->execute([tegh_json($query),tegh_json($ids),tegh_json($selected),tegh_json($snapshot),$conversationId,$existingId,(string)$company['id'],(string)$user['id']]);
        else db()->prepare('UPDATE ai_agent_result_sets SET query_json=?,record_ids_json=?,selected_ids_json=?,status_snapshot_json=?,expires_at=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 60 MINUTE) WHERE id=? AND company_id=? AND user_id=?')->execute([tegh_json($query),tegh_json($ids),tegh_json($selected),tegh_json($snapshot),$existingId,(string)$company['id'],(string)$user['id']]);
        if($conversationId!==''&&function_exists('tegh_human_conversation_touch'))tegh_human_conversation_touch($user,$company,$conversationId,'result_set_updated',['resultSets'=>[$existingId]]);
        return ['id'=>$existingId,'recordIds'=>$ids,'selectedIds'=>$selected,'query'=>$query,'scopeChanged'=>$scopeChanged,'confirmationInvalidated'=>$confirmationInvalidated];
    }
    $id=new_id('airesult');
    if($conversationId!==''&&schema_column_exists('ai_agent_result_sets','conversation_id'))db()->prepare("INSERT INTO ai_agent_result_sets (id,company_id,user_id,conversation_id,kind,query_json,record_ids_json,selected_ids_json,status_snapshot_json,expires_at) VALUES (?,?,?,?,'bank_transactions',?,?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 60 MINUTE))")->execute([$id,(string)$company['id'],(string)$user['id'],$conversationId,tegh_json($query),tegh_json($ids),tegh_json($selected),tegh_json($snapshot)]);
    else db()->prepare("INSERT INTO ai_agent_result_sets (id,company_id,user_id,kind,query_json,record_ids_json,selected_ids_json,status_snapshot_json,expires_at) VALUES (?,?,?,'bank_transactions',?,?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 60 MINUTE))")->execute([$id,(string)$company['id'],(string)$user['id'],tegh_json($query),tegh_json($ids),tegh_json($selected),tegh_json($snapshot)]);
    if($conversationId!==''&&function_exists('tegh_human_conversation_touch'))tegh_human_conversation_touch($user,$company,$conversationId,'result_set_created',['resultSets'=>[$id]]);
    return ['id'=>$id,'recordIds'=>$ids,'selectedIds'=>$selected,'query'=>$query];
}

function tegh_agent_result_assert_unchanged(array $result,array $rows,array $targetIds): void
{
    $snapshot=(array)($result['statusSnapshot']??[]);$by=[];foreach($rows as $r)$by[(string)$r['id']]=$r;
    foreach(array_values(array_unique(array_map('strval',$targetIds))) as $id){
        $prior=$snapshot[$id]??null;$row=$by[$id]??null;if(!$row)fail('A transaction in the approved result set is no longer available. Refresh the list and review it again.',409,'result_set_changed');
        if(is_string($prior)){if((string)$row['status']!==$prior)fail('A transaction changed after the Ask Tegh preview. Refresh the result set before continuing.',409,'result_set_changed');continue;}
        if(!is_array($prior))fail('The Ask Tegh result snapshot is incomplete. Refresh the result set before continuing.',409,'result_set_changed');
        $current=tegh_agent_snapshot_identity($row);
        // Build 4400 fresh target reads include the full accounting identity used in
        // the preview. Any source/status/amount/account/tax/version change invalidates
        // the prepared confirmation and requires a fresh impact preview.
        if(isset($prior['recordHash'])){if(!hash_equals((string)$prior['recordHash'],(string)$current['recordHash']))fail('An accounting record changed after the Ask Tegh preview. Refresh and review the accounting impact again.',409,'result_set_changed');continue;}
        foreach(['status','amountCents','accountId','taxCode','sourceHash','updatedAt'] as $key)if(($prior[$key]??null)!==($current[$key]??null))fail('A transaction changed after the Ask Tegh preview. Refresh the result set and review the accounting impact again.',409,'result_set_changed');
    }
}

function tegh_extract_target_ids(array $result): array
{
    $selected=$result['selectedIds']??[];return array_values($selected?:($result['recordIds']??[]));
}

function tegh_fresh_bank_targets(array $company,array $ids): array
{
    if(!$ids)return ['eligible'=>[],'ineligible'=>[],'rows'=>[]];$ids=array_slice(array_values(array_unique($ids)),0,100);$ph=implode(',',array_fill(0,count($ids),'?'));
    $stmt=db()->prepare("SELECT bt.id,bt.transaction_date,bt.description,bt.amount_cents,bt.status,bt.decided_account_id,bt.tax_code,bt.source_hash,bt.updated_at,CASE WHEN EXISTS(SELECT 1 FROM reconciliation_items ri JOIN reconciliations r ON r.id=ri.reconciliation_id WHERE ri.bank_transaction_id=bt.id AND r.company_id=bt.company_id AND r.status='complete') THEN 1 ELSE 0 END reconciled FROM bank_transactions bt WHERE bt.company_id=? AND bt.id IN ($ph)");
    $stmt->execute(array_merge([(string)$company['id']],$ids));$rows=$stmt->fetchAll();$by=[];foreach($rows as $r)$by[(string)$r['id']]=$r;$eligible=[];$bad=[];
    foreach($ids as $id){$r=$by[$id]??null;if(!$r){$bad[]=['id'=>$id,'reason'=>'no_longer_available'];continue;}if((string)$r['status']!=='pending'){$bad[]=['id'=>$id,'reason'=>'status_'.$r['status']];continue;}if((bool)$r['reconciled']){$bad[]=['id'=>$id,'reason'=>'reconciled'];continue;}$eligible[]=$id;}
    return ['eligible'=>$eligible,'ineligible'=>$bad,'rows'=>$rows];
}

function tegh_fresh_bank_destructive_targets(array $company,array $ids,string $action): array
{
    if(!$ids)return ['eligible'=>[],'ineligible'=>[],'rows'=>[]];$ids=array_slice(array_values(array_unique(array_map('strval',$ids))),0,100);$ph=implode(',',array_fill(0,count($ids),'?'));
    $stmt=db()->prepare("SELECT bt.id,bt.status,bt.journal_entry_id,CASE WHEN EXISTS(SELECT 1 FROM reconciliation_items ri JOIN reconciliations r ON r.id=ri.reconciliation_id WHERE ri.bank_transaction_id=bt.id AND r.company_id=bt.company_id AND r.status='complete') THEN 1 ELSE 0 END reconciled FROM bank_transactions bt WHERE bt.company_id=? AND bt.id IN ($ph)");
    $stmt->execute(array_merge([(string)$company['id']],$ids));$rows=$stmt->fetchAll();$by=[];foreach($rows as $r)$by[(string)$r['id']]=$r;$eligible=[];$bad=[];
    foreach($ids as $id){$r=$by[$id]??null;if(!$r){$bad[]=['id'=>$id,'reason'=>'no_longer_available'];continue;}if((bool)$r['reconciled']){$bad[]=['id'=>$id,'reason'=>'reconciled'];continue;}
        if($action==='exclude'){if((string)$r['status']!=='pending'){$bad[]=['id'=>$id,'reason'=>'status_'.$r['status']];continue;}}
        else {if(!in_array((string)$r['status'],['pending','excluded'],true) || $r['journal_entry_id']!==null){$bad[]=['id'=>$id,'reason'=>'protected_or_posted'];continue;}}
        $eligible[]=$id;
    }
    return ['eligible'=>$eligible,'ineligible'=>$bad,'rows'=>$rows];
}

/**
 * Return company-scoped Chart of Accounts identities used by a resolved journal.
 * Accounts has no updated_at column in schema 34, so every accounting-relevant
 * field is included in the canonical identity instead of relying on a phantom
 * version field.
 */
function tegh_journal_authorization_identity_rows(array $company,array $journal): array
{
    $ids=[];foreach((array)($journal['lines']??[]) as $line){$id=trim((string)($line['accountId']??''));if($id!=='')$ids[]=$id;}
    $ids=array_values(array_unique($ids));sort($ids,SORT_STRING);if(!$ids)fail('The journal preview has no account identities to protect.',409,'authorization_snapshot_incomplete');
    $ph=implode(',',array_fill(0,count($ids),'?'));
    $stmt=db()->prepare("SELECT id,code,name,account_type,normal_balance,is_control,active FROM accounts WHERE company_id=? AND id IN ($ph)");
    $stmt->execute(array_merge([(string)$company['id']],$ids));$found=[];foreach($stmt->fetchAll() as $row)$found[(string)$row['id']]=$row;
    $rows=[];foreach($ids as $id){$row=$found[$id]??null;if(!$row)fail('An account in the journal preview is no longer available. Review the journal again.',409,'result_set_changed');$rows[]=['id'=>$id,'_teghIdentity'=>[
        'kind'=>'journal_account','accountId'=>$id,'accountCode'=>(string)$row['code'],'accountName'=>(string)$row['name'],'accountType'=>(string)$row['account_type'],'normalBalance'=>(string)$row['normal_balance'],'isControl'=>(bool)$row['is_control'],'active'=>(bool)$row['active'],
    ]];}
    return $rows;
}

function tegh_journal_authorization_guard(array $company,array $journal): array
{
    $rows=tegh_journal_authorization_identity_rows($company,$journal);$targetIds=array_map(static fn(array $row):string=>(string)$row['id'],$rows);
    return ['statusSnapshot'=>tegh_agent_status_snapshot($rows),'targetIds'=>$targetIds];
}

function tegh_prepare_confirmation(array $user,array $company,string $actionId,string $intent,array $payload,array $preview,?string $resultSetId=null,array $routing=[]): array
{
    $action=tegh_action_get($actionId);tegh_action_assert_permission($company,$action,$user);$class=tegh_action_execution_class($action);
    $payload['_teghAi']=[
        'actionId'=>$actionId,'path'=>(string)($routing['path']??'deterministic_command'),
        'confidence'=>max(0.0,min(1.0,(float)($routing['confidence']??1.0))),
        'model'=>(string)($routing['model']??'none'),
        'mode'=>in_array((string)($routing['mode']??''),['guided','full'],true)?(string)$routing['mode']:'',
        'registryVersion'=>(string)($routing['registryVersion']??(defined('TEGH_ROUTER_VERSION')?TEGH_ROUTER_VERSION:'registry')),
    ];
    if($class==='prepared'){
        tegh_agent_cancel_active($user,$company,'prepared_action_replaced');
        $task=tegh_agent_task($user,$company,$actionId,$intent,'prepared_for_review',$payload,[],$resultSetId,null,false);
        audit_event($user,(string)$company['id'],'ai_agent.action_prepared','ai_agent_task',(string)$task['id'],['actionId'=>$actionId,'executionClass'=>'prepared','path'=>$payload['_teghAi']['path'],'confidence'=>$payload['_teghAi']['confidence'],'model'=>$payload['_teghAi']['model'],'registryVersion'=>$payload['_teghAi']['registryVersion'],'posted'=>0]);
        $prefill=$payload;unset($prefill['_teghAi']);
        return ['recognized'=>true,'kind'=>'prepared','executionClass'=>'prepared','actionId'=>$actionId,'task'=>$task,'preview'=>$preview,'prefill'=>$prefill,'navigation'=>(string)$action['route'],'message'=>'The known details are prepared in the existing Tegh workflow. Review and save them there; nothing has been committed.'];
    }
    if($class!=='authorized')fail('That action does not require an accounting authorization.',409,'authorization_not_required');
    if(empty($action['supports_ai_execution']))fail('That protected action must be completed in its existing Tegh workflow.',409,'authorization_adapter_unavailable');
    if($actionId==='journal.post'){
        if(!function_exists('agent_resolve_posting_payload'))fail('The validated journal service is unavailable.',503,'authorization_adapter_unavailable');
        $journal=is_array($payload['journal']??null)?$payload['journal']:[];$resolved=agent_resolve_posting_payload($company,$journal);
        $payload['journal']=$resolved;$payload['_teghResultGuard']=tegh_journal_authorization_guard($company,$resolved);
    }
    // Replacement order matters: invalidate stale task/confirmation state, create a task, then bind one server-generated confirmation to it.
    tegh_agent_cancel_active($user,$company,'superseded');
    $task=tegh_agent_task($user,$company,$actionId,$intent,'ready_for_approval',$payload,[],$resultSetId,null,false);
    $minutes=tegh_confirmation_window_minutes($actionId,$payload);$confirmationId=tegh_agent_authorization($user,$company,$actionId,$payload,$minutes,(string)($task['conversationId']??''),(string)($task['planId']??''),(string)$task['id']);
    tegh_agent_task_update((string)$task['id'],$user,$company,['pending_confirmation_id'=>$confirmationId,'status'=>'waiting_confirmation']);$task['confirmationId']=$confirmationId;$task['status']='waiting_confirmation';
    if(!empty($task['planId'])&&schema_table_exists('ai_agent_plans'))db()->prepare("UPDATE ai_agent_plans SET status='waiting_confirmation',requires_confirmation=1 WHERE id=? AND company_id=? AND user_id=?")->execute([(string)$task['planId'],(string)$company['id'],(string)$user['id']]);
    if(function_exists('tegh_ai_record_event'))tegh_ai_record_event($user,$company,'suggestion_offered',['question'=>$intent,'module'=>(string)(tegh_action_get($actionId)['module']??''),'actionId'=>$actionId,'intentCategory'=>'Prepare','signal'=>0,'outcome'=>'prepared','confidenceBps'=>9000,'resultSetId'=>$resultSetId,'confirmationIdHash'=>hash('sha256',$confirmationId)]);
    return ['recognized'=>true,'kind'=>'confirmation','actionId'=>$actionId,'task'=>$task,'confirmationId'=>$confirmationId,'confirmationExpiresInSeconds'=>$minutes*60,'operationKey'=>schema_column_exists('ai_agent_action_authorizations','operation_key')?(function()use($confirmationId,$company,$user){$q=db()->prepare('SELECT operation_key FROM ai_agent_action_authorizations WHERE id=? AND company_id=? AND user_id=?');$q->execute([$confirmationId,(string)$company['id'],(string)$user['id']]);return (string)($q->fetchColumn()?:'');})():'','preview'=>$preview,'message'=>'Ready for approval.'];
}

function tegh_fresh_bank_identity_rows(array $company,array $ids): array
{
    $ids=array_values(array_unique(array_map('strval',$ids)));if(!$ids)return [];$ph=implode(',',array_fill(0,count($ids),'?'));
    $q=db()->prepare("SELECT id,status,amount_cents,decided_account_id,tax_code,source_hash,updated_at FROM bank_transactions WHERE company_id=? AND id IN ($ph)");
    $q->execute(array_merge([(string)$company['id']],$ids));return $q->fetchAll();
}

function tegh_execute_bank_authorization(array $user,array $company,string $actionId,array $payload,bool $resuming=false): array
{
    $resultSetId=clean_text($payload['resultSetId']??'','Result set',64);$result=tegh_agent_result_get($resultSetId,$user,$company);
    $targets=array_values(array_unique(array_map('strval',(array)($payload['targetIds']??[]))));if(!$targets)fail('The approved transaction scope is empty.',409,'empty_result_set');
    if($actionId==='bank.transactions.post'){
        $identity=tegh_fresh_bank_identity_rows($company,$targets);$by=[];foreach($identity as $row)$by[(string)$row['id']]=$row;$snapshot=(array)($result['statusSnapshot']??[]);$providedAccount=trim((string)($payload['accountId']??''));$taxExplicit=(bool)($payload['taxExplicit']??false);$pending=[];$recovered=[];
        foreach($targets as $id){$row=$by[$id]??null;if(!$row)fail('A selected transaction is no longer available.',409,'result_set_changed');$prior=is_array($snapshot[$id]??null)?$snapshot[$id]:[];$accountId=$providedAccount!==''?$providedAccount:trim((string)($prior['accountId']??$row['decided_account_id']??''));if($accountId==='')fail('A selected transaction no longer has an approved bookkeeping category.',409,'posting_category_required');$stored=(string)($prior['taxCode']??$row['tax_code']??'NO_TAX');$applyGst=$taxExplicit?(bool)($payload['applyGstHst']??false):in_array($stored,['GST_HST','HST13','GST_HST_PST'],true);$applyPst=$taxExplicit?(bool)($payload['applyPst']??false):in_array($stored,['PST','GST_HST_PST'],true);$taxCode=$applyGst&&$applyPst?'GST_HST_PST':($applyGst?'GST_HST':($applyPst?'PST':'NO_TAX'));$decision=['id'=>$id,'accountId'=>$accountId,'applyGstHst'=>$applyGst,'applyPst'=>$applyPst,'taxCode'=>$taxCode];if($resuming&&(string)$row['status']==='posted'){$existing=bank_transaction_existing_post_result($company,$decision);if($existing===null)fail('The prior posting attempt could not be verified.',409,'authorization_recovery_failed');$recovered[]=$existing;}else{$pending[]=$decision;}}
        if($pending){$pendingIds=array_column($pending,'id');tegh_agent_result_assert_unchanged($result,$identity,$pendingIds);$fresh=tegh_fresh_bank_targets($company,$pendingIds);if(count($fresh['eligible'])!==count($pendingIds))fail('A transaction is no longer eligible to post. Refresh and review the result set again.',409,'result_set_changed');$posted=bank_transaction_post_service($user,$company,$pending,'ask_tegh');}else$posted=0;
        $q=db()->prepare('SELECT id,journal_entry_id,decided_account_id,tax_code FROM bank_transactions WHERE company_id=? AND id IN ('.implode(',',array_fill(0,count($targets),'?')).') ORDER BY id');$q->execute(array_merge([(string)$company['id']],$targets));
        return ['posted'=>$posted,'recovered'=>count($recovered),'transactionCount'=>count($targets),'transactions'=>$q->fetchAll(),'followUp'=>$payload['followUp']??null];
    }
    $kind=$actionId==='bank.transactions.delete'?'delete':'exclude';$identity=tegh_fresh_bank_identity_rows($company,$targets);$by=[];foreach($identity as $row)$by[(string)$row['id']]=$row;$remaining=[];$recovered=0;
    foreach($targets as $id){$row=$by[$id]??null;if($resuming&&$kind==='delete'&&$row===null){$recovered++;continue;}if($resuming&&$kind==='exclude'&&is_array($row)&&(string)$row['status']==='excluded'){$recovered++;continue;}if(!$row)fail('A transaction in the approved scope is no longer available.',409,'result_set_changed');$remaining[]=$id;}
    if($remaining){tegh_agent_result_assert_unchanged($result,$identity,$remaining);$fresh=tegh_fresh_bank_destructive_targets($company,$remaining,$kind);if(count($fresh['eligible'])!==count($remaining))fail('A transaction is no longer eligible for the approved action. Refresh and review the result set again.',409,'result_set_changed');$changed=$kind==='delete'?bank_transaction_delete_service($user,$company,$remaining,'ask_tegh'):bank_transaction_review_state_service($user,$company,$remaining,'exclude','ask_tegh');}else$changed=$kind==='delete'?['deleted'=>0,'postedEntriesDeleted'=>0]:['updated'=>0,'status'=>'excluded'];
    $changed['recovered']=$recovered;$changed['approvedCount']=count($targets);return $changed;
}

function tegh_execute_journal_authorization(array $user,array $company,array $payload,string $confirmationId,bool $resuming=false): array
{
    // If a request reached the posting service before the response was lost,
    // recover the existing confirmation-derived journal before revalidating a
    // now-irrelevant preview. This is the idempotent retry path, not a new post.
    if($resuming){$sourceId='ask_'.substr(hash('sha256',$confirmationId),0,48);$prior=db()->prepare("SELECT id FROM journal_entries WHERE company_id=? AND source_type='manual_journal' AND source_id=? AND status='posted' LIMIT 1");$prior->execute([(string)$company['id'],$sourceId]);$existing=$prior->fetchColumn();if($existing!==false)return ['journalEntry'=>['id'=>(string)$existing],'idempotent'=>true];}
    $journal=is_array($payload['journal']??null)?$payload['journal']:[];$resolved=agent_resolve_posting_payload($company,$journal);
    $guard=is_array($payload['_teghResultGuard']??null)?$payload['_teghResultGuard']:[];$targetIds=array_values(array_unique(array_map('strval',(array)($guard['targetIds']??[]))));
    if(!$targetIds||!is_array($guard['statusSnapshot']??null))fail('The journal approval has no complete preview snapshot. Prepare and review it again.',409,'authorization_snapshot_incomplete');
    $rows=tegh_journal_authorization_identity_rows($company,$resolved);$currentIds=array_map(static fn(array $row):string=>(string)$row['id'],$rows);sort($targetIds,SORT_STRING);sort($currentIds,SORT_STRING);
    if($targetIds!==$currentIds)fail('The journal account scope changed after preview. Prepare and review it again.',409,'result_set_changed');
    tegh_agent_result_assert_unchanged($guard,$rows,$targetIds);
    return manual_journal_post_service($user,$company,['date'=>$resolved['date'],'memo'=>$resolved['memo'],'lines'=>$resolved['lines']],'ask_tegh',$confirmationId);
}

function tegh_execute_registered_authorized_action(array $user,array $company,string $actionId,array $payload,string $confirmationId,bool $resuming=false): array
{
    return match($actionId){
        'bank.transactions.post','bank.transactions.exclude','bank.transactions.delete'=>tegh_execute_bank_authorization($user,$company,$actionId,$payload,$resuming),
        'bank.transactions.match_post'=>tegh_execute_authorized_reconciliation($user,$company,$payload,$resuming),
        'journal.post'=>tegh_execute_journal_authorization($user,$company,$payload,$confirmationId,$resuming),
        default=>fail('That protected action must be completed in its existing Tegh workflow because no verified Ask Tegh commit adapter is registered.',409,'authorization_adapter_unavailable'),
    };
}

function tegh_execute_authorization(array $user,array $company,string $confirmationId): array
{
    tegh_agent_schema_ready();
    $confirmationId=clean_text($confirmationId,'Approval',64);
    $companyId=(string)$company['id'];$userId=(string)$user['id'];
    $lockName='tegh_ai_'.substr(hash('sha256',$companyId.'|'.$confirmationId),0,48);
    $lock=db()->prepare('SELECT GET_LOCK(?,5)');$lock->execute([$lockName]);
    if((int)$lock->fetchColumn()!==1)fail('That approval is already being processed. Check its status before trying again.',409,'authorization_in_progress');

    // fail() deliberately emits the public JSON response and exits. PHP exit is
    // not a Throwable, so a normal catch block cannot settle an authorization or
    // roll back a transaction after commit-time validation rejects the request.
    // This shutdown guard closes that boundary for every exit/fatal path while
    // the company + confirmation lock still serializes exactly-once execution.
    $authorizationSettled=false;
    register_shutdown_function(static function()use(&$authorizationSettled,$confirmationId,$companyId,$userId,$lockName):void{
        if($authorizationSettled)return;
        try{
            if(db()->inTransaction())db()->rollBack();
            $settle=db()->prepare("UPDATE ai_agent_action_authorizations SET status='cancelled',result_status='needs_review',result_json=? WHERE id=? AND company_id=? AND user_id=? AND status IN ('pending','authorized')");
            $settle->execute([tegh_json(['errorCode'=>'commit_revalidation_failed','message'=>'The approved action did not complete. Refresh current records and review it again.']),$confirmationId,$companyId,$userId]);
            if($settle->rowCount()>0)db()->prepare("UPDATE ai_agent_tasks SET status='active',workflow_state='commit_revalidation_failed',pending_confirmation_id=NULL WHERE company_id=? AND user_id=? AND pending_confirmation_id=?")->execute([$companyId,$userId,$confirmationId]);
        }catch(Throwable $shutdownError){error_log('Tegh authorization fail-closed settlement failed confirmation='.hash('sha256',$confirmationId).' '.$shutdownError::class);}
        try{$release=db()->prepare('SELECT RELEASE_LOCK(?)');$release->execute([$lockName]);}catch(Throwable){}
    });

    try{
        $stmt=db()->prepare("SELECT * FROM ai_agent_action_authorizations WHERE id=? AND company_id=? AND user_id=? AND action_type LIKE 'app:%' LIMIT 1");
        $stmt->execute([$confirmationId,$companyId,$userId]);$row=$stmt->fetch();
        if(!$row)fail('The Ask Tegh approval is no longer available.',409,'authorization_not_found');
        $status=(string)$row['status'];$prior=json_decode((string)($row['result_json']??''),true);
        if($status==='completed'){
            $authorizationSettled=true;
            if(!is_array($prior))fail('The prior Ask Tegh result could not be verified. Review the accounting record before trying anything else.',409,'authorization_recovery_failed');
            return ['recognized'=>true,'kind'=>'success','idempotent'=>true,'confirmationId'=>$confirmationId,'actionId'=>str_starts_with((string)$row['action_type'],'app:')?substr((string)$row['action_type'],4):(string)$row['action_type'],'result'=>$prior];
        }
        if(in_array($status,['cancelled','expired'],true)){$authorizationSettled=true;fail('That Ask Tegh approval is no longer active. Prepare and review the action again.',409,'authorization_stale');}
        if($status==='pending'&&strtotime((string)$row['expires_at'])<time()){
            db()->prepare("UPDATE ai_agent_action_authorizations SET status='expired',result_status='failed' WHERE id=? AND status='pending'")->execute([$confirmationId]);
            $authorizationSettled=true;fail('That Ask Tegh approval expired. Prepare and review the action again.',409,'authorization_expired');
        }
        $canonical=(string)$row['payload_json'];
        if(!hash_equals((string)$row['payload_hash'],hash('sha256',$canonical)))fail('The approved payload failed its integrity check.',409,'authorization_integrity_failed');
        $payload=json_decode($canonical,true,128,JSON_THROW_ON_ERROR);if(!is_array($payload))fail('The approved payload is invalid.',409,'authorization_integrity_failed');
        $actionId=str_starts_with((string)$row['action_type'],'app:')?substr((string)$row['action_type'],4):(string)$row['action_type'];
        $action=tegh_action_get($actionId);$meta=is_array($payload['_teghAi']??null)?$payload['_teghAi']:[];
        $approvedMode=in_array((string)($meta['mode']??''),['guided','full'],true)?(string)$meta['mode']:null;
        tegh_action_assert_permission($company,$action,$user,$approvedMode);
        if(tegh_action_execution_class($action)!=='authorized')fail('That action is not an authorized commit class.',409,'authorization_class_invalid');
        if(empty($action['supports_ai_execution']))fail('That protected action must be completed in its existing Tegh workflow.',409,'authorization_adapter_unavailable');
        $resuming=$status==='authorized';
        if($status==='pending')db()->prepare("UPDATE ai_agent_action_authorizations SET status='authorized',authorized_at=UTC_TIMESTAMP() WHERE id=? AND company_id=? AND user_id=? AND status='pending'")->execute([$confirmationId,$companyId,$userId]);
        try{
            $result=tegh_execute_registered_authorized_action($user,$company,$actionId,$payload,$confirmationId,$resuming);
        }catch(Throwable $error){
            if(db()->inTransaction())db()->rollBack();
            db()->prepare("UPDATE ai_agent_action_authorizations SET status='cancelled',result_status='needs_review',result_json=? WHERE id=? AND company_id=? AND user_id=? AND status='authorized'")->execute([tegh_json(['errorCode'=>'commit_revalidation_failed','message'=>'The approved action must be reviewed again because current records or controls no longer match its preview.']),$confirmationId,$companyId,$userId]);
            db()->prepare("UPDATE ai_agent_tasks SET status='active',workflow_state='commit_revalidation_failed',pending_confirmation_id=NULL WHERE company_id=? AND user_id=? AND pending_confirmation_id=?")->execute([$companyId,$userId,$confirmationId]);
            $authorizationSettled=true;throw $error;
        }
        $complete=db()->prepare("UPDATE ai_agent_action_authorizations SET status='completed',completed_at=UTC_TIMESTAMP(),result_status='completed',result_json=? WHERE id=? AND company_id=? AND user_id=? AND status='authorized'");
        $complete->execute([tegh_json($result),$confirmationId,$companyId,$userId]);
        if($complete->rowCount()!==1)fail('The approval state changed before completion could be recorded. Review the accounting record before retrying.',409,'authorization_recovery_failed');
        db()->prepare("UPDATE ai_agent_tasks SET status='completed',workflow_state='completed',pending_confirmation_id=NULL,collected_json=? WHERE company_id=? AND user_id=? AND pending_confirmation_id=?")->execute([tegh_json(['result'=>$result]),$companyId,$userId,$confirmationId]);
        $authorizationSettled=true;
        audit_event($user,$companyId,'ai_agent.action_completed','ai_agent_action',$confirmationId,['actionId'=>$actionId,'model'=>(string)($meta['model']??'none'),'confidence'=>(float)($meta['confidence']??1),'interpretationPath'=>(string)($meta['path']??'deterministic_command'),'confirmationId'=>$confirmationId,'userId'=>$userId,'companyId'=>$companyId,'registryVersion'=>(string)($meta['registryVersion']??'registry'),'idempotencyKey'=>hash('sha256',$confirmationId)]);
        return ['recognized'=>true,'kind'=>'success','idempotent'=>false,'confirmationId'=>$confirmationId,'actionId'=>$actionId,'result'=>$result,'message'=>'The approved Tegh action completed successfully.'];
    }finally{
        try{$release=db()->prepare('SELECT RELEASE_LOCK(?)');$release->execute([$lockName]);}catch(Throwable){}
    }
}
