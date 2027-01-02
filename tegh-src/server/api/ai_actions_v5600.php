<?php
declare(strict_types=1);
require_once __DIR__ . '/ai_actions_tasks_v5600.php'; // Stage B split
require_once __DIR__ . '/ai_actions_authorization_v5600.php'; // Stage B split
require_once __DIR__ . '/ai_actions_registry_v5600.php'; // Stage B split

/**
 * Tegh 5.6.0 canonical application-agent and Quick Action layer.
 *
 * The language model is never allowed to invent endpoints. Natural language is
 * resolved to this registry, then the same application services used by the
 * manual UI perform validation and execution.
 */

/**
 * Stateless procedural guidance must remain available even when the optional
 * durable Ask Tegh schema has not yet been installed. This keeps read/guide
 * capability separate from conversation/result-set storage.
 */
function tegh_agent_schema_available(): bool
{
    return schema_table_exists('ai_agent_tasks')
        && schema_table_exists('ai_agent_result_sets')
        && schema_table_exists('ai_agent_action_authorizations');
}

function tegh_agent_procedural_guidance_action(string $text): ?string
{
    $q=tegh_normalize_action_text($text);
    $procedural=(bool)preg_match('/\b(?:how (?:do|can|should|would) i|show me how to|walk me through|guide me through|steps? to|what are the steps to|what do i need to do to)\b/u',$q);
    if(!$procedural)return null;
    if(preg_match('/\b(?:vendor|supplier)\s+invoice\b|\bbill\b/u',$q) && preg_match('/\b(?:post|record|enter|create|prepare|save|issue)\b/u',$q))return 'bill.create';
    if(preg_match('/\b(?:customer|sales)?\s*invoice\b/u',$q) && preg_match('/\b(?:post|record|create|prepare|save|issue)\b/u',$q))return 'invoice.create';
    if(preg_match('/\bcustomer\s+(?:payment|receipt)\b/u',$q))return 'payment.customer';
    if(preg_match('/\b(?:vendor|supplier)\s+payment\b|\bpay\s+(?:a\s+)?(?:vendor|supplier|bill)\b/u',$q))return 'payment.vendor';
    if(preg_match('/\breconcil/u',$q) && preg_match('/\bbank/u',$q))return 'bank.reconcile';
    if(preg_match('/\bfinali[sz]e\s+payroll\b/u',$q))return 'payroll.finalize';
    if(preg_match('/\b(?:post|record)\b.*\b(?:journal|general ledger|\bgl\b)\b/u',$q))return 'journal.post';
    if(preg_match('/\b(?:create|add)\s+(?:a\s+)?customer\b/u',$q))return 'customer.create';
    if(preg_match('/\b(?:create|add)\s+(?:a\s+)?(?:vendor|supplier)\b/u',$q))return 'vendor.create';
    if(preg_match('/\bpost\b.*\bbank\s+transactions?\b|\bpost\s+(?:selected|these|those)\s+transactions?\b/u',$q))return 'bank.transactions.post';
    return null;
}



/**
 * Deterministic command normalization is intentionally conservative. It fixes
 * common application-word typos, but never uses fuzzy matching to authorize a
 * financial commit or destructive operation.
 */
function tegh_normalize_action_text(string $text): string
{
    if(function_exists('tegh_morphology_normalize_action_text'))return tegh_morphology_normalize_action_text($text);
    $normalized=mb_strtolower(trim($text));
    $normalized=(string)preg_replace('/[^\pL\pN&+.$%\-\s]/u',' ',$normalized);
    return trim((string)preg_replace('/\s+/u',' ',$normalized));
}

function tegh_reserved_entity_candidate(string $name): bool
{
    $candidate=trim(tegh_normalize_action_text($name)," \t\n\r\0\x0B\"“”'.,!?");
    if($candidate==='')return true;
    $reserved=[
        'invoice','customer invoice','vendor invoice','supplier invoice','bill','payment','customer payment','vendor payment',
        'customer','vendor','supplier','journal','journal entry','entry','gl','general ledger','bank','banking','payroll',
        'report','p&l','profit and loss','profit & loss','balance sheet','cash flow','transaction','transactions',
        'reconciliation','account','ledger','register','tax','settings','receivables','payables',
    ];
    return in_array($candidate,$reserved,true);
}

/**
 * Resolve explicit application intents from most-specific to least-specific.
 * This is the central precedence table used before entity-name extraction.
 */
function tegh_resolve_explicit_action(string $text): ?array
{
    $q=tegh_normalize_action_text($text);
    $patterns=[
        'bill.create'=>[
            '/\b(?:create|prepare|enter|record|make)\s+(?:a\s+)?(?:vendor|supplier)\s+invoice\b/u',
            '/\b(?:create|prepare|enter|record)\s+(?:a\s+)?bill\b/u',
        ],
        'invoice.create'=>[
            '/\b(?:create|prepare|make|new)\s+(?:a|an)?\s*(?:customer|sales)?\s*invoice\b/u',
            '/\binvoice\s+(?:for|to)\b/u',
        ],
        'payment.customer'=>['/\b(?:record|enter|apply)\s+(?:a\s+)?customer\s+payment\b/u'],
        'payment.vendor'=>['/\b(?:record|enter|make)\s+(?:a\s+)?(?:vendor|supplier)\s+payment\b/u'],
        'customer.create'=>['/\b(?:create|add|new)\s+(?:a\s+)?customer\b/u'],
        'vendor.create'=>['/\b(?:create|add|new)\s+(?:a\s+)?(?:vendor|supplier)\b/u'],
        'journal.prepare'=>['/\b(?:post|prepare|make|create)\b.*\b(?:gl|general ledger|journal)\b/u','/\bjournal entr/u'],
        'nav.bank_import'=>['/\bimport\b.*\b(?:bank )?statement\b/u'],
        'nav.import_customer_invoices'=>['/\bimport\s+(?:customer|sales)\s+invoices?\b/u'],
        'nav.import_vendor_invoices'=>['/\bimport\s+(?:vendor|supplier|purchase)\s+(?:invoices?|bills?)\b/u'],
        'nav.import_products'=>['/\bimport\s+(?:products?(?:\s*(?:and|&)\s*services?)?|services?)\b/u'],
        'nav.import_customers'=>['/\bimport\s+customers?\b/u'],
        'nav.import_coa_opening_balances'=>['/\bimport\s+(?:chart\s+of\s+accounts|coa)\s+(?:and|&)\s+opening\s+balances?\b/u'],
        'nav.import_opening_balances'=>['/\bimport\s+opening\s+balances?\b/u'],
        'nav.import_chart_of_accounts'=>['/\bimport\s+(?:chart\s+of\s+accounts|coa)\b/u'],
        'nav.import_vendors'=>['/\bimport\s+(?:vendors?|suppliers?)\b/u'],
        'nav.data_import'=>['/\b(?:data\s+import|import\s+centre|import\s+center)\b/u'],
        'payroll.calculate'=>['/\b(?:run|calculate|prepare)\s+payroll(?:\s+calculation)?\b/u'],
    ];
    foreach($patterns as $actionId=>$regexes)foreach($regexes as $regex)if(preg_match($regex,$q))return ['actionId'=>$actionId,'normalized'=>$q];
    return null;
}

function tegh_parse_create_chain(string $text): ?array
{
    $q=trim($text);
    if(preg_match('/\bcreate\s+(?:a\s+)?customer(?:\s+(?:named|called))?\s+(.+?)\s+(?:and\s+then|then|and)\s+(?:create|prepare|make)\s+(?:a|an)?\s*(?:customer\s+)?invoice(?:\s+for\s+(?:them|that customer))?\b/iu',$q,$m)){
        $name=trim($m[1]," \t\n\r\0\x0B\"“”'.,!?");
        if($name!==''&&!tegh_reserved_entity_candidate($name))return ['firstAction'=>'customer.create','name'=>$name,'followUpAction'=>'invoice.create'];
    }
    if(preg_match('/\bcreate\s+(?:a\s+)?(?:vendor|supplier)(?:\s+(?:named|called))?\s+(.+?)\s+(?:and\s+then|then|and)\s+(?:enter|create|prepare|record)\s+(?:a\s+)?(?:\$?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*)?(?:vendor\s+invoice|bill)\b/iu',$q,$m)){
        $name=trim($m[1]," \t\n\r\0\x0B\"“”'.,!?");$amount=isset($m[2])&&$m[2]!==''?(int)round((float)str_replace(',','',$m[2])*100):null;
        if($name!==''&&!tegh_reserved_entity_candidate($name))return ['firstAction'=>'vendor.create','name'=>$name,'followUpAction'=>'bill.create','amountCents'=>$amount];
    }
    return null;
}

function tegh_task_payload(array $task,string $key): array
{
    $value=json_decode((string)($task[$key]??''),true);return is_array($value)?$value:[];
}

function tegh_recent_created_party(array $user,array $company,string $kind): ?array
{
    $actionId=$kind==='vendor'?'vendor.create':'customer.create';
    $stmt=db()->prepare("SELECT collected_json FROM ai_agent_tasks WHERE company_id=? AND user_id=? AND action_id=? AND status='completed' AND updated_at>=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 60 MINUTE) ORDER BY updated_at DESC LIMIT 1");
    $stmt->execute([(string)$company['id'],(string)$user['id'],$actionId]);$row=$stmt->fetch();if(!$row)return null;
    $collected=json_decode((string)$row['collected_json'],true);if(!is_array($collected))return null;
    $result=$collected['result'][$kind]??null;
    if(is_array($result)&&!empty($result['id'])&&!empty($result['name']))return ['id'=>(string)$result['id'],'name'=>(string)$result['name']];
    $request=$collected['request'][$kind]??null;
    if(is_array($request)&&!empty($request['name'])){
        $matches=tegh_party_lookup($company,$kind,(string)$request['name'],false);
        if(count($matches)===1)return ['id'=>(string)$matches[0]['id'],'name'=>(string)$matches[0]['name']];
    }
    return null;
}

