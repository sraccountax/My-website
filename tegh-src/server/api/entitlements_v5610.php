<?php
declare(strict_types=1);
require_once __DIR__ . '/entitlements_schema40_v5610.php'; // Stage B split
require_once __DIR__ . '/entitlements_platform_v5610.php'; // Stage B split

/**
 * Tegh Schema 40 feature catalogue and authoritative entitlement service.
 *
 * The stable feature keys in this file are deliberately independent of plan
 * names and prices. Existing account_plan/module_mode values are exposed only
 * as compatibility evidence; neither value grants authorization.
 */

const TEGH_ENTITLEMENT_MODE_SHADOW = 'shadow';
const TEGH_ENTITLEMENT_MODE_ENFORCED = 'enforced';

/** @return array<string,array<string,mixed>> */
function tegh_feature_seed_catalog(): array
{
    return [
        'core.authentication'=>['Authentication & Security','Secure sign-in, sessions and account protection.','capability','account','enabled',false,false,10],
        'core.accounting'=>['Core Accounting','Company books, source documents, ledgers and financial statements.','module','company','enabled',false,false,20],
        'ui.navigation'=>['Navigation Preferences','Top/side navigation and keyboard navigation preferences.','ui_option','company_user','enabled',false,false,30],
        'ui.accessibility'=>['Accessibility Settings','Text size, reflow, reduced motion and accessible interaction settings.','ui_option','company_user','enabled',false,false,40],
        'ui.accounting_mode'=>['Accounting Presentation Mode','Guided or Full Accounting presentation preference.','ui_option','company_user','enabled',false,false,50],
        'audit.basic'=>['Audit & Data Protection','Basic audit history and data-protection controls.','capability','company','enabled',false,false,60],
        'banking.manual_reconciliation'=>['Manual Reconciliation','Manual bank review, matching and statement reconciliation.','capability','company','enabled',false,false,70],
        'tegh.ask.base'=>['Ask Tegh','Provider-optional help and deterministic accounting guidance.','capability','company','enabled',false,false,80],
        'module.payroll'=>['Payroll','Employee records, draft Pay Runs, verification and controlled posting.','module','company','disabled',true,false,200],
        'module.document_intake'=>['Document Intake / OCR','Private document intake and browser-local/native extraction.','module','company','disabled',true,true,210],
        'module.collections'=>['Collections','Collection monitoring, drafts and delivery review.','module','company','disabled',true,true,220],
        'module.financial_analysis'=>['Financial Analysis','Deterministic forecasts, scenarios and management analysis.','module','company','disabled',true,true,230],
        'tegh.ai.advanced'=>['Tegh AI Advanced','Optional provider-backed advanced assistance with deterministic fallbacks.','capability','company','disabled',true,true,240],
        'tegh.command_centre'=>['Tegh Command Centre','Structured commands, pins, history and prepared-work queue.','capability','company','disabled',true,true,250],
        'banking.reconciliation.advanced'=>['Advanced Reconciliation Suggestions','Deterministic advanced proposal analysis and evidence.','capability','company','disabled',true,true,260],
        'banking.reconciliation.bulk_match'=>['Bulk Matching','Review and confirm multiple eligible matches together.','capability','company','disabled',true,true,270],
        'banking.reconciliation.match_post'=>['Authorized Match & Post','One-review, one-confirm atomic bank Match or Post & Match.','capability','company','disabled',true,true,280],
    ];
}

/** @return array<int,array{0:string,1:string,2:string}> */
function tegh_feature_seed_dependencies(): array
{
    return [
        ['module.payroll','core.accounting','requires'],
        ['module.document_intake','core.accounting','requires'],
        ['module.collections','core.accounting','requires'],
        ['module.financial_analysis','core.accounting','requires'],
        ['tegh.ai.advanced','tegh.ask.base','requires'],
        ['tegh.command_centre','tegh.ask.base','requires'],
        ['banking.reconciliation.advanced','banking.manual_reconciliation','requires'],
        ['banking.reconciliation.bulk_match','banking.reconciliation.advanced','requires'],
        ['banking.reconciliation.match_post','banking.reconciliation.advanced','requires'],
    ];
}

/** @return array<int,string> */
function tegh_feature_dependency_cycle(): array
{
    if(!schema_table_exists('feature_dependencies'))return [];
    $graph=[];
    foreach(db()->query("SELECT feature_key,related_feature_key FROM feature_dependencies WHERE relation_type='requires'")->fetchAll() as $row)$graph[(string)$row['feature_key']][]=(string)$row['related_feature_key'];
    $visiting=[];$visited=[];$path=[];
    $walk=function(string $node)use(&$walk,&$graph,&$visiting,&$visited,&$path):array{
        if(isset($visiting[$node])){$offset=array_search($node,$path,true);return array_merge(array_slice($path,$offset===false?0:$offset),[$node]);}
        if(isset($visited[$node]))return [];
        $visiting[$node]=true;$path[]=$node;
        foreach($graph[$node]??[] as $next){$cycle=$walk($next);if($cycle!==[])return $cycle;}
        array_pop($path);unset($visiting[$node]);$visited[$node]=true;return [];
    };
    foreach(array_keys($graph) as $node){$cycle=$walk($node);if($cycle!==[])return $cycle;}
    return [];
}

