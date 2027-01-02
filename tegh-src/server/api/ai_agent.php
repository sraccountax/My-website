<?php
declare(strict_types=1);

require_once __DIR__ . '/ai_provider.php';
require_once __DIR__ . '/ai_actions_v5600.php';
require_once __DIR__ . '/ai_learning.php';
require_once __DIR__ . '/ai_human_agent.php';
require_once __DIR__ . '/ai_connected.php';
require_once __DIR__ . '/ai_native.php';
require_once __DIR__ . '/ai_router.php';
require_once __DIR__ . '/ai_agent_preferences.php'; // Stage B split
require_once __DIR__ . '/ai_agent_incidents.php'; // Stage B split
require_once __DIR__ . '/ai_agent_journal.php'; // Stage B split
require_once __DIR__ . '/ai_agent_answers.php'; // Stage B split
require_once __DIR__ . '/ai_agent_knowledge.php'; // Stage B split

function agent_scalar(string $sql, array $params): int
{
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    return (int)$stmt->fetchColumn();
}

function agent_optional_multiline(mixed $value, int $max): string
{
    $text = trim(str_replace(["\r\n", "\r"], "\n", (string)$value));
    if (mb_strlen($text) > $max) fail('An incident text value is too long.');
    return $text;
}

/** @return array<int,array{type:string,pattern:string,replacement:string}> */
function agent_redaction_patterns(): array
{
    return [
        ['type'=>'jwt','pattern'=>'/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/','replacement'=>'[REDACTED-JWT]'],
        ['type'=>'iban','pattern'=>'/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]){11,30}\b/i','replacement'=>'[REDACTED-IBAN]'],
        ['type'=>'canadian_sin','pattern'=>'/\b\d{3}(?:[ -])\d{3}(?:[ -])\d{3}\b/','replacement'=>'[REDACTED-SIN]'],
        ['type'=>'sensitive_id','pattern'=>'/\b\d{9}\b/','replacement'=>'[REDACTED-SENSITIVE-ID]'],
        ['type'=>'account_number','pattern'=>'/\b(?:\d[ -]*?){12,19}\b/','replacement'=>'[REDACTED-ACCOUNT-NUMBER]'],
        ['type'=>'bearer_token','pattern'=>'/Bearer\s+[A-Za-z0-9._\-]+/i','replacement'=>'Bearer [REDACTED]'],
        ['type'=>'api_key','pattern'=>'/sk-[A-Za-z0-9_\-]{12,}/i','replacement'=>'[REDACTED-API-KEY]'],
        ['type'=>'url_secret','pattern'=>'/([?&](?:token|key|secret|password|session)=)[^&\s]+/i','replacement'=>'$1[REDACTED]'],
    ];
}

/** No raw sensitive text is written to this telemetry table. */
function agent_log_redaction_hits(array $hits): void
{
    if($hits===[]||!function_exists('schema_table_exists'))return;
    try{
        if(!schema_table_exists('ai_redaction_log'))return;
        $types=array_values(array_unique(array_map('strval',$hits)));
        db()->prepare('INSERT INTO ai_redaction_log (id,request_id,hit_types_json,hit_count,ip_hash) VALUES (?,?,?,?,?)')
            ->execute([new_id('airedact'),function_exists('request_id')?request_id():'unknown',json_encode($types,JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR),count($hits),function_exists('client_ip_hash')?client_ip_hash():hash('sha256','unknown')]);
    }catch(Throwable $error){error_log('Tegh redaction telemetry skipped class='.$error::class);}
}

function agent_redact_string(string $value, int $max = 4000): string
{
    $value=mb_substr($value,0,$max);$hits=[];
    foreach(agent_redaction_patterns() as $rule){$next=preg_replace_callback($rule['pattern'],static function(array $match)use(&$hits,$rule):string{$hits[]=$rule['type'];if(str_contains($rule['replacement'],'$1'))return str_replace('$1',(string)($match[1]??''),$rule['replacement']);return $rule['replacement'];},$value);if(is_string($next))$value=$next;}
    agent_log_redaction_hits($hits);return $value;
}