function tegh_extract_invoice_party_query(string $text,string $kind): ?string
{
    $q=tegh_normalize_action_text($text);
    if($kind==='customer'){
        if(preg_match('/\binvoice\s+(?:for|to)\s+(.+?)(?:[.!?]|$)/u',$q,$m)){
            $candidate=trim($m[1]," \t\n\r\0\x0B\"“”'.,!?");
            if(!in_array($candidate,['them','him','her','that customer','the customer'],true)&&!tegh_reserved_entity_candidate($candidate))return $candidate;
        }
    }else{
        if(preg_match('/\b(?:vendor invoice|bill)\s+(?:for|from)\s+(.+?)(?:[.!?]|$)/u',$q,$m)){
            $candidate=trim($m[1]," \t\n\r\0\x0B\"“”'.,!?");
            if(!in_array($candidate,['them','that vendor','the vendor','that supplier','the supplier'],true)&&!tegh_reserved_entity_candidate($candidate))return $candidate;
        }
    }
    return null;
}

function tegh_invoice_detail_from_text(string $text): array
{
    $raw=trim($text);$amountCents=null;
    if(preg_match('/\$?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/',$raw,$m))$amountCents=(int)round((float)str_replace(',','',$m[1])*100);
    $description=trim(preg_replace('/\s*(?:for|at|amount(?:ing)? to)?\s*\$?\s*[0-9][0-9,]*(?:\.[0-9]{1,2})?\s*/i',' ',$raw,1)??$raw," \t\n\r\0\x0B.,!?");
    if(tegh_reserved_entity_candidate($description))$description='';
    return ['description'=>$description,'amountCents'=>$amountCents];
}

function tegh_needs_input_response(array $task,string $actionId,string $message,?string $navigation=null,array $workflowContext=[]): array
{
    $out=['recognized'=>true,'kind'=>'needs_input','actionId'=>$actionId,'task'=>$task,'message'=>$message];
    if($navigation!==null)$out['navigation']=$navigation;if($workflowContext)$out['workflowContext']=$workflowContext;return $out;
}

function tegh_action_get(string $actionId): array
{
    $registry=tegh_action_registry();
    if(!isset($registry[$actionId])) fail('That Ask Tegh action is not registered.',400,'unknown_action_id');
    return $registry[$actionId];
}

function tegh_action_assert_permission(array $company,array $action,?array $user=null,?string $mode=null): void
{
    $permission=(string)($action['required_permission']??'');
    if($permission!=='') require_company_permission($company,$permission);
    if(!empty($action['owner_only'])){
        $effectiveUser=$user??require_user();
        if(platform_role_for_user((string)$effectiveUser['id'])!=='platform_owner')fail('That Ask Tegh action is restricted to the platform owner.',403,'permission_forbidden');
    }
    $feature=(string)($action['required_feature_key']??'');if($feature!==''&&function_exists('tegh_require_feature'))tegh_require_feature($user??require_user(),$company,$feature);
    if($mode!==null&&!in_array($mode,(array)($action['supported_modes']??['guided','full']),true))fail('That Ask Tegh action is not available in the current bookkeeping mode.',409,'action_mode_unavailable');
}

function tegh_agent_schema_ready(): void
{
    if(!tegh_agent_schema_available()) {
        fail('Advanced Ask Tegh memory is not ready yet. Basic guidance remains available while the AI storage upgrade is pending.',503,'schema_upgrade_required');
    }
}