function tegh_feature_seed(): void
{
    $stmt=db()->prepare("INSERT INTO feature_catalog
      (feature_key,display_name,description,kind,permitted_scope,default_decision,operational_state,billable,metered,display_order,metadata_json)
      VALUES (?,?,?,?,?,?,'active',?,?,?,'{}')
      ON DUPLICATE KEY UPDATE display_name=VALUES(display_name),description=VALUES(description),kind=VALUES(kind),
        permitted_scope=VALUES(permitted_scope),default_decision=VALUES(default_decision),billable=VALUES(billable),metered=VALUES(metered),display_order=VALUES(display_order)");
    foreach(tegh_feature_seed_catalog() as $key=>[$name,$description,$kind,$scope,$default,$billable,$metered,$order]){
        $stmt->execute([$key,$name,$description,$kind,$scope,$default,$billable?1:0,$metered?1:0,$order]);
    }
    $dependency=db()->prepare('INSERT INTO feature_dependencies (feature_key,related_feature_key,relation_type) VALUES (?,?,?) ON DUPLICATE KEY UPDATE relation_type=VALUES(relation_type)');
    foreach(tegh_feature_seed_dependencies() as [$feature,$related,$relation])$dependency->execute([$feature,$related,$relation]);
    $cycle=tegh_feature_dependency_cycle();if($cycle!==[])throw new RuntimeException('Feature dependency cycle detected: '.implode(' -> ',$cycle));
}

function tegh_entitlement_identity(string $type,?string $accountUserId,?string $companyId,?string $userId): string
{
    return hash('sha256',implode('|',['tegh-entitlement-subject-v1',$type,$accountUserId??'',$companyId??'',$userId??'']));
}

/** @return array<string,mixed> */
function tegh_entitlement_subject(string $type,?string $accountUserId,?string $companyId,?string $userId,string $label=''): array
{
    $valid=($type==='account'&&$accountUserId!==null&&$companyId===null&&$userId===null)
      ||($type==='company'&&$accountUserId===null&&$companyId!==null&&$userId===null)
      ||($type==='company_user'&&$accountUserId===null&&$companyId!==null&&$userId!==null);
    if(!$valid)throw new InvalidArgumentException('Entitlement subject scope is invalid.');
    $identity=tegh_entitlement_identity($type,$accountUserId,$companyId,$userId);
    $stmt=db()->prepare('SELECT * FROM entitlement_subjects WHERE identity_key=? LIMIT 1');$stmt->execute([$identity]);$subject=$stmt->fetch();
    if($subject)return $subject;
    $id=new_id('entsubject');
    db()->prepare('INSERT INTO entitlement_subjects (id,subject_type,account_user_id,company_id,user_id,identity_key,subject_label) VALUES (?,?,?,?,?,?,?)')
      ->execute([$id,$type,$accountUserId,$companyId,$userId,$identity,mb_substr($label,0,240)]);
    db()->prepare('INSERT INTO entitlement_revisions (subject_id,revision) VALUES (?,0)')->execute([$id]);
    $stmt->execute([$identity]);return $stmt->fetch()?:throw new RuntimeException('Entitlement subject was not created.');
}

function tegh_entitlement_current_revision(string $subjectId,bool $lock=false): int
{
    $stmt=db()->prepare('SELECT revision FROM entitlement_revisions WHERE subject_id=?'.($lock?' FOR UPDATE':''));$stmt->execute([$subjectId]);
    $value=$stmt->fetchColumn();if($value===false){db()->prepare('INSERT INTO entitlement_revisions (subject_id,revision) VALUES (?,0)')->execute([$subjectId]);return 0;}
    return (int)$value;
}

/** @return array<string,mixed> */
function tegh_entitlement_set_locked(array $subject,string $featureKey,string $decision,string $source,?array $actor,string $reason,string $operationKey,?string $sourceReference=null,?string $validFrom=null,?string $validUntil=null): array
{
    if(!in_array($decision,['enabled','disabled'],true))throw new InvalidArgumentException('Entitlement decision is invalid.');
    $catalog=db()->prepare('SELECT * FROM feature_catalog WHERE feature_key=? FOR UPDATE');$catalog->execute([$featureKey]);$feature=$catalog->fetch();
    if(!$feature)throw new InvalidArgumentException('Feature key is not registered.');
    $permittedScope=(string)$feature['permitted_scope'];$subjectType=(string)$subject['subject_type'];
    if($permittedScope!==$subjectType&&!($permittedScope==='company'&&$subjectType==='company_user'))throw new InvalidArgumentException('Feature scope is incompatible with the entitlement subject.');
    if(strlen($operationKey)>120)$operationKey=hash('sha256',$operationKey);
    if($operationKey!==''){
        $history=db()->prepare('SELECT subject_id,feature_key,after_json FROM feature_entitlement_history WHERE operation_key=? LIMIT 1');$history->execute([$operationKey]);$priorHistory=$history->fetch();
        if($priorHistory){$after=json_decode((string)$priorHistory['after_json'],true);if(!is_array($after)||(string)$priorHistory['subject_id']!==(string)$subject['id']||(string)$priorHistory['feature_key']!==$featureKey||(string)($after['decision']??'')!==$decision)throw new DomainException('operation_key_conflict');return ['entitlement'=>$after,'revision'=>(int)($after['revision']??0),'idempotentReplay'=>true];}
        $prior=db()->prepare('SELECT * FROM feature_entitlements WHERE operation_key=? LIMIT 1');$prior->execute([$operationKey]);$existing=$prior->fetch();
        if($existing){if((string)$existing['subject_id']!==(string)$subject['id']||(string)$existing['feature_key']!==$featureKey||(string)$existing['decision']!==$decision)throw new DomainException('operation_key_conflict');return ['entitlement'=>$existing,'revision'=>(int)$existing['revision'],'idempotentReplay'=>true];}
    }
    $currentStmt=db()->prepare('SELECT * FROM feature_entitlements WHERE subject_id=? AND feature_key=? FOR UPDATE');$currentStmt->execute([$subject['id'],$featureKey]);$before=$currentStmt->fetch()?:null;
    $currentRevision=tegh_entitlement_current_revision((string)$subject['id'],true);$revision=$currentRevision+1;
    db()->prepare('UPDATE entitlement_revisions SET revision=? WHERE subject_id=?')->execute([$revision,$subject['id']]);
    $id=$before?(string)$before['id']:new_id('entitlement');
    $requestReference=request_id();
    $validFrom=$validFrom??gmdate('Y-m-d H:i:s');
    db()->prepare("INSERT INTO feature_entitlements
      (id,subject_id,feature_key,decision,source,valid_from,valid_until,revision,reason,actor_user_id,request_reference,operation_key)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
      ON DUPLICATE KEY UPDATE decision=VALUES(decision),source=VALUES(source),valid_from=VALUES(valid_from),valid_until=VALUES(valid_until),
        revision=VALUES(revision),reason=VALUES(reason),actor_user_id=VALUES(actor_user_id),request_reference=VALUES(request_reference),operation_key=VALUES(operation_key)")
      ->execute([$id,$subject['id'],$featureKey,$decision,$source,$validFrom,$validUntil,$revision,$reason,$actor['id']??null,$requestReference,$operationKey!==''?$operationKey:null]);
    $after=['id'=>$id,'subjectId'=>(string)$subject['id'],'featureKey'=>$featureKey,'decision'=>$decision,'source'=>$source,'revision'=>$revision,'reason'=>$reason,'validFrom'=>$validFrom,'validUntil'=>$validUntil];
    db()->prepare('INSERT INTO feature_entitlement_history
      (id,entitlement_id,subject_id,feature_key,entitlement_revision,before_json,after_json,actor_user_id,source,request_reference,source_reference,operation_key,reason,ip_hash,user_agent_hash)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')->execute([
        new_id('enthistory'),$id,$subject['id'],$featureKey,$revision,
        json_encode($before?:[],JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR),json_encode($after,JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR),
        $actor['id']??null,$source,$requestReference,$sourceReference,$operationKey!==''?$operationKey:null,$reason,client_ip_hash(),user_agent_hash(),
      ]);
    return ['entitlement'=>$after,'revision'=>$revision,'idempotentReplay'=>false];
}

function tegh_schema40_seed_existing_access(): void
{
    $enabled=['core.accounting','audit.basic','banking.manual_reconciliation','tegh.ask.base','module.payroll','module.document_intake','module.collections','module.financial_analysis'];
    $disabled=['tegh.ai.advanced','tegh.command_centre','banking.reconciliation.advanced','banking.reconciliation.bulk_match','banking.reconciliation.match_post'];
    $ownsTransaction=!db()->inTransaction();if($ownsTransaction)db()->beginTransaction();
    try{
        $companies=db()->query('SELECT id,name FROM companies WHERE active=1 ORDER BY id')->fetchAll();
        foreach($companies as $company){
            $subject=tegh_entitlement_subject('company',null,(string)$company['id'],null,(string)$company['name']);
            foreach(array_merge($enabled,$disabled) as $feature){
                $decision=in_array($feature,$enabled,true)?'enabled':'disabled';
                $key=hash('sha256','schema40-migration|'.$company['id'].'|'.$feature.'|'.$decision);
                tegh_entitlement_set_locked($subject,$feature,$decision,'migration',null,'Schema 40 compatibility migration preserves existing reachability and disables new advanced capabilities.',$key,'schema40-migration');
            }
        }
        if($ownsTransaction)db()->commit();
    }catch(Throwable $error){if($ownsTransaction&&db()->inTransaction())db()->rollBack();throw $error;}
}

/** @return array<string,mixed> */
function tegh_entitlement_shadow_parity(): array
{
    $missing=[];$base=['core.accounting','audit.basic','banking.manual_reconciliation','tegh.ask.base'];$legacyPreserved=['module.payroll','module.document_intake','module.collections','module.financial_analysis'];
    if(schema_table_exists('companies')){
        $stmt=db()->query('SELECT id,name FROM companies WHERE active=1 ORDER BY id');
        foreach($stmt->fetchAll() as $company){
            $subject=tegh_entitlement_subject_existing('company',null,(string)$company['id'],null);if(!$subject){$missing[]=['companyId'=>(string)$company['id'],'featureKey'=>'company_subject'];continue;}
            $migrated=db()->prepare("SELECT 1 FROM feature_entitlements WHERE subject_id=? AND source='migration' LIMIT 1");$migrated->execute([$subject['id']]);$required=$migrated->fetchColumn()?array_merge($base,$legacyPreserved):$base;
            foreach($required as $feature){$q=db()->prepare("SELECT 1 FROM feature_entitlements WHERE subject_id=? AND feature_key=? AND decision='enabled' LIMIT 1");$q->execute([$subject['id'],$feature]);if(!$q->fetchColumn())$missing[]=['companyId'=>(string)$company['id'],'featureKey'=>$feature];}
        }
    }
    return ['passed'=>$missing===[],'mismatches'=>$missing,'legacyModuleModeAuthoritative'=>false,'checkedAt'=>gmdate('c')];
}

function tegh_schema40_set_mode(string $mode): void
{
    if(!in_array($mode,[TEGH_ENTITLEMENT_MODE_SHADOW,TEGH_ENTITLEMENT_MODE_ENFORCED],true))throw new InvalidArgumentException('Entitlement mode is invalid.');
    db()->prepare("INSERT INTO app_meta (meta_key,meta_value) VALUES ('entitlement_mode',?) ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)")->execute([$mode]);
}

function tegh_entitlement_mode(): string
{
    if(!schema_table_exists('app_meta'))return TEGH_ENTITLEMENT_MODE_SHADOW;
    $stmt=db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key='entitlement_mode' LIMIT 1");$stmt->execute();
    $mode=(string)($stmt->fetchColumn()?:TEGH_ENTITLEMENT_MODE_SHADOW);return $mode===TEGH_ENTITLEMENT_MODE_ENFORCED?$mode:TEGH_ENTITLEMENT_MODE_SHADOW;
}

/** @return array<string,mixed>|null */
function tegh_entitlement_subject_existing(string $type,?string $accountUserId,?string $companyId,?string $userId): ?array
{
    if(!schema_table_exists('entitlement_subjects'))return null;
    $identity=tegh_entitlement_identity($type,$accountUserId,$companyId,$userId);
    $stmt=db()->prepare('SELECT * FROM entitlement_subjects WHERE identity_key=? LIMIT 1');$stmt->execute([$identity]);return $stmt->fetch()?:null;
}

/** @return array<string,mixed>|null */
function tegh_entitlement_projection(?array $subject,string $featureKey): ?array
{
    if(!$subject)return null;
    $stmt=db()->prepare("SELECT * FROM feature_entitlements WHERE subject_id=? AND feature_key=?
      AND (valid_from IS NULL OR valid_from<=UTC_TIMESTAMP()) AND (valid_until IS NULL OR valid_until>UTC_TIMESTAMP()) LIMIT 1");
    $stmt->execute([$subject['id'],$featureKey]);return $stmt->fetch()?:null;
}

/** @return array<string,mixed> */
function tegh_resolve_feature(array $user,array $company,string $featureKey,array $trail=[]): array
{
    if(tegh_provider_feature($featureKey)&&!tegh_connected_release_enabled())return ['enabled'=>false,'allowed'=>false,'featureKey'=>$featureKey,'reason'=>'connected_unavailable_in_release','decision'=>'disabled','revision'=>0,'mode'=>TEGH_ENTITLEMENT_MODE_ENFORCED,'dependencies'=>[],'wouldAllow'=>false,'billable'=>false];
    if(!schema_table_exists('feature_catalog'))return ['featureKey'=>$featureKey,'allowed'=>false,'decision'=>'disabled','reason'=>'schema40_unavailable','revision'=>0,'mode'=>TEGH_ENTITLEMENT_MODE_SHADOW,'dependencies'=>[]];
    if(in_array($featureKey,$trail,true))return ['featureKey'=>$featureKey,'allowed'=>false,'decision'=>'disabled','reason'=>'dependency_cycle','revision'=>0,'mode'=>tegh_entitlement_mode(),'dependencies'=>[]];
    $stmt=db()->prepare('SELECT * FROM feature_catalog WHERE feature_key=? LIMIT 1');$stmt->execute([$featureKey]);$feature=$stmt->fetch();
    if(!$feature)return ['featureKey'=>$featureKey,'allowed'=>false,'decision'=>'disabled','reason'=>'unknown_feature','revision'=>0,'mode'=>tegh_entitlement_mode(),'dependencies'=>[]];
    $account=tegh_entitlement_subject_existing('account',(string)$user['id'],null,null);
    $companySubject=tegh_entitlement_subject_existing('company',null,(string)$company['id'],null);
    $companyUser=tegh_entitlement_subject_existing('company_user',null,(string)$company['id'],(string)$user['id']);
    $accountProjection=tegh_entitlement_projection($account,$featureKey);$companyProjection=tegh_entitlement_projection($companySubject,$featureKey);$userProjection=tegh_entitlement_projection($companyUser,$featureKey);
    $decision=(string)$feature['default_decision'];$reason='catalog_default';$scope=(string)$feature['permitted_scope'];
    if($scope==='account'){
        if($accountProjection){$decision=(string)$accountProjection['decision'];$reason=str_starts_with((string)$accountProjection['reason'],'Suspended:')?'account_suspended':'account_projection';}
    }else{
        // The catalogue default is only a fallback, not an account-level
        // denial. An explicit company projection can therefore enable an
        // advanced company feature whose safe default is disabled.
        if($companyProjection){$decision=(string)$companyProjection['decision'];$reason=$decision==='disabled'?(str_starts_with((string)$companyProjection['reason'],'Suspended:')?'company_suspended':'company_deny_precedence'):'company_projection';}
        // A company-user projection may narrow an effective company grant,
        // but can never elevate a disabled company decision.
        if($decision==='enabled'&&$userProjection){$decision=(string)$userProjection['decision'];$reason=$decision==='disabled'?(str_starts_with((string)$userProjection['reason'],'Suspended:')?'company_user_suspended':'company_user_narrowing'):'company_user_projection';}
    }
    if((string)$feature['operational_state']!=='active'){$decision='disabled';$reason='platform_feature_'.(string)$feature['operational_state'];}
    $dependencies=[];
    if($decision==='enabled'){
        $dependencyStmt=db()->prepare("SELECT related_feature_key,relation_type FROM feature_dependencies WHERE feature_key=? ORDER BY relation_type,related_feature_key");$dependencyStmt->execute([$featureKey]);
        foreach($dependencyStmt->fetchAll() as $dependency){
            $related=tegh_resolve_feature($user,$company,(string)$dependency['related_feature_key'],array_merge($trail,[$featureKey]));
            $dependencies[]=['featureKey'=>(string)$dependency['related_feature_key'],'relation'=>(string)$dependency['relation_type'],'allowed'=>(bool)$related['allowed']];
            if(($dependency['relation_type']==='requires'&&!$related['allowed'])||($dependency['relation_type']==='conflicts'&&$related['allowed'])){$decision='disabled';$reason='dependency_not_satisfied';break;}
        }
    }
    $revisions=[];foreach([$account,$companySubject,$companyUser] as $subject)if($subject)$revisions[]=tegh_entitlement_current_revision((string)$subject['id']);
    $mode=tegh_entitlement_mode();$effective=$decision==='enabled';
    return ['featureKey'=>$featureKey,'name'=>(string)$feature['display_name'],'allowed'=>$effective,
        'wouldAllow'=>$effective,'decision'=>$decision,'reason'=>$reason,'revision'=>$revisions?max($revisions):0,'mode'=>$mode,
        'billable'=>(bool)$feature['billable'],'metered'=>(bool)$feature['metered'],'operationalState'=>(string)$feature['operational_state'],'dependencies'=>$dependencies];
}

function tegh_require_feature(array $user,array $company,string $featureKey): array
{
    $resolved=tegh_resolve_feature($user,$company,$featureKey);
    if(!$resolved['allowed'])json_response([
        'error'=>'This feature is unavailable or has been suspended by the Platform Owner.',
        'code'=>'feature_not_entitled',
        'feature'=>['featureKey'=>$featureKey,'name'=>(string)($resolved['name']??$featureKey),'state'=>(string)($resolved['reason']??'disabled')],
        'requestAccess'=>['available'=>false],
        'entitlementRevision'=>(int)($resolved['revision']??0),'requestId'=>request_id(),
    ],403);
    return $resolved;
}

/** @return array<string,string> */
function tegh_route_feature_map(): array
{
    return [
        'payroll'=>'module.payroll','payroll-tax-agent'=>'module.payroll','world-payroll'=>'module.payroll', // R223: the payroll for every country follows the payroll module switch
        'native-agent/documents'=>'module.document_intake','native-agent/collections'=>'module.collections',
        'native-ap-ar/document'=>'module.document_intake','native-ap-ar/vendor-learning'=>'module.document_intake','native-ap-ar/collections'=>'module.collections',
        'financial-analysis'=>'module.financial_analysis','ai/categorize'=>'tegh.ai.advanced','ai-research'=>'tegh.ai.advanced',
        'command-centre'=>'tegh.command_centre','operations/authorized-match-post'=>'banking.reconciliation.match_post',
        'operations/reconciliation-suggestions'=>'banking.reconciliation.advanced',
        'operations/review-payment-suggestions'=>'banking.reconciliation.advanced',
        'operations/reconciliation-match-bulk'=>'banking.reconciliation.bulk_match',
    ];
}

function tegh_feature_for_current_route(): ?string
{
    $route=trim((string)($_GET['route']??''),'/');$best='';$feature=null;
    foreach(tegh_route_feature_map() as $prefix=>$candidate)if(($route===$prefix||str_starts_with($route,$prefix.'/'))&&strlen($prefix)>strlen($best)){$best=$prefix;$feature=$candidate;}
    return $feature;
}

function tegh_disabled_feature_history_read_allowed(): bool
{
    if(!in_array(request_method(),['GET','HEAD'],true))return false;
    $route=trim((string)($_GET['route']??''),'/');
    if(in_array($route,[
        'payroll','payroll/workspace','payroll/remittances','payroll/t4-working-paper',
        'payroll-tax-agent','payroll-tax-agent/overview','payroll-tax-agent/runs',
        'world-payroll/workspace','world-payroll/register', // R223: with payroll suspended, pay runs already recorded stay readable; nothing can be changed or run
        'native-ap-ar','native-ap-ar/overview','native-ap-ar/documents','native-ap-ar/document/file',
        'native-ap-ar/collections','native-ap-ar/collections/templates','native-ap-ar/collections/delivery',
        'financial-analysis/scenarios','financial-analysis/scenario',
    ],true))return true;
    return false;
}

function tegh_enforce_current_route_feature(array $company): void
{
    $feature=tegh_feature_for_current_route();if($feature===null)return;
    // Posted/history records remain readable only through explicit historical
    // routes. New calculations, suggestions and preparation remain gated even
    // when their transport is GET.
    if(tegh_disabled_feature_history_read_allowed())return;
    $user=require_user();tegh_require_feature($user,$company,$feature);
}

function tegh_usage_record(string $companyId,string $featureKey,bool $success,int $units=1): void
{
    if(!schema_table_exists('feature_usage_daily')||$units<0)return;
    $successCount=$success?1:0;$failureCount=$success?0:1;
    db()->prepare('INSERT INTO feature_usage_daily (company_id,feature_key,usage_date,success_count,failure_count,unit_count)
      VALUES (?,?,UTC_DATE(),?,?,?) ON DUPLICATE KEY UPDATE success_count=success_count+VALUES(success_count),failure_count=failure_count+VALUES(failure_count),unit_count=unit_count+VALUES(unit_count)')
      ->execute([$companyId,$featureKey,$successCount,$failureCount,$units]);
}

/** Authoritative company-only resolution for schedulers and zero-write agents. */
function tegh_background_feature_allowed(string $companyId,string $featureKey,array $trail=[]): bool
{
    if(in_array($featureKey,$trail,true)||!schema_table_exists('feature_catalog'))return false;
    $featureStmt=db()->prepare('SELECT default_decision,operational_state FROM feature_catalog WHERE feature_key=? LIMIT 1');$featureStmt->execute([$featureKey]);$feature=$featureStmt->fetch();
    if(!$feature||(string)$feature['operational_state']!=='active')return false;
    $subject=tegh_entitlement_subject_existing('company',null,$companyId,null);$projection=tegh_entitlement_projection($subject,$featureKey);
    $enabled=$projection?(string)$projection['decision']==='enabled':(string)$feature['default_decision']==='enabled';if(!$enabled)return false;
    $dependency=db()->prepare('SELECT related_feature_key,relation_type FROM feature_dependencies WHERE feature_key=? ORDER BY relation_type,related_feature_key');$dependency->execute([$featureKey]);
    foreach($dependency->fetchAll() as $row){$related=tegh_background_feature_allowed($companyId,(string)$row['related_feature_key'],array_merge($trail,[$featureKey]));if(($row['relation_type']==='requires'&&!$related)||($row['relation_type']==='conflicts'&&$related))return false;}
    return true;
}

function tegh_background_feature_for_agent(string $agent): string
{
    return match($agent){
        'reconciliation'=>'banking.reconciliation.advanced',
        'accounts_receivable'=>'module.collections',
        'financial_analyst'=>'module.financial_analysis',
        'payroll_tax'=>'module.payroll',
        default=>'core.accounting',
    };
}

function tegh_entitlement_schema_required(): void
{
    if(current_database_schema_version()<40||!tegh_schema40_status()['ready'])fail('Feature access controls are unavailable until the protected Schema 40 upgrade is complete.',503,'entitlement_schema_unavailable');
}

function tegh_signup_intents_store(string $userId,mixed $rawFeatureKeys): void
{
    if(!is_array($rawFeatureKeys)||$rawFeatureKeys===[])return;
    if(!schema_table_exists('signup_feature_intents')||!schema_table_exists('feature_catalog'))throw new InvalidArgumentException('Optional feature selection is temporarily unavailable while Tegh is being upgraded.');
    $keys=array_values(array_unique(array_filter(array_map(static fn($value):string=>trim((string)$value),$rawFeatureKeys))));if(count($keys)>20)throw new InvalidArgumentException('Choose no more than 20 optional features.');
    $lookup=db()->prepare("SELECT feature_key FROM feature_catalog WHERE feature_key=? AND operational_state='active' AND default_decision='disabled' LIMIT 1");
    $insert=db()->prepare("INSERT INTO signup_feature_intents (id,user_id,feature_key,state,request_reference) VALUES (?,?,?,'pending',?) ON DUPLICATE KEY UPDATE request_reference=VALUES(request_reference)");
    foreach($keys as $key){$lookup->execute([$key]);if(!$lookup->fetchColumn())throw new InvalidArgumentException('A selected optional feature is unavailable.');$insert->execute([new_id('signupintent'),$userId,$key,request_id()]);}
}

function tegh_company_entitlements_initialize(array $user,string $companyId,string $companyName,bool $attachSignupIntent=true): void
{
    if(!schema_table_exists('feature_entitlements')||current_database_schema_version()<40)return;
    tegh_native_package_initialize($companyId,$companyName,$user);
}

/** @return array<int,array<string,mixed>> */
function tegh_feature_catalog_rows(): array
{
    $dependencies=[];foreach(db()->query('SELECT feature_key,related_feature_key,relation_type FROM feature_dependencies ORDER BY feature_key,relation_type,related_feature_key')->fetchAll() as $row)$dependencies[(string)$row['feature_key']][]=['featureKey'=>(string)$row['related_feature_key'],'relation'=>(string)$row['relation_type']];
    return array_map(static fn(array $row):array=>[
        'featureKey'=>(string)$row['feature_key'],'name'=>(string)$row['display_name'],'description'=>(string)$row['description'],
        'kind'=>(string)$row['kind'],'scope'=>(string)$row['permitted_scope'],'defaultDecision'=>(string)$row['default_decision'],
        'operationalState'=>(string)$row['operational_state'],'billable'=>(bool)$row['billable'],'metered'=>(bool)$row['metered'],
        'displayOrder'=>(int)$row['display_order'],'dependencies'=>$dependencies[(string)$row['feature_key']]??[],
    ],db()->query('SELECT * FROM feature_catalog ORDER BY display_order,feature_key')->fetchAll());
}

/** @return array<int,array<string,mixed>> */
function tegh_entitlement_request_rows(string $where='1=1',array $params=[]): array
{
    $stmt=db()->prepare("SELECT r.*,c.name company_name,ru.email requester_email,ru.display_name requester_name,tu.email target_email
      FROM entitlement_requests r LEFT JOIN companies c ON c.id=r.company_id
      JOIN users ru ON ru.id=r.requester_user_id LEFT JOIN users tu ON tu.id=r.target_user_id
      WHERE $where ORDER BY r.created_at DESC LIMIT 250");$stmt->execute($params);$rows=$stmt->fetchAll();
    if(!$rows)return [];$ids=array_column($rows,'id');$ph=implode(',',array_fill(0,count($ids),'?'));$items=[];
    $itemStmt=db()->prepare("SELECT i.*,f.display_name FROM entitlement_request_items i JOIN feature_catalog f ON f.feature_key=i.feature_key WHERE i.request_id IN ($ph) ORDER BY i.request_id,i.item_order");$itemStmt->execute($ids);
    foreach($itemStmt->fetchAll() as $item)$items[(string)$item['request_id']][]=['featureKey'=>(string)$item['feature_key'],'name'=>(string)$item['display_name'],'decision'=>(string)$item['requested_decision']];
    return array_map(static fn(array $row):array=>[
        'id'=>(string)$row['id'],'companyId'=>$row['company_id']!==null?(string)$row['company_id']:null,'companyName'=>(string)($row['company_name']??$row['company_id']??'Deleted company'),
        'requesterUserId'=>(string)$row['requester_user_id'],'requesterName'=>(string)$row['requester_name'],'requesterEmail'=>(string)$row['requester_email'],
        'targetScope'=>(string)$row['target_scope'],'targetUserId'=>$row['target_user_id']!==null?(string)$row['target_user_id']:null,'targetEmail'=>$row['target_email']!==null?(string)$row['target_email']:null,
        'message'=>(string)$row['message'],'state'=>(string)$row['state'],'endorsementState'=>(string)$row['endorsement_state'],
        'decisionReason'=>$row['decision_reason']!==null?(string)$row['decision_reason']:null,'fulfilledRevision'=>$row['fulfilled_revision']!==null?(int)$row['fulfilled_revision']:null,
        'requestReference'=>(string)$row['request_reference'],'createdAt'=>(string)$row['created_at'],'updatedAt'=>(string)$row['updated_at'],'items'=>$items[(string)$row['id']]??[],
    ],$rows);
}

/** @return array<string,mixed> */
function tegh_entitlement_my_payload(array $user,array $company): array
{
    $features=[];foreach(tegh_feature_catalog_rows() as $catalog){$features[]=array_merge($catalog,['effective'=>tegh_resolve_feature($user,$company,(string)$catalog['featureKey'])]);}
    $subjects=[];foreach([
        tegh_entitlement_subject_existing('account',(string)$user['id'],null,null),
        tegh_entitlement_subject_existing('company',null,(string)$company['id'],null),
        tegh_entitlement_subject_existing('company_user',null,(string)$company['id'],(string)$user['id']),
    ] as $subject)if($subject)$subjects[]=(string)$subject['id'];
    $revision=0;foreach($subjects as $id)$revision=max($revision,tegh_entitlement_current_revision($id));
    return ['features'=>$features,'requests'=>tegh_entitlement_request_rows('r.company_id=? AND (r.requester_user_id=? OR r.target_user_id=?)',[(string)$company['id'],(string)$user['id'],(string)$user['id']]),
        'revision'=>$revision,'mode'=>tegh_entitlement_mode(),'legacyCompatibility'=>['moduleMode'=>(string)($company['module_mode']??''),'accountPlan'=>'informational_only']];
}

function tegh_entitlement_request_create(array $user,array $company): never
{
    require_method('POST');require_csrf();$input=request_json();
    $rate=db()->prepare('SELECT COUNT(*) FROM entitlement_requests WHERE requester_user_id=? AND created_at>=UTC_TIMESTAMP()-INTERVAL 1 HOUR');$rate->execute([$user['id']]);
    if((int)$rate->fetchColumn()>=10)fail('Too many access requests were created recently. Try again later.',429,'entitlement_request_rate_limited');
    $scope=(string)($input['scope']??'company_user');if(!in_array($scope,['company','company_user'],true))fail('Access request scope is invalid.',422,'entitlement_scope_invalid');
    $role=(string)$company['role'];$isAdmin=in_array($role,['owner','admin'],true);$targetUserId=$scope==='company_user'?(string)($input['targetUserId']??$user['id']):null;
    if($scope==='company_user'&&!$isAdmin&&!hash_equals((string)$user['id'],$targetUserId))fail('You can request personal access only for yourself.',403,'entitlement_target_forbidden');
    if($scope==='company_user'){$member=db()->prepare("SELECT 1 FROM company_members WHERE company_id=? AND user_id=? AND status='active' LIMIT 1");$member->execute([$company['id'],$targetUserId]);if(!$member->fetchColumn())fail('The selected company user is unavailable.',403,'entitlement_target_forbidden',false);}
    $rawItems=$input['items']??[];if(!is_array($rawItems)||count($rawItems)<1||count($rawItems)>20)fail('Choose between 1 and 20 feature changes.',422,'entitlement_items_invalid');
    $items=[];foreach($rawItems as $index=>$raw){if(!is_array($raw))fail('A feature request item is invalid.',422,'entitlement_item_invalid');$key=(string)($raw['featureKey']??'');$decision=(string)($raw['decision']??'enabled');if(!in_array($decision,['enabled','disabled'],true))fail('A requested feature decision is invalid.',422,'entitlement_decision_invalid');$f=db()->prepare('SELECT permitted_scope,operational_state FROM feature_catalog WHERE feature_key=? LIMIT 1');$f->execute([$key]);$feature=$f->fetch();if(!$feature||$feature['operational_state']==='retired')fail('A requested feature is unavailable.',422,'feature_unavailable');if(!in_array((string)$feature['permitted_scope'],[$scope,'company'],true))fail('A requested feature does not support this scope.',422,'feature_scope_invalid');$items[$key]=['featureKey'=>$key,'decision'=>$decision,'order'=>$index];}
    ksort($items,SORT_STRING);$dedup=hash('sha256',json_encode(['companyId'=>$company['id'],'scope'=>$scope,'targetUserId'=>$targetUserId,'items'=>$items],JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));
    $message=mb_substr(trim((string)($input['message']??'')),0,1000);$endorsement=$scope==='company'&&!$isAdmin?'required':'not_required';$id=new_id('entrequest');
    // Keep the statement separate and explicit: some shared hosts report
    // duplicate-key SQL differently, and equivalent pending requests must be
    // returned rather than multiplied.
    try{
        db()->beginTransaction();
        db()->prepare("INSERT INTO entitlement_requests (id,requester_user_id,company_id,target_scope,target_user_id,message,state,endorsement_state,deduplication_key,pending_dedup_key,request_reference)
          VALUES (?,?,?,?,?,?,'pending',?,?,?,?)")->execute([$id,$user['id'],$company['id'],$scope,$targetUserId,$message,$endorsement,$dedup,$dedup,request_id()]);
        $insert=db()->prepare('INSERT INTO entitlement_request_items (id,request_id,feature_key,requested_decision,item_order) VALUES (?,?,?,?,?)');foreach($items as $item)$insert->execute([new_id('entrequestitem'),$id,$item['featureKey'],$item['decision'],$item['order']]);
        audit_event($user,(string)$company['id'],'entitlement.request_created','entitlement_request',$id,['scope'=>$scope,'featureKeys'=>array_keys($items),'endorsementRequired'=>$endorsement==='required']);
        db()->commit();
    }catch(Throwable $error){if(db()->inTransaction())db()->rollBack();if($error instanceof PDOException&&(string)$error->getCode()==='23000'){$existing=db()->prepare("SELECT id FROM entitlement_requests WHERE pending_dedup_key=? AND state='pending' LIMIT 1");$existing->execute([$dedup]);$existingId=$existing->fetchColumn();if($existingId!==false)json_response(['request'=>tegh_entitlement_request_rows('r.id=?',[(string)$existingId])[0]??null,'idempotentReplay'=>true]);}throw $error;}
    json_response(['request'=>tegh_entitlement_request_rows('r.id=?',[$id])[0]??null],201);
}

function tegh_entitlement_request_cancel(array $user,array $company): never
{
    require_method('POST');require_csrf();$input=request_json();$id=clean_text($input['requestId']??'','Access request',64);
    $idempotent=false;
    try{
        db()->beginTransaction();
        $lock=db()->prepare('SELECT state FROM entitlement_requests WHERE id=? AND company_id=? AND requester_user_id=? FOR UPDATE');$lock->execute([$id,$company['id'],$user['id']]);$state=$lock->fetchColumn();
        if($state===false)throw new DomainException('request_unavailable');
        if($state==='cancelled')$idempotent=true;
        elseif($state!=='pending')throw new DomainException('request_changed');
        else{
            db()->prepare("UPDATE entitlement_requests SET state='cancelled',pending_dedup_key=NULL,updated_at=UTC_TIMESTAMP() WHERE id=?")->execute([$id]);
            audit_event($user,(string)$company['id'],'entitlement.request_cancelled','entitlement_request',$id,[]);
        }
        db()->commit();
    }catch(DomainException $error){if(db()->inTransaction())db()->rollBack();fail('The pending access request is unavailable.',409,'entitlement_request_changed',false);}catch(Throwable $error){if(db()->inTransaction())db()->rollBack();throw $error;}
    json_response(['request'=>tegh_entitlement_request_rows('r.id=?',[$id])[0]??null,'idempotentReplay'=>$idempotent]);
}

function tegh_entitlement_request_endorse(array $user,array $company): never
{
    require_method('POST');require_csrf();require_company_permission($company,'users.manage');$input=request_json();$id=clean_text($input['requestId']??'','Access request',64);$approve=!empty($input['endorse']);
    $newState=$approve?'endorsed':'rejected';$idempotent=false;
    try{
        db()->beginTransaction();
        $lock=db()->prepare('SELECT state,endorsement_state FROM entitlement_requests WHERE id=? AND company_id=? FOR UPDATE');$lock->execute([$id,$company['id']]);$request=$lock->fetch();
        if(!$request||$request['state']!=='pending')throw new DomainException('request_changed');
        if($request['endorsement_state']===$newState)$idempotent=true;
        elseif($request['endorsement_state']!=='required')throw new DomainException('request_changed');
        else{
            db()->prepare('UPDATE entitlement_requests SET endorsement_state=?,endorsed_by=?,updated_at=UTC_TIMESTAMP() WHERE id=?')->execute([$newState,$user['id'],$id]);
            audit_event($user,(string)$company['id'],$approve?'entitlement.request_endorsed':'entitlement.request_endorsement_rejected','entitlement_request',$id,[]);
        }
        db()->commit();
    }catch(DomainException $error){if(db()->inTransaction())db()->rollBack();fail('The access request is no longer awaiting endorsement.',409,'entitlement_request_changed',false);}catch(Throwable $error){if(db()->inTransaction())db()->rollBack();throw $error;}
    json_response(['request'=>tegh_entitlement_request_rows('r.id=?',[$id])[0]??null,'idempotentReplay'=>$idempotent]);
}

function tegh_entitlement_recent_auth_required(): void
{
    $session=session_record();$authenticated=strtotime((string)($session['authenticated_at']??'').' UTC');
    if(!$authenticated||$authenticated<time()-900)fail('Sign in again before changing feature access.',401,'recent_authentication_required',false);
}

function handle_entitlements(string $action): never
{
    tegh_entitlement_schema_required();$user=require_user();
    if(str_starts_with($action,'platform/')){
        admin_require_platform_owner($user);
        if($action==='platform/enforcement-status'){require_method('GET');json_response(tegh_platform_entitlement_enforcement_status());}
        if($action==='platform/enforce')tegh_platform_entitlement_enforce($user);
        if($action==='platform/inbox'){require_method('GET');json_response(['requests'=>tegh_entitlement_request_rows("r.state='pending' AND r.endorsement_state IN ('not_required','endorsed')"),'waitingCompanyRequests'=>tegh_entitlement_request_rows("r.state='pending' AND r.endorsement_state='required'")]);}
        if($action==='platform/users')tegh_platform_registered_users();
        if($action==='platform/user-detail')tegh_platform_registered_user_detail();
        if($action==='platform/impact-preview')tegh_platform_entitlement_impact_preview($user);
        if($action==='platform/matrix'){
            require_method('GET');$search=mb_substr(trim((string)($_GET['q']??'')),0,120);$sql="SELECT c.id,c.name,s.id subject_id,er.revision FROM companies c LEFT JOIN entitlement_subjects s ON s.company_id=c.id AND s.subject_type='company' LEFT JOIN entitlement_revisions er ON er.subject_id=s.id WHERE c.active=1";$params=[];if($search!==''){$sql.=' AND c.name LIKE ?';$params[]='%'.$search.'%';}$sql.=' ORDER BY c.name LIMIT 250';$stmt=db()->prepare($sql);$stmt->execute($params);$companies=[];foreach($stmt->fetchAll() as $row){$entitlements=[];if($row['subject_id']!==null){$e=db()->prepare('SELECT feature_key,decision,source,valid_from,valid_until,revision,reason FROM feature_entitlements WHERE subject_id=? ORDER BY feature_key');$e->execute([$row['subject_id']]);$entitlements=$e->fetchAll();}$companies[]=['id'=>(string)$row['id'],'name'=>(string)$row['name'],'revision'=>(int)($row['revision']??0),'entitlements'=>$entitlements];}json_response(['companies'=>$companies,'catalog'=>tegh_feature_catalog_rows(),'accessPolicy'=>'feature_metadata_only']);
        }
        if($action==='platform/history'){
            require_method('GET');$companyId=clean_text($_GET['companyId']??'','Company',64);$feature=trim((string)($_GET['featureKey']??''));$params=[$companyId];$featureSql='';if($feature!==''){$feature=clean_text($feature,'Feature key',120);$featureSql=' AND h.feature_key=?';$params[]=$feature;}
            $stmt=db()->prepare("SELECT h.id,h.feature_key,h.entitlement_revision,h.before_json,h.after_json,h.source,h.request_reference,h.source_reference,h.reason,h.created_at,u.display_name actor_name,u.email actor_email
              FROM feature_entitlement_history h JOIN entitlement_subjects s ON s.id=h.subject_id LEFT JOIN users u ON u.id=h.actor_user_id
              WHERE s.company_id=?$featureSql ORDER BY h.created_at DESC,h.id DESC LIMIT 500");$stmt->execute($params);$history=[];foreach($stmt->fetchAll() as $row){$history[]=['id'=>(string)$row['id'],'featureKey'=>(string)$row['feature_key'],'revision'=>(int)$row['entitlement_revision'],'before'=>json_decode((string)$row['before_json'],true)?:[],'after'=>json_decode((string)$row['after_json'],true)?:[],'source'=>(string)$row['source'],'requestReference'=>(string)$row['request_reference'],'sourceReference'=>$row['source_reference'],'reason'=>(string)$row['reason'],'actor'=>(string)($row['actor_name']?:$row['actor_email']?:'System'),'createdAt'=>(string)$row['created_at']];}json_response(['history'=>$history,'companyId'=>$companyId]);
        }
        if($action==='platform/company-users'){
            require_method('GET');$companyId=clean_text($_GET['companyId']??'','Company',64);$stmt=db()->prepare("SELECT cm.user_id,cm.role,cm.status,u.display_name,u.email FROM company_members cm JOIN users u ON u.id=cm.user_id WHERE cm.company_id=? ORDER BY cm.status='active' DESC,u.display_name,u.email");$stmt->execute([$companyId]);json_response(['companyId'=>$companyId,'users'=>array_map(static fn(array $row):array=>['userId'=>(string)$row['user_id'],'name'=>(string)$row['display_name'],'email'=>(string)$row['email'],'role'=>(string)$row['role'],'status'=>(string)$row['status']],$stmt->fetchAll()),'bookAccessGranted'=>false]);
        }
        if($action==='platform/apply')tegh_platform_entitlement_apply($user);
        fail('Feature-control route not found.',404,'route_not_found');
    }
    $company=require_company($user);
    if($action===''||$action==='my'){require_method('GET');json_response(tegh_entitlement_my_payload($user,$company));}
    if($action==='request')tegh_entitlement_request_create($user,$company);
    if($action==='cancel')tegh_entitlement_request_cancel($user,$company);
    if($action==='endorse')tegh_entitlement_request_endorse($user,$company);
    if($action==='assign')tegh_company_user_entitlement_assign($user,$company);
    if($action==='assignments'){
        require_method('GET');require_company_permission($company,'users.manage');$members=db()->prepare("SELECT cm.user_id,cm.role,u.display_name,u.email FROM company_members cm JOIN users u ON u.id=cm.user_id WHERE cm.company_id=? AND cm.status='active' AND u.active=1 ORDER BY u.display_name,u.email");$members->execute([$company['id']]);$users=[];
        foreach($members->fetchAll() as $member){$subject=tegh_entitlement_subject_existing('company_user',null,(string)$company['id'],(string)$member['user_id']);$assignments=[];if($subject){$q=db()->prepare('SELECT feature_key,decision,revision,reason,valid_from,valid_until FROM feature_entitlements WHERE subject_id=? ORDER BY feature_key');$q->execute([$subject['id']]);$assignments=$q->fetchAll();}$users[]=['userId'=>(string)$member['user_id'],'name'=>(string)$member['display_name'],'email'=>(string)$member['email'],'role'=>(string)$member['role'],'assignments'=>$assignments];}
        json_response(['users'=>$users,'companyId'=>(string)$company['id']]);
    }
    if($action==='company-requests'){require_method('GET');require_company_permission($company,'users.manage');json_response(['requests'=>tegh_entitlement_request_rows("r.company_id=? AND r.state='pending'",[(string)$company['id']])]);}
    fail('Entitlement route not found.',404,'route_not_found');
}

function handle_public_feature_catalog(): never
{
    require_method('GET');$features=[];
    if(schema_table_exists('feature_catalog')){
        $stmt=db()->query("SELECT feature_key,display_name,description,kind,billable,metered,display_order FROM feature_catalog WHERE operational_state='active' AND permitted_scope='company' AND default_decision='disabled' ORDER BY display_order,feature_key");
        foreach($stmt->fetchAll() as $row)$features[]=['featureKey'=>(string)$row['feature_key'],'name'=>(string)$row['display_name'],'description'=>(string)$row['description'],'kind'=>(string)$row['kind'],'billable'=>(bool)$row['billable'],'metered'=>(bool)$row['metered']];
    }
    json_response(['baseAccountingIncluded'=>true,'advancedSelectionsBecomeRequests'=>true,'features'=>$features]);
}