/** @return array{allowed:bool,recent:int,status:int,code:string,errorClass:string} */
function agent_ai_rate_limit_decision(callable $lookup,int $limit=30): array
{
    try{$recent=max(0,(int)$lookup());}
    catch(Throwable $error){return ['allowed'=>false,'recent'=>0,'status'=>429,'code'=>'ai_rate_limit_unavailable','errorClass'=>$error::class];}
    return $recent<$limit
        ? ['allowed'=>true,'recent'=>$recent,'status'=>200,'code'=>'','errorClass'=>'']
        : ['allowed'=>false,'recent'=>$recent,'status'=>429,'code'=>'ai_rate_limited','errorClass'=>''];
}

function agent_sanitize(mixed $value, int $depth = 0): mixed
{
    if ($depth > 6) return '[TRUNCATED]';
    if (is_string($value)) return agent_redact_string($value);
    if (is_int($value) || is_float($value) || is_bool($value) || $value === null) return $value;
    if (!is_array($value)) return '[UNSUPPORTED]';
    $result = [];
    $count = 0;
    foreach ($value as $key => $item) {
        if (++$count > 120) {
            $result['_truncated'] = true;
            break;
        }
        $cleanKey = mb_substr((string)$key, 0, 120);
        if (preg_match('/password|passcode|secret|token|csrf|cookie|authorization|api.?key|session|sin|social.?insurance|bank.?number|account.?number/i', $cleanKey)) {
            $result[$cleanKey] = '[REDACTED]';
            continue;
        }
        $result[$cleanKey] = agent_sanitize($item, $depth + 1);
    }
    return $result;
}


function record_ai_agent_run(string $id, string $companyId, string $userId, string $model, int $inputCount, int $outputCount, string $status, ?string $errorCode): void
{
    if (!tegh_connected_release_enabled()) return;
    // AI telemetry is optional operational metadata. A missing additive AI table
    // must never prevent read-only guidance from working on an upgraded company.
    if (!schema_table_exists('ai_runs')) return;
    try {
        db()->prepare("INSERT INTO ai_runs (id, company_id, user_id, model, purpose, input_count, output_count, status, error_code) VALUES (?, ?, ?, ?, 'user_guidance', ?, ?, ?, ?)")
            ->execute([$id, $companyId, $userId, mb_substr($model, 0, 100), $inputCount, $outputCount, $status, $errorCode]);
    } catch (Throwable $error) {
        error_log('Tegh AI telemetry skipped request='.(function_exists('request_id')?request_id():'unknown').' '.$error::class.': '.$error->getMessage());
    }
}

function agent_ai_state(array $user,array $company): array
{
    $configured = tegh_connected_release_enabled() && tegh_ai_provider_configured();
    $connected = $configured && function_exists('tegh_connected_enabled') && tegh_connected_enabled($user,$company);
    return [
        'mode' => $connected ? 'connected_with_native_fallback' : 'native',
        'label' => 'Tegh AI',
        'detail' => $connected
            ? 'Connected Intelligence is enabled for this company and may add grounded language help. Native Intelligence remains the accounting authority and fallback.'
            : ($configured
                ? 'Native Intelligence is active. Connected Intelligence is available to a company administrator but is currently off.'
                : 'Native Intelligence is active. No external AI service is required or configured.'),
        'verified' => true,
    ];
}

/**
 * Original Tegh accounting reference notes. These are concise product-authored
 * summaries informed by the licensed accounting reference supplied by the
 * product owner; the copyrighted publication itself is never bundled or
 * redistributed with Tegh.
 */