function tegh_json(mixed $value): string
{
    return json_encode($value,JSON_UNESCAPED_SLASHES|JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
}

function tegh_agent_active_task(array $user,array $company): ?array
{
    tegh_agent_schema_ready();
    $stmt=db()->prepare("SELECT * FROM ai_agent_tasks WHERE company_id=? AND user_id=? AND status IN ('active','waiting_input','waiting_confirmation') ORDER BY updated_at DESC LIMIT 1");
    $stmt->execute([(string)$company['id'],(string)$user['id']]);$row=$stmt->fetch();return $row?:null;
}

function tegh_agent_cancel_active(array $user,array $company,string $reason='superseded'): void
{
    tegh_agent_schema_ready();$companyId=(string)$company['id'];$userId=(string)$user['id'];
    $rows=db()->prepare("SELECT id,pending_confirmation_id,conversation_id,plan_id FROM ai_agent_tasks WHERE company_id=? AND user_id=? AND status IN ('active','waiting_input','waiting_confirmation')");
    $rows->execute([$companyId,$userId]);$tasks=$rows->fetchAll();
    db()->prepare("UPDATE ai_agent_tasks SET status='cancelled',workflow_state=? WHERE company_id=? AND user_id=? AND status IN ('active','waiting_input','waiting_confirmation')")
        ->execute([mb_substr($reason,0,60),$companyId,$userId]);
    foreach($tasks as $task){
        $cid=trim((string)($task['pending_confirmation_id']??''));
        if($cid!=='')db()->prepare("UPDATE ai_agent_action_authorizations SET status='cancelled',result_status=IF(result_status='none','failed',result_status) WHERE id=? AND company_id=? AND user_id=? AND status='pending'")->execute([$cid,$companyId,$userId]);
        $planId=trim((string)($task['plan_id']??''));if($planId!==''&&schema_table_exists('ai_agent_plans'))db()->prepare("UPDATE ai_agent_plans SET status='cancelled' WHERE id=? AND company_id=? AND user_id=? AND status IN ('proposed','waiting_input','waiting_confirmation')")->execute([$planId,$companyId,$userId]);
    }
}

function tegh_agent_invalidate_other_companies(array $user,array $company): void
{
    // Company switch is a hard context and confirmation boundary.
    tegh_agent_schema_ready();$userId=(string)$user['id'];$companyId=(string)$company['id'];
    db()->prepare("UPDATE ai_agent_tasks SET status='cancelled',workflow_state='company_changed' WHERE user_id=? AND company_id<>? AND status IN ('active','waiting_input','waiting_confirmation')")->execute([$userId,$companyId]);
    db()->prepare("UPDATE ai_agent_action_authorizations SET status='cancelled',result_status=IF(result_status='none','failed',result_status) WHERE user_id=? AND company_id<>? AND status='pending' AND action_type LIKE 'app:%'")->execute([$userId,$companyId]);
    db()->prepare("UPDATE ai_agent_result_sets SET expires_at=UTC_TIMESTAMP() WHERE user_id=? AND company_id<>? AND expires_at>UTC_TIMESTAMP()")->execute([$userId,$companyId]);
    if(schema_table_exists('ai_agent_conversations'))db()->prepare("UPDATE ai_agent_conversations SET status='suspended' WHERE user_id=? AND company_id<>? AND status='active'")->execute([$userId,$companyId]);
    if(schema_table_exists('ai_agent_plans'))db()->prepare("UPDATE ai_agent_plans SET status='cancelled' WHERE user_id=? AND company_id<>? AND status IN ('proposed','waiting_input','waiting_confirmation','executing')")->execute([$userId,$companyId]);
}

function tegh_agent_task(array $user,array $company,string $actionId,string $intent,string $state='active',array $collected=[],array $missing=[],?string $resultSetId=null,?string $confirmationId=null,bool $replaceActive=true): array
{
    tegh_agent_schema_ready();$companyId=(string)$company['id'];$userId=(string)$user['id'];$action=tegh_action_get($actionId);tegh_action_assert_permission($company,$action);
    if($replaceActive)tegh_agent_cancel_active($user,$company,'superseded');
    $conversationId=null;$planId=null;
    if(function_exists('tegh_human_conversation')&&schema_table_exists('ai_agent_conversations')){
        $conv=tegh_human_conversation($user,$company,'','guided');$conversationId=(string)$conv['id'];
        if(schema_table_exists('ai_agent_plans')){$ps=db()->prepare("SELECT id FROM ai_agent_plans WHERE company_id=? AND user_id=? AND conversation_id=? AND status IN ('proposed','waiting_input','waiting_confirmation') ORDER BY updated_at DESC LIMIT 1");$ps->execute([(string)$company['id'],(string)$user['id'],$conversationId]);$v=$ps->fetchColumn();if($v!==false)$planId=(string)$v;}
    }
    $id=new_id('aitask');$status=$confirmationId?'waiting_confirmation':($missing?'waiting_input':'active');
    if(schema_column_exists('ai_agent_tasks','conversation_id')){
        db()->prepare('INSERT INTO ai_agent_tasks (id,company_id,user_id,action_id,intent,module,workflow_state,collected_json,missing_json,result_set_id,pending_confirmation_id,conversation_id,plan_id,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
            ->execute([$id,(string)$company['id'],(string)$user['id'],$actionId,mb_substr($intent,0,500),(string)$action['module'],$state,tegh_json($collected),tegh_json($missing),$resultSetId,$confirmationId,$conversationId,$planId,$status]);
        if($conversationId!==null)db()->prepare('UPDATE ai_agent_conversations SET active_task_id=?,last_intent=?,revision=revision+1 WHERE id=? AND company_id=? AND user_id=?')->execute([$id,mb_substr($intent,0,500),$conversationId,(string)$company['id'],(string)$user['id']]);
        if($planId!==null)db()->prepare("UPDATE ai_agent_plans SET task_id=?,status=? WHERE id=? AND company_id=? AND user_id=?")->execute([$id,$missing?'waiting_input':($confirmationId?'waiting_confirmation':'proposed'),$planId,(string)$company['id'],(string)$user['id']]);
    } else {
        db()->prepare('INSERT INTO ai_agent_tasks (id,company_id,user_id,action_id,intent,module,workflow_state,collected_json,missing_json,result_set_id,pending_confirmation_id,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
            ->execute([$id,(string)$company['id'],(string)$user['id'],$actionId,mb_substr($intent,0,500),(string)$action['module'],$state,tegh_json($collected),tegh_json($missing),$resultSetId,$confirmationId,$status]);
    }
    try{audit_event($user,$companyId,'ai_agent.task_created','ai_agent_task',$id,['actionId'=>$actionId,'model'=>'none','confidence'=>0,'interpretationPath'=>'task_state','confirmationId'=>$confirmationId,'userId'=>$userId,'companyId'=>$companyId,'registryVersion'=>defined('TEGH_ROUTER_VERSION')?TEGH_ROUTER_VERSION:'registry','executionClass'=>function_exists('tegh_action_execution_class')?tegh_action_execution_class($action):'unknown']);}catch(Throwable $error){error_log('Tegh AI task audit skipped '.$error::class);}
    return ['id'=>$id,'actionId'=>$actionId,'status'=>$status,'workflowState'=>$state,'resultSetId'=>$resultSetId,'confirmationId'=>$confirmationId,'conversationId'=>$conversationId,'planId'=>$planId];
}

function tegh_agent_task_update(string $taskId,array $user,array $company,array $fields): void
{
    $allowed=['workflow_state','collected_json','missing_json','result_set_id','pending_confirmation_id','conversation_id','plan_id','status'];$sets=[];$params=[];
    foreach($fields as $k=>$v){if(!in_array($k,$allowed,true))continue;$sets[]="$k=?";$params[]=$v;}
    if(!$sets)return;$params[]=$taskId;$params[]=(string)$company['id'];$params[]=(string)$user['id'];
    db()->prepare('UPDATE ai_agent_tasks SET '.implode(',',$sets).' WHERE id=? AND company_id=? AND user_id=?')->execute($params);
}


function tegh_agent_registry_endpoint(array $user,array $company): never
{
    require_method('GET');
    $out=[];$usage=function_exists('tegh_ai_action_usage_counts')?tegh_ai_action_usage_counts($user,$company):[];
    $isPlatformOwner=platform_role_for_user((string)$user['id'])==='platform_owner';
    $featureDecisions=[]; // One actor/company and one read-only registry response.
    foreach(tegh_action_registry() as $a){
        if(!company_role_can((string)$company['role'],(string)$a['required_permission']))continue;
        if(!empty($a['owner_only'])&&!$isPlatformOwner)continue;
        $feature=(string)($a['required_feature_key']??'');
        if($feature!==''&&function_exists('tegh_resolve_feature')){
            if(!array_key_exists($feature,$featureDecisions))$featureDecisions[$feature]=(bool)tegh_resolve_feature($user,$company,$feature)['allowed'];
            if(!$featureDecisions[$feature])continue;
        }
        $a['learned_usage_count']=(int)($usage[(string)$a['action_id']]??0);$out[]=$a;
    }
    $ids=array_map(static fn(array $action):string=>(string)$action['action_id'],$out);sort($ids,SORT_STRING);
    // Registry needs the revision, not a second resolution of the entire feature
    // catalogue and access-request history. Read the same three subject revisions.
    $revision=0;
    if(function_exists('tegh_entitlement_subject_existing'))foreach([
        tegh_entitlement_subject_existing('account',(string)$user['id'],null,null),
        tegh_entitlement_subject_existing('company',null,(string)$company['id'],null),
        tegh_entitlement_subject_existing('company_user',null,(string)$company['id'],(string)$user['id']),
    ] as $subject)if($subject)$revision=max($revision,tegh_entitlement_current_revision((string)$subject['id']));
    json_response(['version'=>SR_ACCOUNTAX_VERSION,'build'=>SR_ACCOUNTAX_BUILD,'schema'=>SR_ACCOUNTAX_SCHEMA_VERSION,'count'=>count($out),'classHash'=>hash('sha256',implode("\n",$ids)),'entitlementRevision'=>$revision,'actions'=>$out]);
}

function tegh_agent_result_endpoint(array $user,array $company): never
{
    require_method('POST');require_csrf();require_company_permission($company,'banking.view');$input=request_json();$id=clean_text($input['resultSetId']??'','Result set',64);$current=tegh_agent_result_get($id,$user,$company);
    $query=is_array($input['query']??null)?(!empty($input['replaceQuery'])?$input['query']:array_merge($current['query']??[],$input['query'])):($current['query']??[]);
    if(isset($input['command']) && trim((string)$input['command'])!=='')$query=tegh_parse_bank_filters((string)$input['command'],$query);
    $rows=tegh_bank_query_rows($company,$query);$selected=is_array($input['selectedIds']??null)?array_map('strval',$input['selectedIds']):($current['selectedIds']??[]);
    if(isset($input['selectionMode'])){
        $mode=(string)$input['selectionMode'];$ids=array_map(static fn(array $r):string=>(string)$r['id'],$rows);
        if($mode==='all')$selected=$ids;elseif($mode==='none')$selected=[];elseif($mode==='debits')$selected=array_map(static fn(array $r):string=>(string)$r['id'],array_values(array_filter($rows,static fn(array $r):bool=>(int)$r['amount_cents']<0)));
    }
    $saved=tegh_agent_result_save($user,$company,$query,$rows,$id,$selected);json_response(['resultSet'=>$saved,'rows'=>$rows,'summary'=>array_merge(tegh_bank_summary($rows),['selectionCount'=>count($saved['selectedIds'])])]);
}

function tegh_agent_command(array $user,array $company): never
{
    require_method('POST');require_csrf();$t0=microtime(true);$input=request_json();$q=trim((string)($input['question']??''));if($q==='')fail('Enter a request for Ask Tegh.');$l=tegh_normalize_action_text($q);$resultSetId=trim((string)($input['resultSetId']??''));
    $clientContext=is_array($input['context']??null)?(array)$input['context']:[];$nativeIntent=is_array($input['nativeIntent']??null)?(array)$input['nativeIntent']:null;

    // Human-control guidance is deliberately stateless. A user asking HOW to
    // post/create/reconcile/finalize must receive steps even when the optional
    // durable Ask Tegh tables are still pending on an upgraded installation.
    $guideActionId=tegh_agent_procedural_guidance_action($q);
    if($guideActionId!==null){
        $guideAction=tegh_action_get($guideActionId);tegh_action_assert_permission($company,$guideAction);
        $out=tegh_ai_human_commit_guidance($guideAction,['guidanceOnly'=>true,'advancedAgentStorageReady'=>tegh_agent_schema_available()]);
        $out['message']='Here are the steps. This explanation changes nothing. A later supported action request must still pass its preview and one explicit confirmation; other protected actions open their existing Tegh workflow.';
        $out['performance']=['totalMs'=>(int)round((microtime(true)-$t0)*1000)];
        json_response($out);
    }

    // Live/current research is also read-only and must not depend on durable AI
    // state tables. A provider, cache or telemetry failure is recovered inside
    // the research gateway and must never become a generic Ask Tegh 500.
    if(function_exists('tegh_research_should_use')&&function_exists('tegh_research_openai')&&tegh_research_should_use($q)){
        $research=tegh_research_openai($user,$company,$q,'accounting_research',true);
        $research['recognized']=true;$research['kind']='research';
        if(trim((string)($research['message']??''))==='')$research['message']=$research['usedInternet']?'I checked current external information through Tegh’s secure read-only research gateway.':'I could not verify current external information. I did not invent a result.';
        $research['guidanceOnly']=!tegh_agent_schema_available();
        $research['advancedAgentStorageReady']=tegh_agent_schema_available();
        $research['performance']=['totalMs'=>(int)round((microtime(true)-$t0)*1000)];
        json_response($research);
    }

    // A short answer to a pending slot question belongs to that verified task
    // unless it clearly names a different action. Resolve it before the general
    // router so replies such as "Home Depot" or "$500 consulting" are not
    // misread as unrelated fresh commands.
    if(tegh_agent_schema_available()){
        try{
            $pendingBeforeRouting=tegh_agent_active_task($user,$company);
            if($pendingBeforeRouting && (string)$pendingBeforeRouting['status']==='waiting_input'){
                $explicitBeforeRouting=tegh_resolve_explicit_action($q);
                $continuedBeforeRouting=tegh_continue_waiting_task($user,$company,$pendingBeforeRouting,$q,$explicitBeforeRouting);
                if($continuedBeforeRouting!==null){$continuedBeforeRouting['performance']=['totalMs'=>(int)round((microtime(true)-$t0)*1000)];json_response($continuedBeforeRouting);}
            }
        }catch(Throwable $error){error_log('Tegh pending-task continuation recovered '.$error::class);}
    }

    // Tegh 4.7.0 universal routing owns ordinary accounting requests. Protocol
    // replies (confirm/cancel/continuations) remain bound to server-side task
    // state and are deliberately never reinterpreted as a new action.
    $universalDecision=null;$universalActionId='';
    if(function_exists('tegh_route_universal') && (!function_exists('tegh_router_protocol_phrase') || !tegh_router_protocol_phrase($q))){
        try{
            $universalDecision=tegh_route_universal($user,$company,$q,$clientContext,$nativeIntent);
            if(!empty($universalDecision['blocked']) || ($universalDecision['kind']??'')==='blocked'){
                $universalDecision['performance']=['totalMs'=>(int)round((microtime(true)-$t0)*1000)];
                json_response($universalDecision,403);
            }
            if(($universalDecision['status']??'')==='clarify'){
                $out=tegh_router_clarification_response($user,$company,$q,$universalDecision);
                $out['performance']=['totalMs'=>(int)round((microtime(true)-$t0)*1000)];
                json_response($out);
            }
            if(($universalDecision['status']??'')==='resolved'){
                $universalActionId=(string)($universalDecision['action_id']??'');
                $registry=tegh_action_registry();$resolvedAction=$registry[$universalActionId]??null;
                try{audit_event($user,(string)$company['id'],'ai_agent.request_routed','ai_agent_action',new_id('aiaction'),[
                    'actionId'=>$universalActionId,'model'=>(string)($universalDecision['model']??(str_starts_with((string)($universalDecision['path']??''),'native')?'deterministic':'none')),
                    'confidence'=>(float)($universalDecision['confidence']??0),'interpretationPath'=>(string)($universalDecision['path']??'universal'),
                    'confirmationId'=>null,'userId'=>(string)$user['id'],'companyId'=>(string)$company['id'],
                    'registryVersion'=>(string)($universalDecision['registryVersion']??TEGH_ROUTER_VERSION),'executionClass'=>$universalActionId==='explain'?'immediate':(is_array($resolvedAction)?tegh_action_execution_class($resolvedAction):'clarify'),
                ]);}catch(Throwable $error){error_log('Tegh routed-action audit skipped '.$error::class);}
                if(is_array($resolvedAction) && tegh_action_execution_class($resolvedAction)==='immediate' && !empty($universalDecision['missing_inputs'])){
                    $missing=array_values(array_map('strval',(array)$universalDecision['missing_inputs']));
                    json_response(['recognized'=>true,'kind'=>'needs_input','actionId'=>$universalActionId,'message'=>'What '.implode(' and ',$missing).' should Tegh use?','missingInputs'=>$missing,'routing'=>['path'=>$universalDecision['path']??'universal','confidence'=>(float)($universalDecision['confidence']??0),'registryVersion'=>$universalDecision['registryVersion']??TEGH_ROUTER_VERSION]]);
                }
                $out=tegh_router_immediate_response($user,$company,$q,$clientContext,$universalDecision,$resultSetId);
                if($out!==null){$out['performance']=['totalMs'=>(int)round((microtime(true)-$t0)*1000)];json_response($out);}
            }
        }catch(Throwable $error){
            // Routing is optional to availability, never to safety. Existing
            // deterministic lanes remain available if the router/cache fails.
            error_log('Tegh universal router recovered request='.(function_exists('request_id')?request_id():'unknown').' '.$error::class);
            $universalDecision=null;$universalActionId='';
        }
    }

    // Safe report reads must resolve before optional durable conversation/task
    // storage. A report request must never become a generic 500 merely because
    // advanced Ask Tegh state is temporarily unhealthy. Permission and report
    // execution still use Tegh's authoritative server-side services.
    $reportEarly=tegh_parse_report($q);
    if($reportEarly){
        $action=tegh_action_get((string)$reportEarly['actionId']);tegh_action_assert_permission($company,$action);
        $reportEarly['route']=$action['execution_service'];$reportEarly['title']=$action['name'];
        if(($reportEarly['actionId']??'')==='report.account_ledger'&&!empty($reportEarly['accountName'])){
            $resolved=tegh_resolve_account($company,(string)$reportEarly['accountName']);
            if($resolved['status']==='resolved')$reportEarly['account']=$resolved['account'];else{$reportEarly['accountCandidates']=$resolved['candidates'];$reportEarly['needsAccount']=true;}
        }
        if(tegh_agent_schema_available()){
            try{tegh_agent_cancel_active($user,$company,'report_requested');}catch(Throwable $ignored){}
            try{tegh_ai_record_event($user,$company,'report_opened',['question'=>$q,'module'=>'Reports','actionId'=>(string)$reportEarly['actionId'],'intentCategory'=>'Report','signal'=>1,'outcome'=>'completed','confidenceBps'=>10000,'source'=>'safe_report_lane','period'=>$reportEarly['period']??[]]);}catch(Throwable $ignored){}
        }
        json_response(['recognized'=>true,'kind'=>'report','report'=>$reportEarly,'safeReportLane'=>true,'advancedAgentStorageReady'=>tegh_agent_schema_available(),'performance'=>['totalMs'=>(int)round((microtime(true)-$t0)*1000)]]);
    }

    // "Process an invoice" is ambiguous in an accounting system because it can
    // mean a customer invoice (Money In) or a vendor invoice/bill (Money Out).
    // Resolve that ambiguity before optional AI task storage, and never guess a
    // financial workflow from an underspecified phrase.
    if(preg_match('/\b(?:process|handle|work on)\s+(?:an?\s+|the\s+)?invoice\b/u',$l)){
        if(preg_match('/\b(?:vendor|supplier|purchase)\b/u',$l)){
            $action=tegh_action_get('bill.create');tegh_action_assert_permission($company,$action);$out=tegh_ai_human_commit_guidance($action,['mode'=>'new']);$out['performance']=['totalMs'=>(int)round((microtime(true)-$t0)*1000)];json_response($out);
        }
        if(preg_match('/\b(?:customer|sales)\b/u',$l)){
            $action=tegh_action_get('invoice.create');tegh_action_assert_permission($company,$action);$out=tegh_ai_human_commit_guidance($action);$out['performance']=['totalMs'=>(int)round((microtime(true)-$t0)*1000)];json_response($out);
        }
        require_company_permission($company,'company.view');$choices=[];
        if(company_role_can((string)$company['role'],'invoices.write'))$choices[]=['label'=>'Customer Invoice · Money In','navigation'=>'customer-invoice','actionId'=>'invoice.create'];
        if(company_role_can((string)$company['role'],'bills.write'))$choices[]=['label'=>'Vendor Invoice / Bill · Money Out','navigation'=>'bills','workflowContext'=>['mode'=>'new'],'actionId'=>'bill.create'];
        if(!$choices)fail('Your company role does not permit invoice processing.',403,'permission_forbidden');
        json_response(['recognized'=>true,'kind'=>'needs_input','message'=>'Do you want to process a customer invoice (Money In) or a vendor invoice / bill (Money Out)?','choices'=>$choices,'humanCommitOnly'=>true,'performance'=>['totalMs'=>(int)round((microtime(true)-$t0)*1000)]]);
    }

    // The accounting workspace must not lose basic Ask Tegh help merely because
    // Schema 33/34 durable-agent storage is pending. Safe navigation/reports can
    // still resolve statelessly; all other requests fall through to agent/ask,
    // which supplies read-only/local guidance without durable task state.
    if(!tegh_agent_schema_available()){
        if($universalActionId!=='' && isset(tegh_action_registry()[$universalActionId])){
            $action=tegh_action_get($universalActionId);tegh_action_assert_permission($company,$action);
            $class=tegh_action_execution_class($action);
            $message=$class==='authorized'
                ? 'Opening the existing protected Tegh workflow. Nothing has been committed; its normal preview and confirmation controls still apply.'
                : 'Opening the existing Tegh workflow in guidance-only mode. Nothing has been saved.';
            json_response(['recognized'=>true,'kind'=>'workflow','actionId'=>$universalActionId,'executionClass'=>$class,'navigation'=>(string)$action['route'],'prefill'=>(array)($universalDecision['slots']??[]),'message'=>$message,'guidanceOnly'=>true,'advancedAgentStorageReady'=>false,'routing'=>['path'=>$universalDecision['path']??'universal','confidence'=>(float)($universalDecision['confidence']??0),'registryVersion'=>$universalDecision['registryVersion']??TEGH_ROUTER_VERSION],'performance'=>['totalMs'=>(int)round((microtime(true)-$t0)*1000)]]);
        }
        $explicitStateless=tegh_resolve_explicit_action($q);
        if($explicitStateless!==null){
            $actionId=(string)($explicitStateless['actionId']??'');
            if($actionId!=='' && isset(tegh_action_registry()[$actionId])){
                $action=tegh_action_get($actionId);tegh_action_assert_permission($company,$action);
                if(tegh_ai_mutation_blocked($action)){
                    $out=tegh_ai_human_commit_guidance($action,['guidanceOnly'=>true,'advancedAgentStorageReady'=>false]);
                    $out['performance']=['totalMs'=>(int)round((microtime(true)-$t0)*1000)];json_response($out);
                }
            }
        }
        $reportStateless=tegh_parse_report($q);
        if($reportStateless){
            $action=tegh_action_get((string)$reportStateless['actionId']);tegh_action_assert_permission($company,$action);
            $reportStateless['route']=$action['execution_service'];$reportStateless['title']=$action['name'];
            json_response(['recognized'=>true,'kind'=>'report','report'=>$reportStateless,'guidanceOnly'=>true,'advancedAgentStorageReady'=>false,'performance'=>['totalMs'=>(int)round((microtime(true)-$t0)*1000)]]);
        }
        $navStateless=tegh_navigation_intent($q);
        if($navStateless){
            $action=tegh_action_get((string)$navStateless['actionId']);tegh_action_assert_permission($company,$action);
            json_response(['recognized'=>true,'kind'=>'navigation','actionId'=>$navStateless['actionId'],'navigation'=>$action['route'],'message'=>'Opening '.$action['name'].'.','guidanceOnly'=>true,'advancedAgentStorageReady'=>false,'performance'=>['totalMs'=>(int)round((microtime(true)-$t0)*1000)]]);
        }
        json_response(['recognized'=>false,'kind'=>'guidance','guidanceOnly'=>true,'advancedAgentStorageReady'=>false,'message'=>'Using Ask Tegh guidance-only mode while advanced conversation memory is being prepared.','performance'=>['totalMs'=>(int)round((microtime(true)-$t0)*1000)]]);
    }

    tegh_agent_invalidate_other_companies($user,$company);$conversation=null;
    if(function_exists('tegh_human_conversation')&&schema_table_exists('ai_agent_conversations')){$requestedConversation=trim((string)($input['conversationId']??''));$conversation=tegh_human_conversation($user,$company,$requestedConversation,tegh_human_mode($clientContext));tegh_human_conversation_touch($user,$company,(string)$conversation['id'],$q,['bookkeepingMode'=>tegh_human_mode($clientContext)]);}
    $interpretation=tegh_ai_interpret_request($q);$agentPlan=tegh_ai_build_plan($q,$interpretation,null,$resultSetId?:null);
    try{tegh_ai_record_event($user,$company,'command_received',['question'=>$q,'module'=>'Agent','intentCategory'=>(string)$interpretation['primary'],'confidenceBps'=>(int)$interpretation['confidenceBps'],'signal'=>0,'outcome'=>'observed','risk'=>$interpretation['risk'],'compound'=>$interpretation['compound'],'planPhases'=>array_column($agentPlan['steps'],'phase')]);}catch(Throwable $ignored){}
    try{tegh_ai_maybe_self_review($user,$company);}catch(Throwable $ignored){}
    $perf=['intentParseMs'=>0,'actionResolutionMs'=>0,'transactionQueryMs'=>0,'executionServiceMs'=>0];$p=microtime(true);
    if(preg_match('/\b(?:do|use) the same as last month\b/i',$q) && $resultSetId===''){
        $verified=$conversation?json_decode((string)($conversation['verified_context_json']??'{}'),true):[];$prior=array_values(array_filter((array)($verified['resultSets']??[])));
        if(count($prior)!==1)json_response(['recognized'=>true,'kind'=>'needs_input','message'=>'I can do that, but I do not have one unique verified prior result to use. Which prior task or result should I repeat?','conversation'=>$conversation?tegh_human_conversation_public($conversation):null,'confidence'=>'Low']);
        $resultSetId=(string)$prior[0];
    }
    if(preg_match('/^(?:those|them|do the rest|post them|categorize those|categorise those)[.!?]*$/i',$q) && $resultSetId===''){
        $verified=$conversation?json_decode((string)($conversation['verified_context_json']??'{}'),true):[];$prior=array_values(array_unique(array_filter(array_map('strval',(array)($verified['resultSets']??[])))));
        if(count($prior)===1)$resultSetId=$prior[0];elseif(count($prior)>1)json_response(['recognized'=>true,'kind'=>'needs_input','message'=>'I have more than one current result list that “those” could mean. Choose the list you want me to use.','resultSetChoices'=>$prior,'conversation'=>$conversation?tegh_human_conversation_public($conversation):null]);
    }
    $active=tegh_agent_active_task($user,$company);
    if(preg_match('/^(yes|yes please|authorize|approve|go ahead|do it|post it)\.?$/i',$q)){
        if(!$active || (string)$active['status']!=='waiting_confirmation' || trim((string)$active['pending_confirmation_id'])==='')fail('There is no current Ask Tegh action waiting for approval.',409,'no_pending_confirmation');
        $perf['intentParseMs']=(int)round((microtime(true)-$p)*1000);$e=microtime(true);$out=tegh_execute_authorization($user,$company,(string)$active['pending_confirmation_id']);$perf['executionServiceMs']=(int)round((microtime(true)-$e)*1000);$out['performance']=$perf+['totalMs'=>(int)round((microtime(true)-$t0)*1000)];json_response($out);
    }
    $explicitTaskCancel=(bool)preg_match('/^cancel(?: the| my)?(?: current| active)?(?: customer| vendor)?(?: invoice| bill| journal| customer| vendor)? task[.!?]*$/i',$q);
    if($explicitTaskCancel || preg_match('/^(no|cancel(?: that)?|forget that|stop|never mind|nevermind)\.?$/i',$q) || preg_match('/\b(no gl adjustment|cancel that|forget that|instead|do something else)\b/i',$q)){
        tegh_agent_cancel_active($user,$company,'cancelled_by_user');
        // Never allow the in-memory snapshot of the cancelled task to drive a later branch in this same request.
        $active=null;
        if($explicitTaskCancel || preg_match('/^(no|cancel(?: that)?|forget that|stop|never mind|nevermind)\.?$/i',$q))json_response(['recognized'=>true,'kind'=>'cancelled','message'=>'Cancelled.','performance'=>['totalMs'=>(int)round((microtime(true)-$t0)*1000)]]);
        // Continue resolving any explicit replacement intent in the same utterance.
    }
    $perf['intentParseMs']=(int)round((microtime(true)-$p)*1000);$p=microtime(true);
    $explicit=tegh_resolve_explicit_action($q);
    if($universalActionId!==''&&isset(tegh_action_registry()[$universalActionId]))$explicit=['actionId'=>$universalActionId,'source'=>'universal_router','slots'=>(array)($universalDecision['slots']??[])];
    $behaviorAction=tegh_ai_behavior_synonym($company,$q);if($behaviorAction!==null&&$explicit===null)$explicit=['actionId'=>$behaviorAction,'source'=>'learned_behavior'];

    // Explicit self-diagnostic/learning intents are company scoped and cannot
    // inherit a stale financial task. Explanation is read-only and may leave a
    // pending preview intact so a user can understand it before approving.
    if(preg_match('/\bhow (?:are you|is tegh ai) performing\b|\btegh ai performance\b/i',$q)){tegh_agent_cancel_active($user,$company,'performance_requested');$out=tegh_ai_performance_command($user,$company);$out['agentPlan']=$agentPlan;json_response($out);}
    $learningRule=tegh_ai_explicit_rule_from_command($user,$company,$q,$resultSetId);if($learningRule!==null){tegh_agent_cancel_active($user,$company,'learning_rule_requested');$learningRule['agentPlan']=$agentPlan;json_response($learningRule,$learningRule['kind']==='learned_rule'?201:200);}
    if(preg_match('/\bwhy did you (?:suggest|categorize|categorise|classify)|\bwhy (?:this|that) (?:category|account)\b/i',$q)){$out=tegh_ai_explain_suggestion($user,$company,$resultSetId);$out['agentPlan']=$agentPlan;json_response($out);}
    if(preg_match('/\breview (?:my|the) books\b|\bready to close\b|\bbooks look complete\b|\bwhy doesn.t (?:my )?balance sheet balance\b|\bwhy doesn.t (?:ar|accounts receivable) aging agree\b|\bwhy doesn.t (?:ap|accounts payable) aging agree\b|\bfind (?:unreconciled|duplicate)\b/i',$q)){tegh_agent_cancel_active($user,$company,'diagnostic_requested');$out=tegh_ai_close_review($user,$company,$q);$out['agentPlan']=$agentPlan;json_response($out);}
    if(function_exists('tegh_research_should_use')&&function_exists('tegh_research_openai')&&tegh_research_should_use($q)){try{tegh_agent_cancel_active($user,$company,'external_research_requested');}catch(Throwable $ignored){}$research=tegh_research_openai($user,$company,$q,'accounting_research',true);$research['recognized']=true;$research['kind']='research';if(trim((string)($research['message']??''))==='')$research['message']=$research['usedInternet']?'I checked current external information through Tegh’s secure read-only research gateway.':'I could not verify current external information. I did not invent a result.';$research['agentPlan']=$agentPlan;json_response($research);}

    // Screen/page help is read-only. It suspends, rather than cancels, an unrelated
    // waiting task and can never replay a previous navigation action.
    if(tegh_agent_read_help_intent($q)){
        json_response(['recognized'=>false,'kind'=>'guidance','taskSuspended'=>$active!==null,'message'=>'Screen help is handled from the current page context.','performance'=>$perf+['actionResolutionMs'=>(int)round((microtime(true)-$p)*1000),'totalMs'=>(int)round((microtime(true)-$t0)*1000)]]);
    }

    // A waiting task may consume a plain-language follow-up only when the user
    // has not explicitly requested a different action. Latest explicit intent wins.
    if($active){
        $continued=tegh_continue_waiting_task($user,$company,$active,$q,$explicit);
        if($continued!==null){$continued['performance']=$perf+['actionResolutionMs'=>(int)round((microtime(true)-$p)*1000),'totalMs'=>(int)round((microtime(true)-$t0)*1000)];json_response($continued);}
    }

    // Multi-action create chains are explicit plans. The follow-up starts only
    // after the first service reports success.
    $chain=tegh_parse_create_chain($q);
    if($chain){
        if($chain['firstAction']==='customer.create'){
            $action=tegh_action_get('customer.create');tegh_action_assert_permission($company,$action);$province=(string)$company['province'];
            $payload=['customer'=>['name'=>$chain['name'],'province'=>$province],'followUpAction'=>'invoice.create'];
            $preview=['title'=>'Create Customer','name'=>$chain['name'],'province'=>$province,'financialCommit'=>false,'followUp'=>'Create customer invoice after successful customer creation'];
            $out=tegh_prepare_confirmation($user,$company,'customer.create',$q,$payload,$preview);$out['navigation']='customers';$out['performance']=$perf+['actionResolutionMs'=>(int)round((microtime(true)-$p)*1000),'totalMs'=>(int)round((microtime(true)-$t0)*1000)];json_response($out,201);
        }
        $action=tegh_action_get('vendor.create');tegh_action_assert_permission($company,$action);
        $payload=['vendor'=>['name'=>$chain['name'],'currency'=>(string)$company['currency'],'defaultTermsDays'=>30],'followUpAction'=>'bill.create','followUpAmountCents'=>$chain['amountCents']??null];
        $preview=['title'=>'Create Vendor','name'=>$chain['name'],'currency'=>(string)$company['currency'],'defaultTermsDays'=>30,'financialCommit'=>false,'followUp'=>'Prepare vendor invoice after successful vendor creation'];
        $out=tegh_prepare_confirmation($user,$company,'vendor.create',$q,$payload,$preview);$out['navigation']='vendors';$out['performance']=$perf+['actionResolutionMs'=>(int)round((microtime(true)-$p)*1000),'totalMs'=>(int)round((microtime(true)-$t0)*1000)];json_response($out,201);
    }

    // Most-specific application action wins before generic customer/vendor name extraction.
    if(($explicit['actionId']??'')==='invoice.create'){
        $action=tegh_action_get('invoice.create');tegh_action_assert_permission($company,$action);$out=tegh_start_invoice_task($user,$company,$q);$out['performance']=$perf+['actionResolutionMs'=>(int)round((microtime(true)-$p)*1000),'totalMs'=>(int)round((microtime(true)-$t0)*1000)];json_response($out);
    }
    if(($explicit['actionId']??'')==='bill.create'){
        $action=tegh_action_get('bill.create');tegh_action_assert_permission($company,$action);$out=tegh_start_bill_task($user,$company,$q);$out['performance']=$perf+['actionResolutionMs'=>(int)round((microtime(true)-$p)*1000),'totalMs'=>(int)round((microtime(true)-$t0)*1000)];json_response($out);
    }

    if(($explicit['actionId']??'')==='customer.create'){
        $action=tegh_action_get('customer.create');tegh_action_assert_permission($company,$action);$customerName=tegh_extract_create_name($q,'customer');
        if($customerName===null){$task=tegh_agent_task($user,$company,'customer.create',$q,'collecting_customer',[],['name']);$out=tegh_needs_input_response($task,'customer.create','What is the customer name?');$out['performance']=$perf+['actionResolutionMs'=>(int)round((microtime(true)-$p)*1000),'totalMs'=>(int)round((microtime(true)-$t0)*1000)];json_response($out);}
        $province=(string)$company['province'];$payload=['customer'=>['name'=>$customerName,'province'=>$province]];$preview=['title'=>'Create Customer','name'=>$customerName,'province'=>$province,'financialCommit'=>false];$out=tegh_prepare_confirmation($user,$company,'customer.create',$q,$payload,$preview);$out['navigation']='customers';$out['performance']=$perf+['actionResolutionMs'=>(int)round((microtime(true)-$p)*1000),'totalMs'=>(int)round((microtime(true)-$t0)*1000)];json_response($out,201);
    }
    if(($explicit['actionId']??'')==='vendor.create'){
        $action=tegh_action_get('vendor.create');tegh_action_assert_permission($company,$action);$vendorName=tegh_extract_create_name($q,'vendor');
        if($vendorName===null){$task=tegh_agent_task($user,$company,'vendor.create',$q,'collecting_vendor',[],['name']);$out=tegh_needs_input_response($task,'vendor.create','What is the vendor name?');$out['performance']=$perf+['actionResolutionMs'=>(int)round((microtime(true)-$p)*1000),'totalMs'=>(int)round((microtime(true)-$t0)*1000)];json_response($out);}
        $payload=['vendor'=>['name'=>$vendorName,'currency'=>(string)$company['currency'],'defaultTermsDays'=>30]];$preview=['title'=>'Create Vendor','name'=>$vendorName,'currency'=>(string)$company['currency'],'defaultTermsDays'=>30,'financialCommit'=>false];$out=tegh_prepare_confirmation($user,$company,'vendor.create',$q,$payload,$preview);$out['navigation']='vendors';$out['performance']=$perf+['actionResolutionMs'=>(int)round((microtime(true)-$p)*1000),'totalMs'=>(int)round((microtime(true)-$t0)*1000)];json_response($out,201);
    }

    // Company-scoped customer/vendor find and balance reads. These are source-record reads, not model-calculated financial statements.
    if(preg_match('/\bcustomer\s+balance(?:s)?(?:\s+(?:for|of))?\s*(.*)$/i',$q,$m)){
        $query=trim((string)$m[1]," .?\t\n\r\0\x0B\"");$action=tegh_action_get('customer.balance');tegh_action_assert_permission($company,$action);$rows=tegh_party_lookup($company,'customer',$query,true);json_response(['recognized'=>true,'kind'=>'party_results','actionId'=>'customer.balance','partyType'=>'customer','query'=>$query,'rows'=>$rows,'currency'=>(string)$company['currency'],'message'=>count($rows).' customer record(s) found.']);
    }
    if(preg_match('/\bvendor\s+balance(?:s)?(?:\s+(?:for|of))?\s*(.*)$/i',$q,$m)){
        $query=trim((string)$m[1]," .?\t\n\r\0\x0B\"");$action=tegh_action_get('vendor.balance');tegh_action_assert_permission($company,$action);$rows=tegh_party_lookup($company,'vendor',$query,true);json_response(['recognized'=>true,'kind'=>'party_results','actionId'=>'vendor.balance','partyType'=>'vendor','query'=>$query,'rows'=>$rows,'currency'=>(string)$company['currency'],'message'=>count($rows).' vendor record(s) found.']);
    }
    if(preg_match('/\b(?:find|view|show)\s+(?:a\s+|the\s+)?(customer|vendor)(?:\s+named|\s+called)?\s+(.+?)[.!?]?$/i',$q,$m)){
        $kind=mb_strtolower($m[1]);$query=trim($m[2]," .?\t\n\r\0\x0B\"");$actionId=$kind==='customer'?'customer.find':'vendor.find';$action=tegh_action_get($actionId);tegh_action_assert_permission($company,$action);$rows=tegh_party_lookup($company,$kind,$query,false);json_response(['recognized'=>true,'kind'=>'party_results','actionId'=>$actionId,'partyType'=>$kind,'query'=>$query,'rows'=>$rows,'currency'=>(string)$company['currency'],'message'=>count($rows).' '.($kind==='customer'?'customer':'vendor').' record(s) found.']);
    }
    if(preg_match('/\bedit\s+(?:a\s+|the\s+)?(customer|vendor)(?:\s+named|\s+called)?\s+(.+?)[.!?]?$/i',$q,$m)){
        $kind=mb_strtolower($m[1]);$query=trim($m[2]," .?\t\n\r\0\x0B\"");$actionId=$kind==='customer'?'customer.edit':'vendor.edit';$action=tegh_action_get($actionId);tegh_action_assert_permission($company,$action);$rows=tegh_party_lookup($company,$kind,$query,false);$task=tegh_agent_task($user,$company,$actionId,$q,'existing_workflow',['query'=>$query],[]);json_response(['recognized'=>true,'kind'=>'workflow','actionId'=>$actionId,'navigation'=>$kind==='customer'?'customers':'vendors','task'=>$task,'message'=>count($rows)===1?'Opening the existing protected edit workflow for the matching record.':'Opening the existing register; use the matching record there so Tegh preserves its edit/lock protections.','matches'=>$rows]);
    }

    // A regression-gated learned behavior may only redirect to a registered safe
    // read/navigation/prepare action. It never invokes a financial/destructive service.
    if($behaviorAction!==null){$learnedAction=tegh_action_get($behaviorAction);tegh_action_assert_permission($company,$learnedAction);if(!empty($learnedAction['financial_commit'])||!empty($learnedAction['destructive']))fail('A learned behavior attempted to target a protected action and was blocked.',409,'learned_behavior_protected');if(str_starts_with($behaviorAction,'report.')){$parsedLearned=tegh_parse_report($q);$period=is_array($parsedLearned)?($parsedLearned['period']??[]):[];tegh_agent_cancel_active($user,$company,'learned_report_requested');tegh_ai_record_event($user,$company,'report_opened',['question'=>$q,'module'=>'Reports','actionId'=>$behaviorAction,'intentCategory'=>'Report','signal'=>1,'outcome'=>'completed','confidenceBps'=>(int)$interpretation['confidenceBps'],'source'=>'learned_behavior','period'=>$period]);json_response(['recognized'=>true,'kind'=>'report','report'=>['actionId'=>$behaviorAction,'period'=>$period,'route'=>$learnedAction['execution_service'],'title'=>$learnedAction['name']],'learnedBehavior'=>true,'agentPlan'=>$agentPlan]);}if((string)$learnedAction['action_type']==='navigation'){tegh_agent_cancel_active($user,$company,'learned_navigation_requested');tegh_ai_record_event($user,$company,'navigation_used',['question'=>$q,'module'=>(string)$learnedAction['module'],'actionId'=>$behaviorAction,'intentCategory'=>'Navigation','signal'=>1,'outcome'=>'completed','confidenceBps'=>(int)$interpretation['confidenceBps'],'source'=>'learned_behavior']);json_response(['recognized'=>true,'kind'=>'navigation','actionId'=>$behaviorAction,'navigation'=>$learnedAction['route'],'learnedBehavior'=>true,'message'=>'Opening '.$learnedAction['name'].'.','agentPlan'=>$agentPlan]);}}

    // Reports use existing report endpoints; the companion only hosts the returned view.
    $report=tegh_parse_report($q);
    if($report){$action=tegh_action_get($report['actionId']);tegh_action_assert_permission($company,$action);tegh_agent_cancel_active($user,$company,'report_requested');$report['route']=$action['execution_service'];$report['title']=$action['name'];if(($report['actionId']??'')==='report.account_ledger' && !empty($report['accountName'])){$resolved=tegh_resolve_account($company,(string)$report['accountName']);if($resolved['status']==='resolved')$report['account']=$resolved['account'];else{$report['accountCandidates']=$resolved['candidates'];$report['needsAccount']=true;}}tegh_ai_record_event($user,$company,'report_opened',['question'=>$q,'module'=>'Reports','actionId'=>(string)$report['actionId'],'intentCategory'=>'Report','signal'=>1,'outcome'=>'completed','confidenceBps'=>(int)$interpretation['confidenceBps'],'period'=>$report['period']??[]]);json_response(['recognized'=>true,'kind'=>'report','report'=>$report,'performance'=>$perf+['actionResolutionMs'=>(int)round((microtime(true)-$p)*1000),'totalMs'=>(int)round((microtime(true)-$t0)*1000)]]);}

    // Import uses the existing uploader. Task state survives the file picker and company is bound server-side.
    if($universalActionId==='nav.bank_import'||preg_match('/\bimport\b.*\b(bank )?statement\b/i',$q)){$action=tegh_action_get('nav.bank_import');tegh_action_assert_permission($company,$action);$task=tegh_agent_task($user,$company,'nav.bank_import',$q,'waiting_for_file',[],['statementFile']);json_response(['recognized'=>true,'kind'=>'file_upload','actionId'=>'nav.bank_import','navigation'=>'bank-import','task'=>$task,'message'=>'Choose the statement file.','performance'=>$perf+['totalMs'=>(int)round((microtime(true)-$t0)*1000)]]);}

    // Genuine GL request starts/continues Journal Copilot only when no newer explicit intent replaces it.
    if($universalActionId==='journal.prepare'||preg_match('/\b(post|prepare|make|create)\b.*\b(gl|general ledger|journal)\b|\bjournal entr/i',$q)){$action=tegh_action_get('journal.prepare');tegh_action_assert_permission($company,$action);$businessEvent=trim((string)($universalDecision['slots']['businessEvent']??''));$collected=$businessEvent!==''?['businessEvent'=>$businessEvent]:[];$missing=$businessEvent!==''?[]:['businessEvent'];$task=tegh_agent_task($user,$company,'journal.prepare',$q,$businessEvent!==''?'ready_to_compose':'collecting_business_event',$collected,$missing);if($businessEvent!=='')json_response(['recognized'=>true,'kind'=>'journal','journalMode'=>'compose','taskId'=>(string)$task['id'],'businessEvent'=>$businessEvent,'navigation'=>'manual-journal','performance'=>$perf+['totalMs'=>(int)round((microtime(true)-$t0)*1000)]]);json_response(['recognized'=>true,'kind'=>'journal','journalMode'=>'start','task'=>$task,'navigation'=>'manual-journal','message'=>'What happened in the business? Describe it in ordinary language; Tegh will infer the accounts from this company’s Chart of Accounts.','performance'=>$perf+['totalMs'=>(int)round((microtime(true)-$t0)*1000)]]);}
    if($active && (string)$active['action_id']==='journal.prepare' && (string)$active['status']==='waiting_input')json_response(['recognized'=>true,'kind'=>'journal','journalMode'=>'compose','taskId'=>(string)$active['id'],'businessEvent'=>$q,'performance'=>$perf+['totalMs'=>(int)round((microtime(true)-$t0)*1000)]]);

    // Bank result-set operations and natural query/refinement.
    // Selection changes the selection on the current list; it does not silently replace the list itself.
    if($resultSetId!=='' && ($universalActionId==='bank.transactions.select'||preg_match('/\bselect\b|remove .*selection/i',$q))){
        $result=tegh_agent_result_get($resultSetId,$user,$company);$rows=tegh_bank_query_rows($company,$result['query']??[]);$ids=$result['selectedIds']??[];
        if(preg_match('/select all/i',$q))$ids=array_map(static fn(array $r):string=>(string)$r['id'],$rows);
        elseif(preg_match('/(?:only\s+)?select.*debits/i',$q))$ids=array_map(static fn(array $r):string=>(string)$r['id'],array_values(array_filter($rows,static fn(array $r):bool=>(int)$r['amount_cents']<0)));
        elseif(preg_match('/select.*credits/i',$q))$ids=array_map(static fn(array $r):string=>(string)$r['id'],array_values(array_filter($rows,static fn(array $r):bool=>(int)$r['amount_cents']>0)));
        elseif(preg_match('/select.*under\s*\$?([0-9,.]+)/i',$q,$m)){$max=(int)round((float)str_replace(',','',$m[1])*100);$ids=array_map(static fn(array $r):string=>(string)$r['id'],array_values(array_filter($rows,static fn(array $r):bool=>abs((int)$r['amount_cents'])<$max)));}
        elseif(preg_match('/select\s+(?:the\s+)?(?:five|5)\s+(.+?)\s+transactions?/i',$q,$m)){$needle=mb_strtolower(trim($m[1]));$matches=array_values(array_filter($rows,static fn(array $r):bool=>str_contains(mb_strtolower((string)$r['description']),$needle)));$ids=array_slice(array_map(static fn(array $r):string=>(string)$r['id'],$matches),0,5);}
        if(preg_match('/remove.*credits/i',$q)){$ids=array_values(array_filter($ids,function(string $id)use($rows):bool{foreach($rows as $r)if((string)$r['id']===$id)return (int)$r['amount_cents']<0;return false;}));}
        $saved=tegh_agent_result_save($user,$company,$result['query']??[],$rows,$resultSetId,$ids);
        json_response(['recognized'=>true,'kind'=>'transactions','resultSet'=>$saved,'rows'=>$rows,'summary'=>array_merge(tegh_bank_summary($rows),['selectionCount'=>count($ids)]),'message'=>count($ids).' transaction(s) selected.']);
    }

    // Direct bank actions may describe the target set and the action in one sentence.
    // Build that result set first, server-side, so a subsequent approval is still bound to explicit record identities.
    $bankMutationIds=['bank.transactions.categorize','bank.transactions.post','bank.transactions.exclude','bank.transactions.delete'];
    $isBankMutation=in_array($universalActionId,$bankMutationIds,true)||(bool)preg_match('/\b(categorize|categorise|post|exclude|delete)\b|\bremove\b.*\b(?:from review|transactions?)\b/i',$q);
    if($resultSetId==='' && $isBankMutation && preg_match('/\b(transactions?|debits?|credits?)\b|service charge|tim hortons|amazon|stripe/i',$q)){
        $action=tegh_action_get('bank.transactions.query');tegh_action_assert_permission($company,$action);
        $filters=tegh_parse_bank_filters($q,[]);$qs=microtime(true);$rows=tegh_bank_query_rows($company,$filters);$perf['transactionQueryMs']=(int)round((microtime(true)-$qs)*1000);
        $saved=tegh_agent_result_save($user,$company,$filters,$rows);$resultSetId=$saved['id'];
    }

    $isBankQuery=$universalActionId==='bank.transactions.query'||(preg_match('/\btransactions?\b/i',$q) && !$isBankMutation && preg_match('/\b(show|find|list|only|debits?|credits?|pending|unposted|posted|duplicate|uncategorized|service charge|tim hortons|amazon|stripe)\b/i',$q));
    $isRefine=$resultSetId!=='' && !$isBankMutation && !preg_match('/\bselect\b|remove .*selection/i',$q) && preg_match('/\b(only|debits?|credits?|under|over|between|not posted|pending|posted)\b/i',$q);
    if($isBankQuery || $isRefine){
        $action=tegh_action_get('bank.transactions.query');tegh_action_assert_permission($company,$action);$base=[];$existing=null;
        if($resultSetId!==''){$existing=tegh_agent_result_get($resultSetId,$user,$company);$base=$existing['query']??[];}
        $filters=tegh_parse_bank_filters($q,$base);$qs=microtime(true);$rows=tegh_bank_query_rows($company,$filters);$perf['transactionQueryMs']=(int)round((microtime(true)-$qs)*1000);
        $saved=tegh_agent_result_save($user,$company,$filters,$rows,$resultSetId?:null,$existing['selectedIds']??[]);tegh_agent_task($user,$company,'bank.transactions.query',$q,'showing_results',[],[],$saved['id']);
        json_response(['recognized'=>true,'kind'=>'transactions','actionId'=>'bank.transactions.query','resultSet'=>$saved,'rows'=>$rows,'summary'=>array_merge(tegh_bank_summary($rows),['selectionCount'=>count($saved['selectedIds'])]),'filters'=>$filters,'performance'=>$perf+['actionResolutionMs'=>(int)round((microtime(true)-$p)*1000),'totalMs'=>(int)round((microtime(true)-$t0)*1000)]]);
    }

    // Protected exclude/delete actions are also bound to the current result/selection and require an explicit scoped approval.
    if($resultSetId!=='' && (in_array($universalActionId,['bank.transactions.exclude','bank.transactions.delete'],true)||preg_match('/\b(exclude|delete)\b|\bremove\b.*\b(?:from review|transactions?)\b/i',$q))){
        $result=tegh_agent_result_get($resultSetId,$user,$company);$targets=tegh_extract_target_ids($result);if(!$targets)fail('There are no current transactions in this result set.',409,'empty_result_set');
        $kind=$universalActionId==='bank.transactions.delete'||($universalActionId===''&&preg_match('/\bdelete\b/i',$q))?'delete':'exclude';$actionId=$kind==='delete'?'bank.transactions.delete':'bank.transactions.exclude';$action=tegh_action_get($actionId);tegh_action_assert_permission($company,$action);
        $fresh=tegh_fresh_bank_destructive_targets($company,$targets,$kind);if(!$fresh['eligible'])fail('None of the current transactions is eligible for that action.',409,'no_eligible_transactions');
        $payload=['resultSetId'=>$resultSetId,'targetIds'=>$fresh['eligible']];
        $preview=['title'=>$kind==='delete'?'Delete Imported Transactions':'Exclude Transactions','count'=>count($fresh['eligible']),'eligible'=>count($fresh['eligible']),'notEligible'=>count($fresh['ineligible']),'ineligible'=>$fresh['ineligible'],'destructive'=>true];
        $out=tegh_prepare_confirmation($user,$company,$actionId,$q,$payload,$preview,$resultSetId,is_array($universalDecision)?$universalDecision:[]);$out['performance']=$perf+['totalMs'=>(int)round((microtime(true)-$t0)*1000)];json_response($out,201);
    }

    // Categorize/post "these" is bound to the current server-side result set.
    if($resultSetId!=='' && $isBankMutation){
        $result=tegh_agent_result_get($resultSetId,$user,$company);$targets=tegh_extract_target_ids($result);if(!$targets)fail('There are no current transactions in this result set.',409,'empty_result_set');
        $accountName='';if(preg_match('/\b(?:to|as)\s+(.+?)(?=\s+and\s+apply|\s+but\s+don.t\s+post|\s+and\s+then|[.!?]|$)/i',$q,$m))$accountName=trim($m[1]);
        $direction=null;$fresh=tegh_fresh_bank_targets($company,$targets);foreach($fresh['rows'] as $r){$d=(int)$r['amount_cents']<0?'debit':'credit';$direction=$direction===null?$d:($direction===$d?$d:null);}
        $accountId='';$account=null;if($accountName!==''){$resolved=tegh_resolve_account($company,$accountName,$direction);if($resolved['status']!=='resolved')json_response(['recognized'=>true,'kind'=>'needs_account','actionId'=>str_contains($l,'post')?'bank.transactions.post':'bank.transactions.categorize','accountQuery'=>$accountName,'candidates'=>$resolved['candidates'],'message'=>$resolved['status']==='missing'?'No suitable active account matches that name.':'More than one suitable account matches. Choose one.']);$account=$resolved['account'];$accountId=(string)$account['id'];}
        $explicitNoTax=(bool)preg_match('/\b(no tax|without tax|do not apply tax|don.t apply tax)\b/i',$q);
        $applyGstHst=(bool)preg_match('/\b(hst|gst|gst\/hst|apply tax)\b/i',$q) && !$explicitNoTax;$applyPst=(bool)preg_match('/\bpst\b/i',$q) && !$explicitNoTax;$taxExplicit=$explicitNoTax||$applyGstHst||$applyPst;
        if($universalActionId==='bank.transactions.categorize'||($universalActionId===''&&preg_match('/\bcategor(?:ize|ise)\b/i',$q) && !preg_match('/\bpost\b/i',$q))){
            if($accountId==='')fail('Tell Tegh which active Chart of Accounts category to use.',409,'account_required');
            if($applyPst)fail('PST-only bulk categorization is not supported by the existing Bank Review categorization service. Use Bank Review for that tax treatment.',409,'tax_treatment_not_supported');
            $eligible=$fresh['eligible'];if(!$eligible)fail('None of the current transactions is eligible to categorize.',409,'no_eligible_transactions');
            $taxLabel=$taxExplicit?($applyGstHst?'Apply GST/HST':'No tax'):'Preserve each transaction’s current tax treatment';
            $payload=['resultSetId'=>$resultSetId,'targetIds'=>$eligible,'accountId'=>$accountId,'account'=>$account,'taxExplicit'=>$taxExplicit,'applyGstHst'=>$applyGstHst];
            $preview=['title'=>'Prepared Bank Categorization','count'=>count($eligible),'account'=>$account,'tax'=>$taxLabel,'eligible'=>count($eligible),'notEligible'=>count($fresh['ineligible']),'ineligible'=>$fresh['ineligible'],'posted'=>false];
            $out=tegh_prepare_confirmation($user,$company,'bank.transactions.categorize',$q,$payload,$preview,$resultSetId,is_array($universalDecision)?$universalDecision:[]);$out['performance']=$perf+['totalMs'=>(int)round((microtime(true)-$t0)*1000)];json_response($out,201);
        }
        // Post: if no account name, existing per-row decided accounts are used.
        $eligible=$fresh['eligible'];if(!$eligible)fail('None of the current transactions is eligible to post.',409,'no_eligible_transactions');
        if($accountId===''){foreach($fresh['rows'] as $r)if(in_array((string)$r['id'],$eligible,true) && trim((string)($r['decided_account_id']??''))==='')fail('These transactions need a category before they can be posted.',409,'posting_category_required');}
        $sumRows=array_values(array_filter($fresh['rows'],static fn(array $r):bool=>in_array((string)$r['id'],$eligible,true)));$summary=tegh_bank_summary($sumRows);
        $followUp=null;if(preg_match('/\band then\b(.+)$/i',$q,$m))$followUp=tegh_parse_report(trim($m[1]));
        $payload=['resultSetId'=>$resultSetId,'targetIds'=>$eligible,'accountId'=>$accountId,'taxExplicit'=>$taxExplicit,'applyGstHst'=>$applyGstHst,'applyPst'=>$applyPst,'followUp'=>$followUp];
        $taxPreview=$taxExplicit?($explicitNoTax?'No tax requested':'According to current company tax settings'):'Existing stored transaction tax treatment; company rules will be revalidated at posting';
        $impact=tegh_ai_bank_impact_preview($company,$sumRows,$accountId,$taxExplicit,$applyGstHst,$applyPst);if(empty($impact['balanced']))fail('The proposed accounting impact is not balanced. Nothing was prepared for posting.',409,'preview_unbalanced');
        $preview=['title'=>'Ready To Post','count'=>count($eligible),'account'=>$account,'totalDebitsCents'=>$summary['totalDebitsCents'],'totalCreditsCents'=>$summary['totalCreditsCents'],'tax'=>$taxPreview,'accountingImpact'=>$impact,'eligible'=>count($eligible),'notEligible'=>count($fresh['ineligible']),'ineligible'=>$fresh['ineligible']];
        $out=tegh_prepare_confirmation($user,$company,'bank.transactions.post',$q,$payload,$preview,$resultSetId,is_array($universalDecision)?$universalDecision:[]);$out['performance']=$perf+['totalMs'=>(int)round((microtime(true)-$t0)*1000)];json_response($out,201);
    }

    // Navigation is deliberately after execute intents so "go to Receivables and create..." completes the requested objective.
    $nav=tegh_navigation_intent($q);if($nav){$action=tegh_action_get($nav['actionId']);tegh_action_assert_permission($company,$action);tegh_agent_cancel_active($user,$company,'navigation_requested');tegh_ai_record_event($user,$company,'navigation_used',['question'=>$q,'module'=>(string)$action['module'],'actionId'=>(string)$nav['actionId'],'intentCategory'=>'Navigation','signal'=>1,'outcome'=>'completed','confidenceBps'=>(int)$interpretation['confidenceBps']]);json_response(['recognized'=>true,'kind'=>'navigation','actionId'=>$nav['actionId'],'navigation'=>$action['route'],'message'=>'Opening '.$action['name'].'.','performance'=>$perf+['totalMs'=>(int)round((microtime(true)-$t0)*1000)]]);}

    // Explicit invoice/bill/payment/payroll requests navigate into the existing validated workflow rather than inventing a second engine.
    $workflowMap=[
        '/\b(create|prepare).*customer invoice|\binvoice for\b/i'=>['invoice.create','customer-invoice'],
        '/\b(create|prepare).*vendor invoice|\bcreate.*bill\b/i'=>['bill.create','bills'],
        '/\brecord customer payment\b/i'=>['payment.customer','customer-payments'],
        '/\b(record|make).*vendor payment\b/i'=>['payment.vendor','vendor-payments'],
        '/\brun payroll calculation|calculate payroll\b/i'=>['payroll.calculate','payroll'],
        // Do not capture analytical references such as "Analyze this bank
        // reconciliation". Only an actual reconcile/complete instruction is a
        // protected workflow request; read-only analysis must fall through to
        // agent/ask where deterministic reconciliation facts are available.
        '/\b(?:reconcile\s+(?:the\s+)?bank|(?:finish|complete)\s+(?:the\s+)?(?:bank\s+)?reconciliation|reconcile\s+(?:the\s+)?(?:bank\s+)?reconciliation)\b/i'=>['bank.reconcile','bank-reconciliation'],
        '/\b(?:finalize|finalise|complete)\s+payroll\b/i'=>['payroll.finalize','payroll'],
    ];
    $routedWorkflows=[
        'payment.customer'=>'customer-payments','payment.vendor'=>'vendor-payments',
        'payroll.calculate'=>'payroll','bank.reconcile'=>'bank-reconciliation','payroll.finalize'=>'payroll',
    ];
    if(isset($routedWorkflows[$universalActionId])){$action=tegh_action_get($universalActionId);tegh_action_assert_permission($company,$action);$task=tegh_agent_task($user,$company,$universalActionId,$q,'existing_workflow',(array)($universalDecision['slots']??[]),(array)($universalDecision['missing_inputs']??[]));json_response(['recognized'=>true,'kind'=>'workflow','actionId'=>$universalActionId,'executionClass'=>tegh_action_execution_class($action),'navigation'=>$routedWorkflows[$universalActionId],'prefill'=>(array)($universalDecision['slots']??[]),'task'=>$task,'message'=>tegh_action_execution_class($action)==='authorized'?'Opening the existing protected Tegh workflow. Nothing has been committed; the final accounting action still requires one explicit confirmation.':'Opening the existing Tegh workflow with the interpreted details prepared for review.','agentPlan'=>$agentPlan,'routing'=>['path'=>$universalDecision['path']??'universal','confidence'=>(float)($universalDecision['confidence']??0),'registryVersion'=>$universalDecision['registryVersion']??TEGH_ROUTER_VERSION]]);}
    foreach($workflowMap as $regex=>$data)if(preg_match($regex,$q)){$action=tegh_action_get($data[0]);tegh_action_assert_permission($company,$action);$task=tegh_agent_task($user,$company,$data[0],$q,'existing_workflow',[],[]);json_response(['recognized'=>true,'kind'=>'workflow','actionId'=>$data[0],'navigation'=>$data[1],'task'=>$task,'message'=>(!empty($action['financial_commit'])?'Opening the existing protected Tegh workflow. No financial action has been committed; its normal review and confirmation controls still apply.':'Opening the existing Tegh workflow so the same validations and accounting service are used.'),'agentPlan'=>$agentPlan]);}

    // Every permission-filtered registry action has a deterministic terminal
    // route. Specialized lanes above may query or prepare more context; this
    // fallback still reaches the existing application workflow and never treats
    // a model-selected action ID as executable authority.
    if($universalActionId!==''&&isset(tegh_action_registry()[$universalActionId])){
        $action=tegh_action_get($universalActionId);tegh_action_assert_permission($company,$action);$class=tegh_action_execution_class($action);
        $slots=(array)($universalDecision['slots']??[]);$missing=(array)($universalDecision['missing_inputs']??[]);
        if($missing){$task=tegh_agent_task($user,$company,$universalActionId,$q,'collecting_inputs',$slots,$missing,$resultSetId?:null);$out=tegh_needs_input_response($task,$universalActionId,'What '.implode(' and ',array_map('strval',$missing)).' should Tegh use?',(string)$action['route'],['prefill'=>$slots]);$out['executionClass']=$class;$out['routing']=['path'=>$universalDecision['path']??'universal','confidence'=>(float)($universalDecision['confidence']??0),'registryVersion'=>$universalDecision['registryVersion']??TEGH_ROUTER_VERSION];json_response($out);}
        $task=$class==='immediate'?null:tegh_agent_task($user,$company,$universalActionId,$q,'existing_workflow',$slots,[],$resultSetId?:null);
        json_response(['recognized'=>true,'kind'=>$class==='immediate'?'navigation':'workflow','actionId'=>$universalActionId,'executionClass'=>$class,'navigation'=>(string)$action['route'],'prefill'=>$slots,'task'=>$task,'message'=>$class==='authorized'?'Opening the existing protected Tegh workflow. Nothing has been committed; the final accounting action still requires one explicit confirmation.':($class==='prepared'?'Opening the existing Tegh workflow with the interpreted details prepared for review. Nothing has been saved.':'Opening '.$action['name'].'.'),'agentPlan'=>$agentPlan,'routing'=>['path'=>$universalDecision['path']??'universal','confidence'=>(float)($universalDecision['confidence']??0),'registryVersion'=>$universalDecision['registryVersion']??TEGH_ROUTER_VERSION],'performance'=>$perf+['actionResolutionMs'=>(int)round((microtime(true)-$p)*1000),'totalMs'=>(int)round((microtime(true)-$t0)*1000)]]);
    }

    // Final resolver is intentionally restricted to safe actions. Medium/low
    // confidence returns candidates instead of guessing, and protected actions
    // are excluded by the scorer regardless of lexical similarity.
    $safe=tegh_ai_resolve_safe_action($company,$q,$interpretation);
    if($safe['status']==='resolved'&&($interpretation['confidenceBps']??0)>=6000){$candidate=$safe['top'];$action=tegh_action_get((string)$candidate['actionId']);tegh_action_assert_permission($company,$action);tegh_agent_cancel_active($user,$company,'safe_action_resolved');tegh_ai_record_event($user,$company,'navigation_used',['question'=>$q,'module'=>(string)$action['module'],'actionId'=>(string)$candidate['actionId'],'intentCategory'=>'Navigation','signal'=>1,'outcome'=>'completed','confidenceBps'=>(int)$interpretation['confidenceBps'],'source'=>'scored_safe_action']);json_response(['recognized'=>true,'kind'=>'navigation','actionId'=>$candidate['actionId'],'navigation'=>$candidate['route'],'message'=>'Opening '.$candidate['name'].'.','confidence'=>$interpretation['confidence'],'confidenceBps'=>$interpretation['confidenceBps'],'agentPlan'=>$agentPlan,'resolver'=>'scored_safe_action']);}
    if($safe['status']==='ambiguous')tegh_ai_record_event($user,$company,'clarification',['question'=>$q,'module'=>'Agent','intentCategory'=>(string)$interpretation['primary'],'signal'=>0,'outcome'=>'needs_clarification','confidenceBps'=>(int)$interpretation['confidenceBps'],'candidateActionIds'=>array_column($safe['candidates'],'actionId')]);
    json_response(['recognized'=>false,'kind'=>'guidance','confidence'=>$interpretation['confidence'],'candidates'=>$safe['candidates'],'agentPlan'=>$agentPlan,'performance'=>$perf+['actionResolutionMs'=>(int)round((microtime(true)-$p)*1000),'totalMs'=>(int)round((microtime(true)-$t0)*1000)]]);
}

function tegh_agent_file_task_complete(array $user,array $company): never
{
    require_method('POST');require_csrf();$input=request_json();$taskId=clean_text($input['taskId']??'','Task',64);$batchId=optional_text($input['batchId']??null,64);
    $stmt=db()->prepare("SELECT id FROM ai_agent_tasks WHERE id=? AND company_id=? AND user_id=? AND action_id='nav.bank_import' AND status IN ('active','waiting_input') LIMIT 1");$stmt->execute([$taskId,(string)$company['id'],(string)$user['id']]);if(!$stmt->fetch())fail('That statement-import task is no longer active.',409,'task_stale');
    tegh_agent_task_update($taskId,$user,$company,['workflow_state'=>'import_completed','collected_json'=>tegh_json(['batchId'=>$batchId]),'missing_json'=>'[]','status'=>'completed']);json_response(['ok'=>true,'taskId'=>$taskId,'batchId'=>$batchId]);
}