function agent_accounting_reference_context(string $question): array
{
    $q = mb_strtolower($question);
    $topics = [];
    if (preg_match('/journal|general ledger|\bgl\b|trial balance|accounting cycle|posting|source document|adjusting entr|closing entr/', $q)) {
        $topics['accounting_cycle'] = 'Use source evidence to identify and measure the transaction, prepare a balanced journal entry, post it to the General Ledger, review the trial balance, record required period-end adjustments, then prepare reports. A journal should carry a date, explanation and traceable reference.';
    }
    if (preg_match('/debit|credit|chart of accounts|account code|normal balance/', $q)) {
        $topics['debits_credits'] = 'Every journal must balance total debits and credits. The chart of accounts should use clear unique account names and codes, normally organized by assets, liabilities, equity, income and expenses. Control accounts should be changed through their source subledger rather than by an ad-hoc journal.';
    }
    if (preg_match('/accrual|prepaid|deferred|adjust|earned|incurred|cut.?off/', $q)) {
        $topics['accrual'] = 'Accrual accounting records economic events in the period in which they occur, not merely when cash moves. Period-end review commonly considers prepayments, depreciation/amortization, deferred revenue, accrued revenue and accrued expenses.';
    }
    if (preg_match('/foreign curr|exchange rate|\bfx\b|usd|eur|gbp|functional currency|spot rate/', $q)) {
        $topics['foreign_currency'] = 'For a Canadian-dollar reporting ledger, record the source document in its transaction currency but translate the GL effect to CAD using the company-approved rate for the transaction date. Monetary receivables/payables may require later remeasurement and an exchange gain or loss; historical-cost non-monetary items generally keep the historical transaction rate until derecognition.';
    }
    if (preg_match('/financial statement|balance sheet|income statement|cash flow|retained earnings|reporting/', $q)) {
        $topics['financial_reporting'] = 'Financial statements communicate resources, obligations, performance, cash flows and changes in equity. Reports should be prepared from the adjusted GL/trial balance and should preserve traceability back to source transactions.';
    }
    if (preg_match('/material|judg|estimate|recognition|measurement|ifrs|aspe|standard|policy/', $q)) {
        $topics['professional_judgment'] = 'Accounting standards are principle-based in many areas. Apply the specific applicable standard first, then related guidance and the conceptual framework. Significant estimates, recognition and measurement decisions require professional judgment and should not be automated from incomplete facts.';
    }
    if (preg_match('/bookkeep|accounting software|source document|invoice|bill|receipt|bank statement/', $q)) {
        $topics['software_controls'] = 'Enter a transaction once in the appropriate source module, preserve the source document or audit trail, and let the software create the balanced GL effect. Use journals for genuine GL adjustments rather than bypassing receivable, payable, banking or payroll subledgers.';
    }
    if (preg_match('/revenue recogn|performance obligation|contract with customer|sales return|deferred revenue/', $q)) {
        $topics['revenue'] = 'Revenue questions depend on the company reporting framework and the substance of the customer arrangement. Confirm what was promised, when control or the earning activity occurs, the consideration, collectability and any variable or deferred amounts before recommending an entry. Do not accelerate revenue solely because an invoice or cash receipt exists.';
    }
    if (preg_match('/inventory|cost of goods|\bcogs\b|net realizable|write.?down|fifo|weighted average/', $q)) {
        $topics['inventory'] = 'Inventory accounting should preserve the link between quantities, acquisition/production cost and the related cost of sales. Measurement, cost formulas and write-down/reversal rules depend on the reporting framework and facts. Tegh should not infer an inventory valuation entry without quantity/cost evidence and the applicable policy.';
    }
    if (preg_match('/property plant|\bppe\b|equipment|capital asset|fixed asset|depreciat|amorti[sz]ation|impair/', $q)) {
        $topics['ppe'] = 'For property, plant and equipment, distinguish expenditures that create or improve a future economic resource from repairs or period costs. Record the asset at an appropriate recognized cost, then allocate depreciable cost systematically over its useful life and assess impairment or disposal when relevant. Framework-specific measurement choices require review.';
    }
    if (preg_match('/lease|right.?of.?use|rou asset|lease liability/', $q)) {
        $topics['leases'] = 'Lease accounting can differ significantly by reporting framework and lease terms. Before preparing an entry, identify the framework, commencement date, payment schedule, options/incentives and discount-rate facts. Tegh may help organize the calculation, but should not post a lease entry from an incomplete contract description.';
    }
    if (preg_match('/income tax|deferred tax|future tax|temporary difference|tax base/', $q)) {
        $topics['income_taxes'] = 'Income-tax accounting separates current tax from future/deferred effects of differences between accounting carrying amounts and tax bases. The recognition and measurement analysis is standards-sensitive and usually needs tax-basis schedules, enacted rates and evidence about recoverability before an entry is prepared.';
    }
    if (preg_match('/cash flow|operating activit|investing activit|financing activit/', $q)) {
        $topics['cash_flows'] = 'Cash-flow reporting classifies actual cash and cash-equivalent movements into operating, investing and financing activities under the applicable framework. Non-cash transactions belong in disclosures or reconciliations rather than being presented as cash flows. Trace classifications back to posted cash-related GL activity.';
    }
    if (preg_match('/receivable|payable|customer balance|vendor balance|subledger|control account/', $q)) {
        $topics['subledgers'] = 'Accounts receivable and accounts payable are control-account systems. Create, settle, adjust or reverse the customer/vendor document in the source subledger so the party balance and GL remain synchronized. Avoid direct control-account journals unless the product has a controlled correction workflow that preserves the subledger link.';
    }
    if (preg_match('/error|correction|reverse|void|duplicate|wrong account|wrong amount/', $q)) {
        $topics['corrections'] = 'A balanced trial balance does not prove the records are error-free. Corrections should identify the original source, preserve the audit trail, use reversal/correction workflows where available, and avoid silently rewriting posted history. Confirm whether the error affects amount, account, period, party, tax or currency before preparing a correcting entry.';
    }
    return $topics;
}

function agent_workspace(array $user, array $company): never
{
    require_method('GET');
    $setup = agent_setup_state((string)$company['id'], $company);
    $aiState = agent_ai_state($user,$company);
    $workflows = agent_workflow_catalog();
    foreach($workflows as &$workflow)$workflow=agent_validate_guidance_actions($workflow,$user,$company);unset($workflow);
    if (empty($setup['capabilities']['payrollView'])) unset($workflows['payroll']);
    json_response([
        'agent' => ['name' => 'Tegh AI', 'version' => SR_ACCOUNTAX_VERSION, 'aiState' => $aiState, 'connectedIntelligence' => function_exists('tegh_connected_state') ? tegh_connected_state($user,$company) : null, 'liveTrackingAvailable' => true],
        'company' => ['id'=>(string)$company['id'],'name'=>(string)$company['name'],'role'=>(string)$company['role'],'moduleMode'=>(string)($company['module_mode']??'both'),'reportingFramework'=>agent_reporting_framework($company)],
        'setup' => $setup,
        'workflows' => $workflows,
    ]);
}

/**
 * Detect a read-only Bank Reconciliation analysis request and resolve every
 * factual candidate from the server-side reconciliation engine before AI sees
 * the context. Client IDs are only selectors; the company/account/date scope is
 * revalidated by operations_reconciliation_suggestions_data().
 */
function agent_reconciliation_analysis(array $user,array $company,string $question,array $context,array $setup): ?array
{
    $page=is_array($context['page']??null)?$context['page']:[];
    $recon=is_array($page['reconciliation']??null)?$page['reconciliation']:[];
    $screen=strtolower((string)($page['screen']??$page['pageId']??''));
    $readQuestion=(bool)preg_match('/\b(?:reconcil|match|bank\s+statement|book\s+side|books\s+side|timing\s+difference|unmatched)\b/i',$question);
    $contextualQuestion=in_array($screen,['bank-reconciliation','bank_reconciliation'],true)
        && preg_match('/\b(?:why|difference|these|those|selected|current|this|unmatched|match)\b/i',$question)===1;
    if(!$readQuestion&&!$contextualQuestion)return null;
    $mutation=(bool)preg_match('/\b(?:reconcile|finalize|post|delete|void|reverse)\b/i',$question)
        && !(bool)preg_match('/\b(?:do not|don\'t|without)\s+(?:reconcile|finalize|post|delete|void|reverse)\b/i',$question);
    if($mutation)return null; // mutation firewall continues through the normal command plane.
    $bankId=trim((string)($recon['bankAccountId']??''));
    if($bankId==='')return null;
    $start=safe_date($recon['start']??date('Y-m-01'),'From date');
    $end=safe_date($recon['end']??canadian_today(),'To date');
    $bankIds=$recon['selectedBankTransactionIds']??[];$bookIds=$recon['selectedJournalEntryIds']??[];
    foreach([$bankIds,$bookIds] as $ids){if(!is_array($ids)||!array_is_list($ids)||count($ids)>100)fail('Select at most 100 rows for one analysis.',422,'reconciliation_selection_invalid');foreach($ids as $id)if(!is_string($id)||trim($id)===''||strlen($id)>64)fail('A selected record is invalid.',422,'reconciliation_selection_invalid');if(count(array_unique($ids,SORT_STRING))!==count($ids))fail('Each selected row must appear only once.',422,'reconciliation_selection_invalid');}
    if($bankIds){require_company_permission($company,'banking.view');tegh_command_validate_bank_selection($company,['accountId'=>$bankId,'periodStart'=>$start,'periodEnd'=>$end,'bankTransactionIds'=>$bankIds]);}
    if($bookIds){$workspace=operations_reconciliation_workspace_data($company,$bankId,$start,$end);$eligible=array_map(static fn(array $row):array=>['id'=>(string)$row['journalEntryId']],(array)$workspace['bookSide']);tegh_command_assert_selection_rows($bookIds,$eligible);}
    $analysis=operations_reconciliation_suggestions_data($company,$bankId,$start,$end,$bankIds,$bookIds);
    $analysis['proposals']=array_slice((array)$analysis['proposals'],0,50);
    $analysis['unmatchedBank']=array_slice((array)$analysis['unmatchedBank'],0,80);
    $analysis['unmatchedBooks']=array_slice((array)$analysis['unmatchedBooks'],0,80);
    $exact=count(array_filter($analysis['proposals'],static fn(array $p):bool=>($p['kind']??'')==='exact_source'));
    $grouped=count(array_filter($analysis['proposals'],static fn(array $p):bool=>($p['kind']??'')==='group_total'));
    $timing=count(array_filter($analysis['proposals'],static fn(array $p):bool=>(int)($p['dateDifferenceDays']??0)>0));
    $facts=[
        'financialAccount'=>(string)($analysis['account']['name']??''),
        'period'=>['from'=>$start,'to'=>$end],
        'selectedBankCount'=>count($bankIds),'selectedBookCount'=>count($bookIds),
        'proposalCount'=>count($analysis['proposals']),'exactSourceCount'=>$exact,'groupedCount'=>$grouped,'timingDifferenceCount'=>$timing,
        'unmatchedBankCount'=>count($analysis['unmatchedBank']),'unmatchedBookCount'=>count($analysis['unmatchedBooks']),
        'proposals'=>array_map(static fn(array $p):array=>[
            'kind'=>$p['kind'],'score'=>$p['score'],'reason'=>$p['reason'],'dateDifferenceDays'=>$p['dateDifferenceDays'],
            'bankTotalCents'=>$p['bankTotalCents'],'bookTotalCents'=>$p['bookTotalCents'],'differenceCents'=>$p['differenceCents'],
            'bankDescriptions'=>array_values(array_map(static fn(array $r):string=>(string)$r['description'],array_slice((array)$p['bankRows'],0,5))),
            'bookDescriptions'=>array_values(array_map(static fn(array $r):string=>(string)$r['description'],array_slice((array)$p['bookRows'],0,5))),
        ],array_slice($analysis['proposals'],0,20)),
    ];
    $aiContext=$context;
    $aiContext['serverReconciliationFacts']=$facts;
    $ai=agent_ai_answer($user,$company,$question."\n\nUse only serverReconciliationFacts for Bank ↔ Books candidates. Do not reconcile, post, create an adjustment, or invent a match.",$setup,$aiContext);
    $connected=(string)($ai['mode']??'')==='connected';
    $deterministicSummary='For '.($analysis['account']['name']??'this financial account').' from '.$start.' to '.$end.', Tegh found '.count($analysis['proposals']).' deterministic match proposal'.(count($analysis['proposals'])===1?'':'s').', including '.$exact.' exact source match'.($exact===1?'':'es').'. '.count($analysis['unmatchedBank']).' bank item'.(count($analysis['unmatchedBank'])===1?' remains':'s remain').' unresolved and '.count($analysis['unmatchedBooks']).' book entr'.(count($analysis['unmatchedBooks'])===1?'y remains':'ies remain').' unresolved.';
    if($timing>0)$deterministicSummary.=' '.$timing.' proposal'.($timing===1?' has':'s have').' a date/timing difference.';
    $answer=$connected?trim($deterministicSummary.' '.(string)($ai['answer']??'')):$deterministicSummary.' Review the bank and book records below. A match score ranks evidence; it is not permission to post.';
    $analysis['analysisSource']=$connected?'connected':'deterministic';
    return [
        'mode'=>$connected?'connected':'deterministic',
        'answer'=>$answer,
        'recommendedWorkflow'=>'first_time_bank',
        'steps'=>[],
        'caution'=>'Read-only analysis only. Ask Tegh did not post, reconcile, finalize, delete, void, reverse, change a category, or create an accounting adjustment.',
        'reconciliationAnalysis'=>$analysis,
        'analysisSource'=>$connected?'connected':'deterministic',
        'model'=>(string)($ai['model']??($connected?'analysis':'deterministic')),
        'nextAction'=>company_role_can((string)$company['role'],'banking.reconcile')?['label'=>'Review matches','actionId'=>'nav.reconciliation','actionKey'=>'nav.reconciliation','navigation'=>'bank-reconciliation','mode'=>'human_commit_only','parameters'=>['accountId'=>$bankId,'periodStart'=>$start,'periodEnd'=>$end,'bankTransactionIds'=>$bankIds],'message'=>'Review the proposed matches in the reconciliation workspace. Confirm any changes separately.']:null,
        'performance'=>is_array($ai['performance']??null)?$ai['performance']:[],
    ];
}

function agent_ask(array $user, array $company): never
{
    require_method('POST'); require_csrf();
    $started=microtime(true);$input = request_json();
    $question = clean_text($input['question'] ?? '', 'Question', 1200);
    $context = is_array($input['context'] ?? null) ? agent_sanitize($input['context']) : [];
    $setup = agent_setup_state((string)$company['id'], $company);$contextMs=(int)round((microtime(true)-$started)*1000);
    $knowledge=agent_retrieve_knowledge($question,agent_reporting_framework($company),4);$knowledgeMs=(int)($knowledge['retrievalMs']??0);
    $answer=agent_reconciliation_analysis($user,$company,$question,is_array($context)?$context:[],$setup);
    if($answer===null)$answer = agent_ai_answer($user, $company, $question, $setup, is_array($context) ? $context : []);
    $answer=agent_validate_guidance_actions($answer,$user,$company,(string)($context['page']['bookkeepingMode']??'')==='guided'?'guided':'full');
    if (($knowledge['sources']??[])!==[]) $answer['sources']=$knowledge['sources'];
    $answer['reportingFramework']=agent_reporting_framework($company);
    if ($answer['reportingFramework']==='not_set' && agent_policy_question($question)) $answer['frameworkPrompt']='Confirm the company Financial Reporting Framework in Company Details before relying on a framework-specific conclusion.';
    $existingPerf=is_array($answer['performance']??null)?$answer['performance']:[];
    $answer['performance']=$existingPerf+['contextMs'=>$contextMs,'knowledgeMs'=>$knowledgeMs,'modelMs'=>(int)($existingPerf['modelMs']??0),'totalMs'=>(int)round((microtime(true)-$started)*1000)];
    audit_event($user, (string)$company['id'], 'ai_agent.guidance_requested', 'ai_agent', new_id('guide'), [
        'mode'=>$answer['mode']??'guided','recommendedWorkflow'=>$answer['recommendedWorkflow']??null,
        'knowledgeManifestVersion'=>(string)($knowledge['manifestVersion']??'none'),
        'knowledgeSourceIds'=>array_values(array_filter(array_map(static fn(array $source): string => (string)($source['id']??''),(array)($answer['sources']??[])))),
        'knowledgeSourceCount'=>count((array)($answer['sources']??[])),
    ]);
    json_response(['guidance' => $answer]);
}

function agent_workflow_progress(array $user, array $company): never
{
    require_method('POST');require_csrf();
    $input=request_json();$catalog=agent_workflow_catalog();$key=(string)($input['workflowKey']??'');
    if ($key === 'payroll' && !company_role_can((string)($company['role'] ?? ''), 'payroll.view')) fail('Payroll guidance is not available to your current company role.',403,'permission_denied');
    if(!isset($catalog[$key]))fail('Choose a valid guidance workflow.');
    $step=max(0,min(count($catalog[$key]['steps'])-1,(int)($input['currentStep']??0)));$status=(string)($input['status']??'active');
    if(!in_array($status,['active','completed','abandoned'],true))fail('Choose a valid workflow status.');
    $sessionId=trim((string)($input['sessionId']??''));
    if($sessionId===''){$sessionId=new_id('guidance');db()->prepare('INSERT INTO ai_agent_workflow_sessions (id,company_id,user_id,workflow_key,current_step,total_steps,status,context_json,completed_at) VALUES (?,?,?,?,?,?,?,?,?)')->execute([$sessionId,$company['id'],$user['id'],$key,$step,count($catalog[$key]['steps']),$status,'{}',$status==='completed'?gmdate('Y-m-d H:i:s'):null]);}
    else{$stmt=db()->prepare('UPDATE ai_agent_workflow_sessions SET current_step=?,status=?,completed_at=? WHERE id=? AND company_id=? AND user_id=?');$stmt->execute([$step,$status,$status==='completed'?gmdate('Y-m-d H:i:s'):null,$sessionId,$company['id'],$user['id']]);if($stmt->rowCount()!==1){$check=db()->prepare('SELECT COUNT(*) FROM ai_agent_workflow_sessions WHERE id=? AND company_id=? AND user_id=?');$check->execute([$sessionId,$company['id'],$user['id']]);if((int)$check->fetchColumn()!==1)fail('Guidance session not found.',404,'guidance_session_not_found');}}
    json_response(['session'=>['id'=>$sessionId,'workflowKey'=>$key,'currentStep'=>$step,'status'=>$status]]);
}

function agent_telemetry(array $user,array $company): never
{
    $companyId=(string)$company['id'];
    if(request_method()==='GET'){
        if(platform_role_for_user((string)$user['id'])!=='platform_owner'){
            fail('Detailed browser diagnostics are restricted to the Tegh platform owner.',403,'platform_owner_required');
        }
        $stmt=db()->prepare('SELECT id,kind,route,method,status,code,message,request_id,duration_ms,page_path,occurred_at,created_at
            FROM client_error_events WHERE company_id=? ORDER BY occurred_at DESC,created_at DESC LIMIT 60');
        $stmt->execute([$companyId]);
        json_response(['events'=>array_map(static fn(array $row):array=>[
            'id'=>(string)$row['id'],'kind'=>(string)$row['kind'],'route'=>$row['route'],
            'method'=>$row['method'],'status'=>$row['status']===null?null:(int)$row['status'],
            'code'=>$row['code'],'message'=>(string)$row['message'],'requestId'=>$row['request_id'],
            'durationMs'=>$row['duration_ms']===null?null:(int)$row['duration_ms'],
            'pagePath'=>$row['page_path'],'occurredAt'=>(string)$row['occurred_at'],
        ],$stmt->fetchAll()),'monitoring'=>true,'checkedAt'=>gmdate('c')]);
    }
    require_method('POST');require_csrf();$input=request_json();$events=$input['events']??[];
    if(!is_array($events)||count($events)>20)fail('Send no more than 20 live error events at a time.');
    $rate=db()->prepare('SELECT COUNT(*) FROM client_error_events WHERE user_id=? AND created_at>=UTC_TIMESTAMP()-INTERVAL 1 HOUR');
    $rate->execute([$user['id']]);if((int)$rate->fetchColumn()>=300)fail('Live error tracking is temporarily rate limited.',429,'telemetry_rate_limited');
    $insert=db()->prepare('INSERT INTO client_error_events (id,company_id,user_id,kind,route,method,status,code,message,request_id,duration_ms,page_path,occurred_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)');
    $saved=0;
    foreach($events as $event){
        if(!is_array($event))continue;
        $message=trim(agent_redact_string((string)($event['message']??''),1000));if($message==='')continue;
        $kind=mb_substr(preg_replace('/[^a-z0-9_-]/i','',(string)($event['kind']??'client_error'))?:'client_error',0,40);
        $route=mb_substr(agent_redact_string((string)($event['route']??''),180),0,180)?:null;
        $method=strtoupper(mb_substr((string)($event['method']??''),0,12))?:null;
        $status=isset($event['status'])?max(0,min(999,(int)$event['status'])):null;
        $code=mb_substr(agent_redact_string((string)($event['code']??''),100),0,100)?:null;
        $requestId=mb_substr(agent_redact_string((string)($event['requestId']??''),100),0,100)?:null;
        $duration=isset($event['durationMs'])?max(0,min(3600000,(int)$event['durationMs'])):null;
        $page=mb_substr(agent_redact_string((string)($event['pagePath']??''),500),0,500)?:null;
        $occurred=gmdate('Y-m-d H:i:s');
        if(!empty($event['occurredAt'])){
            try{$occurred=(new DateTimeImmutable((string)$event['occurredAt']))->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');}catch(Throwable){}
        }
        $insert->execute([new_id('clientevent'),$companyId,$user['id'],$kind,$route,$method,$status,$code,$message,$requestId,$duration,$page,$occurred]);$saved++;
    }
    json_response(['saved'=>$saved,'monitoring'=>true,'checkedAt'=>gmdate('c')],201);
}




function handle_ai_agent(string $action): never
{
    $user=require_user();$company=require_company($user);
    match($action){
        'workspace'=>agent_workspace($user,$company),
        'ask'=>agent_ask($user,$company),
        'incidents'=>request_method()==='POST'?agent_incident_create($user,$company):agent_incidents($user,$company),
        'incident-status'=>agent_incident_update($user,$company),
        'workflow'=>agent_workflow_progress($user,$company),
        'telemetry'=>agent_telemetry($user,$company),
        'journal-compose'=>agent_journal_compose($user,$company),
        'posting-options'=>agent_posting_options($user,$company),
        'posting-preview'=>agent_posting_preview($user,$company),
        'posting-authorize'=>agent_posting_authorize($user,$company),
        'action-registry'=>tegh_agent_registry_endpoint($user,$company),
        'command'=>tegh_agent_command($user,$company),
        'result-set'=>tegh_agent_result_endpoint($user,$company),
        'file-task-complete'=>tegh_agent_file_task_complete($user,$company),
        'learned-rules'=>tegh_ai_learning_rules_endpoint($user,$company),
        'learning-feedback'=>tegh_ai_feedback_endpoint($user,$company),
        'learning-dashboard'=>tegh_ai_learning_dashboard_endpoint($user,$company),
        'learning-signal'=>tegh_ai_learning_signal_endpoint($user,$company),
        'improvements'=>tegh_ai_improvements_endpoint($user,$company),
        'memory'=>tegh_human_memory_endpoint($user,$company),
        'conversations'=>tegh_human_conversation_endpoint($user,$company),
        'plans'=>tegh_human_plan_endpoint($user,$company),
        'operation-status'=>tegh_human_operation_endpoint($user,$company),
        'connected-intelligence'=>tegh_connected_endpoint($user,$company),
        'native-intelligence'=>tegh_native_endpoint($user,$company),
        'interface-preferences'=>agent_interface_preference_endpoint($user,$company),
        default=>fail('Tegh AI route not found.',404,'route_not_found'),
    };
}
