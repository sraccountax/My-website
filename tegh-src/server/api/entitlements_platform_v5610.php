<?php
declare(strict_types=1);

// Stage B: Platform owner entitlement administration (enforcement, overrides, registered users, impact preview). Moved unchanged from entitlements_v5610.php, which loads this file.

/** Platform Owner-only checkpoint that follows a separately reviewed shadow period. */
function tegh_platform_entitlement_enforcement_status(): array
{
    return [
        'mode'=>tegh_entitlement_mode(),'schemaReady'=>current_database_schema_version()>=40&&tegh_schema40_status()['ready'],
        'shadowParity'=>tegh_entitlement_shadow_parity(),
        'checkpoints'=>[
            '5400'=>tegh_schema40_meta_value('release_checkpoint_5400'),
            '5410'=>tegh_schema40_meta_value('release_checkpoint_5410'),
            '5420'=>tegh_schema40_meta_value('release_checkpoint_5420'),
            '5500'=>tegh_schema40_meta_value('release_checkpoint_5500'),
        ],
        'advancedFeaturesRemainProjectionControlled'=>true,'bookAccessGranted'=>false,
    ];
}

function tegh_platform_entitlement_enforce(array $user): never
{
    require_method('POST');require_csrf();admin_require_platform_owner($user);tegh_entitlement_recent_auth_required();$input=request_json();
    if(empty($input['compatibilityConfirmed']))fail('Confirm that the protected shadow compatibility matrix was reviewed before enforcement.',409,'entitlement_shadow_review_required',false);
    $reason=mb_substr(trim((string)($input['reason']??'')),0,1000);if(mb_strlen($reason)<12)fail('Record why shadow compatibility is ready for enforcement.',422,'entitlement_reason_required',false);
    if(current_database_schema_version()<40||!tegh_schema40_status()['ready'])fail('Complete and verify Schema 40 before activating enforcement.',409,'entitlement_schema_unavailable',false);
    $parity=tegh_entitlement_shadow_parity();if(!$parity['passed'])fail('Shadow compatibility has unresolved mismatches. Enforcement remains off.',409,'entitlement_shadow_mismatch',false);
    if(tegh_entitlement_mode()===TEGH_ENTITLEMENT_MODE_ENFORCED)json_response(['ok'=>true,'idempotentReplay'=>true,'enforcement'=>tegh_platform_entitlement_enforcement_status()]);
    $lock=(int)db()->query("SELECT GET_LOCK('".TEGH_DATABASE_UPGRADE_LOCK."',2)")->fetchColumn();if($lock!==1)fail('Another Tegh database upgrade or enforcement activation is running.',409,'schema_upgrade_busy',false);
    $steps=[];$response=[];
    try{
        db()->beginTransaction();
        tegh_run_migration_step('schema40.5410.enforcement_gate',static function():void{tegh_schema40_set_mode(TEGH_ENTITLEMENT_MODE_ENFORCED);tegh_schema40_mark_checkpoint('release_checkpoint_5410','activated_after_shadow_review');},static fn():bool=>tegh_entitlement_mode()===TEGH_ENTITLEMENT_MODE_ENFORCED&&tegh_entitlement_shadow_parity()['passed'],$steps);
        tegh_run_migration_step('schema40.5420.command_centre_checkpoint',static fn()=>tegh_schema40_mark_checkpoint('release_checkpoint_5420','available_under_entitlement'),static fn():bool=>tegh_schema40_meta_value('release_checkpoint_5420')==='available_under_entitlement',$steps);
        tegh_run_migration_step('schema40.5500.advanced_reconciliation_checkpoint',static fn()=>tegh_schema40_mark_checkpoint('release_checkpoint_5500','available_under_entitlement'),static fn():bool=>tegh_schema40_meta_value('release_checkpoint_5500')==='available_under_entitlement',$steps);
        tegh_schema40_mark_checkpoint('entitlement_enforcement_reason_hash',hash('sha256',$reason));
        platform_audit_event($user,'platform.entitlement_enforcement_activated','entitlement_mode','schema40',['reason'=>$reason,'shadowParity'=>$parity,'steps'=>$steps,'bookAccessGranted'=>false]);
        db()->commit();$response=['ok'=>true,'idempotentReplay'=>false,'steps'=>$steps,'enforcement'=>tegh_platform_entitlement_enforcement_status()];
    }catch(Throwable $error){if(db()->inTransaction())db()->rollBack();throw $error;}
    finally{try{db()->query("SELECT RELEASE_LOCK('".TEGH_DATABASE_UPGRADE_LOCK."')");}catch(Throwable){}}
    json_response($response);
}

function tegh_subject_feature_enabled(array $subject,string $featureKey): bool
{
    $catalog=db()->prepare('SELECT default_decision,operational_state FROM feature_catalog WHERE feature_key=? LIMIT 1');$catalog->execute([$featureKey]);$feature=$catalog->fetch();if(!$feature||$feature['operational_state']!=='active')return false;
    $projection=tegh_entitlement_projection($subject,$featureKey);return $projection?(string)$projection['decision']==='enabled':(string)$feature['default_decision']==='enabled';
}

/** @return array{requires:array<int,string>,dependants:array<int,string>,conflicts:array<int,string>} */
function tegh_entitlement_dependency_impact(array $subject,string $featureKey,string $decision): array
{
    $requires=[];$dependants=[];$conflicts=[];
    if($decision==='enabled'){
        $stmt=db()->prepare('SELECT related_feature_key,relation_type FROM feature_dependencies WHERE feature_key=?');$stmt->execute([$featureKey]);
        foreach($stmt->fetchAll() as $row){$related=(string)$row['related_feature_key'];if($row['relation_type']==='requires'&&!tegh_subject_feature_enabled($subject,$related))$requires[]=$related;if($row['relation_type']==='conflicts'&&tegh_subject_feature_enabled($subject,$related))$conflicts[]=$related;}
    }else{
        $stmt=db()->prepare("SELECT feature_key FROM feature_dependencies WHERE related_feature_key=? AND relation_type='requires'");$stmt->execute([$featureKey]);
        foreach($stmt->fetchAll() as $row){$dependant=(string)$row['feature_key'];if(tegh_subject_feature_enabled($subject,$dependant))$dependants[]=$dependant;}
    }
    return ['requires'=>array_values(array_unique($requires)),'dependants'=>array_values(array_unique($dependants)),'conflicts'=>array_values(array_unique($conflicts))];
}

/** @return array<int,array<string,mixed>> */
function tegh_entitlement_apply_cascade_locked(array $subject,string $featureKey,string $decision,array $actor,string $reason,string $operationKey,bool $cascade,?string $sourceReference=null,?string $validFrom=null,?string $validUntil=null,array $trail=[]): array
{
    if(in_array($featureKey,$trail,true))throw new DomainException('dependency_cycle');$trail[]=$featureKey;$impact=tegh_entitlement_dependency_impact($subject,$featureKey,$decision);$changes=[];
    if(($impact['requires']||$impact['dependants']||$impact['conflicts'])&&!$cascade)throw new DomainException('cascade_confirmation_required:'.json_encode($impact,JSON_UNESCAPED_SLASHES));
    if($decision==='enabled'){
        foreach($impact['requires'] as $dependency)$changes=array_merge($changes,tegh_entitlement_apply_cascade_locked($subject,$dependency,'enabled',$actor,'Dependency enabled atomically: '.$reason,$operationKey.'|requires|'.$dependency,true,$sourceReference,$validFrom,$validUntil,$trail));
        foreach($impact['conflicts'] as $conflict)$changes=array_merge($changes,tegh_entitlement_apply_cascade_locked($subject,$conflict,'disabled',$actor,'Conflicting feature disabled atomically: '.$reason,$operationKey.'|conflict|'.$conflict,true,$sourceReference,$validFrom,$validUntil,$trail));
    }else foreach($impact['dependants'] as $dependant)$changes=array_merge($changes,tegh_entitlement_apply_cascade_locked($subject,$dependant,'disabled',$actor,'Dependency cascade disabled atomically: '.$reason,$operationKey.'|dependant|'.$dependant,true,$sourceReference,$validFrom,$validUntil,$trail));
    $changes[]=tegh_entitlement_set_locked($subject,$featureKey,$decision,'platform_owner',$actor,$reason,$operationKey.'|'.$featureKey,$sourceReference,$validFrom,$validUntil);return $changes;
}

/** @return array<string,mixed> */
function tegh_entitlement_subject_for_target(string $scope,string $companyId,?string $targetUserId): array
{
    $companyStmt=db()->prepare('SELECT id,name,active FROM companies WHERE id=? LIMIT 1');$companyStmt->execute([$companyId]);$company=$companyStmt->fetch();if(!$company||!(bool)$company['active'])throw new DomainException('target_company_unavailable');
    if($scope==='company')return tegh_entitlement_subject('company',null,$companyId,null,(string)$company['name']);
    if($scope==='company_user'&&$targetUserId!==null){$member=db()->prepare("SELECT u.email FROM company_members cm JOIN users u ON u.id=cm.user_id WHERE cm.company_id=? AND cm.user_id=? AND cm.status='active' LIMIT 1");$member->execute([$companyId,$targetUserId]);$email=$member->fetchColumn();if($email===false)throw new DomainException('target_company_user_unavailable');return tegh_entitlement_subject('company_user',null,$companyId,$targetUserId,(string)$company['name'].' / '.(string)$email);}
    throw new DomainException('target_scope_invalid');
}

function tegh_entitlement_notify_decision(string $companyId,string $requesterId,string $title,string $message,string $uniqueKey): void
{
    platform_notification_create($companyId,$requesterId,'entitlement',$title,$message,'modules-access','info',$uniqueKey,'View Modules & Access');
    $stmt=db()->prepare("SELECT user_id FROM company_members WHERE company_id=? AND role IN ('owner','admin') AND status='active'");$stmt->execute([$companyId]);
    foreach($stmt->fetchAll() as $row)if(!hash_equals($requesterId,(string)$row['user_id']))platform_notification_create($companyId,(string)$row['user_id'],'entitlement',$title,$message,'modules-access','info',$uniqueKey.'-'.(string)$row['user_id'],'View Modules & Access');
}

/** @return array<string,mixed>|null */
function tegh_platform_entitlement_receipt(string $companyId,string $actorUserId,string $operationKey,string $payloadHash): ?array
{
    $stmt=db()->prepare("SELECT payload_hash,status,result_json FROM ai_agent_action_authorizations
      WHERE company_id=? AND user_id=? AND action_type='platform:entitlement' AND operation_key=?
      ORDER BY created_at DESC,id DESC LIMIT 1");
    $stmt->execute([$companyId,$actorUserId,$operationKey]);$row=$stmt->fetch();if(!$row)return null;
    if(!hash_equals((string)$row['payload_hash'],$payloadHash))throw new DomainException('operation_key_conflict');
    $result=json_decode((string)($row['result_json']??''),true);
    if((string)$row['status']!=='completed'||!is_array($result))throw new DomainException('operation_unresolved');
    $result['idempotentReplay']=true;return $result;
}

/** @param array<string,mixed> $payload @param array<string,mixed> $result */
function tegh_platform_entitlement_store_receipt(string $companyId,string $actorUserId,string $operationKey,string $payloadHash,array $payload,array $result): void
{
    db()->prepare("INSERT INTO ai_agent_action_authorizations
      (id,company_id,user_id,action_type,payload_json,payload_hash,status,expires_at,authorized_at,completed_at,operation_key,result_status,result_json)
      VALUES (?,?,?,?,?,?,'completed',DATE_ADD(UTC_TIMESTAMP(),INTERVAL 365 DAY),UTC_TIMESTAMP(),UTC_TIMESTAMP(),?,'completed',?)")
      ->execute([new_id('platformauth'),$companyId,$actorUserId,'platform:entitlement',tegh_json($payload),$payloadHash,$operationKey,tegh_json($result)]);
}

/** @return array<string,mixed> */
function tegh_platform_entitlement_expire_override(array $subject,string $featureKey,array $actor,string $reason,string $operationKey): array
{
    return tegh_entitlement_set_locked($subject,$featureKey,'disabled','platform_owner',$actor,
      'Returned to company inheritance: '.$reason,$operationKey,'platform-owner-inherit','2000-01-01 00:00:00','2000-01-02 00:00:00');
}

function tegh_platform_entitlement_apply(array $user): never
{
    require_method('POST');require_csrf();admin_require_platform_owner($user);tegh_entitlement_recent_auth_required();$input=request_json();$action=(string)($input['action']??'');
    if(!in_array($action,['approve_request','decline_request','override','suspend','restore','enable_company_for_user'],true))fail('Feature-control action is invalid.',422,'entitlement_action_invalid');
    $reason=mb_substr(trim((string)($input['reason']??'')),0,1000);if(mb_strlen($reason)<8)fail('Provide a clear reason of at least 8 characters.',422,'entitlement_reason_required');
    $cascade=!empty($input['cascadeConfirmed']);$operationKey=trim((string)($input['operationKey']??''));
    if(!preg_match('/^[A-Za-z0-9._:-]{8,120}$/',$operationKey))fail('Provide a stable operation key for this feature change.',422,'operation_key_invalid');
    if(strlen($operationKey)>64)$operationKey=hash('sha256',$operationKey);
    $effectiveDate=trim((string)($input['effectiveDate']??''));$validFrom=$effectiveDate!==''?safe_date($effectiveDate,'Effective date').' 00:00:00':gmdate('Y-m-d H:i:s');
    $untilDate=trim((string)($input['validUntil']??''));$validUntil=$untilDate!==''?safe_date($untilDate,'Valid until').' 23:59:59':null;
    if($validUntil!==null&&$validUntil<=$validFrom)fail('Valid until must be after the effective date.',422,'entitlement_validity_invalid');

    $requestId=in_array($action,['approve_request','decline_request'],true)?clean_text($input['requestId']??'','Access request',64):'';
    $companyId=in_array($action,['approve_request','decline_request'],true)?(function()use($requestId):string{$q=db()->prepare('SELECT company_id FROM entitlement_requests WHERE id=? LIMIT 1');$q->execute([$requestId]);$value=$q->fetchColumn();if($value===false)throw new DomainException('request_unavailable');return (string)$value;})():clean_text($input['companyId']??'','Company',64);
    $scope=(string)($input['scope']??'company');$targetUserId=trim((string)($input['targetUserId']??''));$featureKey=trim((string)($input['featureKey']??''));
    $decision=$action==='suspend'?'disabled':($action==='restore'?'enabled':(string)($input['decision']??''));
    $payload=['action'=>$action,'requestId'=>$requestId?:null,'companyId'=>$companyId,'scope'=>$scope,'targetUserId'=>$targetUserId?:null,'featureKey'=>$featureKey?:null,
      'decision'=>$decision?:null,'userDecision'=>(string)($input['userDecision']??''),'reason'=>$reason,'cascadeConfirmed'=>$cascade,
      'expectedCompanyRevision'=>$input['expectedCompanyRevision']??null,'expectedUserRevision'=>$input['expectedUserRevision']??null,
      'effectiveDate'=>$effectiveDate?:null,'validUntil'=>$untilDate?:null];
    $payloadHash=hash('sha256',tegh_json($payload));$lockName='tegh-platform-entitlement:'.substr(hash('sha256',$user['id'].'|'.$operationKey),0,32);
    $lockStmt=db()->prepare('SELECT GET_LOCK(?,5)');$lockStmt->execute([$lockName]);if((int)$lockStmt->fetchColumn()!==1)fail('Another feature change with this operation key is still running.',409,'entitlement_operation_busy',false);
    $response=null;$domainError=null;$fatalError=null;
    try{
        $receipt=tegh_platform_entitlement_receipt($companyId,(string)$user['id'],$operationKey,$payloadHash);if($receipt!==null){$response=$receipt;}
        else{
            db()->beginTransaction();$changes=[];$requesterId='';$targetId='';
            if(in_array($action,['approve_request','decline_request'],true)){
                $lock=db()->prepare('SELECT * FROM entitlement_requests WHERE id=? FOR UPDATE');$lock->execute([$requestId]);$request=$lock->fetch();if(!$request||(string)$request['company_id']!==$companyId)throw new DomainException('request_unavailable');
                if((string)$request['state']!=='pending')throw new DomainException('request_changed');
                if($request['endorsement_state']==='required')throw new DomainException('owner_endorsement_required');if($request['endorsement_state']==='rejected')throw new DomainException('owner_endorsement_rejected');
                $companySubject=tegh_entitlement_subject_existing('company',null,$companyId,null);if(!$companySubject)throw new DomainException('target_company_unavailable');
                $companyRevision=tegh_entitlement_current_revision((string)$companySubject['id'],true);$expectedCompanyRevision=filter_var($input['expectedCompanyRevision']??null,FILTER_VALIDATE_INT);
                if($expectedCompanyRevision===false||$expectedCompanyRevision===null||(int)$expectedCompanyRevision!==$companyRevision)throw new DomainException('stale_revision');
                if((string)$request['target_scope']==='company_user'){
                    $requestUserId=(string)($request['target_user_id']??'');$requestUserSubject=tegh_entitlement_subject_existing('company_user',null,$companyId,$requestUserId);$requestUserRevision=$requestUserSubject?tegh_entitlement_current_revision((string)$requestUserSubject['id'],true):0;
                    $expectedUserRevision=filter_var($input['expectedUserRevision']??null,FILTER_VALIDATE_INT);if($expectedUserRevision===false||$expectedUserRevision===null||(int)$expectedUserRevision!==$requestUserRevision)throw new DomainException('stale_revision');
                }
                $requesterId=(string)$request['requester_user_id'];$targetId=$requestId;
                if($action==='decline_request')db()->prepare("UPDATE entitlement_requests SET state='declined',pending_dedup_key=NULL,reviewed_by=?,decision_reason=?,updated_at=UTC_TIMESTAMP() WHERE id=?")->execute([$user['id'],$reason,$requestId]);
                else{
                    $subject=tegh_entitlement_subject_for_target((string)$request['target_scope'],$companyId,$request['target_user_id']!==null?(string)$request['target_user_id']:null);
                    $items=db()->prepare('SELECT feature_key,requested_decision FROM entitlement_request_items WHERE request_id=? ORDER BY item_order,id');$items->execute([$requestId]);$maxRevision=0;
                    foreach($items->fetchAll() as $item){$applied=tegh_entitlement_apply_cascade_locked($subject,(string)$item['feature_key'],(string)$item['requested_decision'],$user,$reason,$operationKey.'|'.$requestId.'|'.(string)$item['feature_key'],$cascade,$requestId,$validFrom,$validUntil);$changes=array_merge($changes,$applied);foreach($applied as $change)$maxRevision=max($maxRevision,(int)($change['revision']??0));}
                    db()->prepare("UPDATE entitlement_requests SET state='fulfilled',pending_dedup_key=NULL,reviewed_by=?,decision_reason=?,fulfilled_revision=?,updated_at=UTC_TIMESTAMP() WHERE id=?")->execute([$user['id'],$reason,$maxRevision,$requestId]);
                }
                tegh_entitlement_notify_decision($companyId,$requesterId,$action==='decline_request'?'Feature request declined':'Feature request approved',$action==='decline_request'?$reason:'The approved feature access is now reflected in Modules & Access.','entitlement-decision-'.$operationKey);
            }else{
                if(!in_array($scope,['company','company_user'],true))throw new DomainException('target_scope_invalid');
                $featureKey=clean_text($featureKey,'Feature key',120);if(in_array($featureKey,['core.accounting','audit.basic','banking.manual_reconciliation','ui.navigation','ui.accessibility','ui.accounting_mode'],true))throw new DomainException('policy_read_only');
                $companySubject=tegh_entitlement_subject_existing('company',null,$companyId,null);if(!$companySubject)throw new DomainException('target_company_unavailable');
                $companyRevision=tegh_entitlement_current_revision((string)$companySubject['id'],true);$expectedCompanyRevision=filter_var($input['expectedCompanyRevision']??null,FILTER_VALIDATE_INT);
                if($expectedCompanyRevision===false||$expectedCompanyRevision===null||(int)$expectedCompanyRevision!==$companyRevision)throw new DomainException('stale_revision');
                $targetId=(string)$companySubject['id'];
                if($action==='enable_company_for_user'){
                    $targetUserId=clean_text($targetUserId,'Company user',64);$userSubject=tegh_entitlement_subject_for_target('company_user',$companyId,$targetUserId);
                    $memberLock=db()->prepare("SELECT cm.status,u.active,u.deleted_at FROM company_members cm JOIN users u ON u.id=cm.user_id WHERE cm.company_id=? AND cm.user_id=? FOR UPDATE");$memberLock->execute([$companyId,$targetUserId]);$member=$memberLock->fetch();
                    if(!$member||(string)$member['status']!=='active'||!(bool)$member['active']||$member['deleted_at']!==null)throw new DomainException('target_inactive');
                    $userRevision=tegh_entitlement_current_revision((string)$userSubject['id'],true);$expectedUserRevision=filter_var($input['expectedUserRevision']??null,FILTER_VALIDATE_INT);
                    if($expectedUserRevision===false||$expectedUserRevision===null||(int)$expectedUserRevision!==$userRevision)throw new DomainException('stale_revision');
                    $changes=tegh_entitlement_apply_cascade_locked($companySubject,$featureKey,'enabled',$user,$reason,$operationKey.'|company',$cascade,$action,$validFrom,$validUntil);
                    $userDecision=(string)($input['userDecision']??'inherit');
                    if($userDecision==='inherit')$changes[]=tegh_platform_entitlement_expire_override($userSubject,$featureKey,$user,$reason,$operationKey.'|user|inherit');
                    elseif($userDecision==='enabled')$changes=array_merge($changes,tegh_entitlement_apply_cascade_locked($userSubject,$featureKey,'enabled',$user,$reason,$operationKey.'|user',$cascade,$action,$validFrom,$validUntil));
                    else throw new DomainException('decision_invalid');
                    $targetId=(string)$userSubject['id'];tegh_entitlement_notify_decision($companyId,$targetUserId,'Company feature enabled','A Platform Owner enabled the company feature and applied the reviewed user assignment. Reason: '.$reason,'platform-feature-'.$operationKey);
                }else{
                    if(!in_array($decision,['enabled','disabled','inherit'],true))throw new DomainException('decision_invalid');
                    $subject=$scope==='company'?$companySubject:tegh_entitlement_subject_for_target('company_user',$companyId,clean_text($targetUserId,'Company user',64));
                    if($scope==='company_user'){
                        $memberLock=db()->prepare("SELECT cm.status,u.active,u.deleted_at FROM company_members cm JOIN users u ON u.id=cm.user_id WHERE cm.company_id=? AND cm.user_id=? FOR UPDATE");$memberLock->execute([$companyId,$targetUserId]);$member=$memberLock->fetch();
                        if(!$member||(string)$member['status']!=='active'||!(bool)$member['active']||$member['deleted_at']!==null)throw new DomainException('target_inactive');
                        $userRevision=tegh_entitlement_current_revision((string)$subject['id'],true);$expectedUserRevision=filter_var($input['expectedUserRevision']??null,FILTER_VALIDATE_INT);
                        if($expectedUserRevision===false||$expectedUserRevision===null||(int)$expectedUserRevision!==$userRevision)throw new DomainException('stale_revision');
                        if($decision==='enabled'&&!tegh_subject_feature_enabled($companySubject,$featureKey))throw new DomainException('company_feature_not_enabled');
                    }elseif($decision==='inherit')throw new DomainException('decision_invalid');
                    $changeReason=$action==='suspend'?'Suspended: '.$reason:($action==='restore'?'Restored: '.$reason:$reason);
                    $changes=$decision==='inherit'?[tegh_platform_entitlement_expire_override($subject,$featureKey,$user,$reason,$operationKey.'|'.$featureKey)]:tegh_entitlement_apply_cascade_locked($subject,$featureKey,$decision,$user,$changeReason,$operationKey,$cascade,$action,$validFrom,$validUntil);
                    $targetId=(string)$subject['id'];
                    if($scope==='company_user')tegh_entitlement_notify_decision($companyId,$targetUserId,'Feature access updated','A Platform Owner updated your feature assignment. Reason: '.$reason,'platform-feature-'.$operationKey);
                    else{$owners=db()->prepare("SELECT user_id FROM company_members WHERE company_id=? AND role IN ('owner','admin') AND status='active'");$owners->execute([$companyId]);foreach($owners->fetchAll() as $owner)platform_notification_create($companyId,(string)$owner['user_id'],'entitlement','Company feature access updated','A Platform Owner updated company feature access. Reason: '.$reason,'modules-access','info','platform-feature-'.$operationKey.'-'.(string)$owner['user_id'],'View Modules & Access');}
                }
            }
            platform_audit_event($user,'platform.entitlement_'.$action,'entitlement',$targetId,['companyId'=>$companyId,'reason'=>$reason,'cascadeConfirmed'=>$cascade,'changes'=>$changes,'effectiveDate'=>$effectiveDate?:null,'validUntil'=>$untilDate?:null]);
            $response=['ok'=>true,'action'=>$action,'changes'=>$changes,'idempotentReplay'=>false,'request'=>$requestId!==''?(tegh_entitlement_request_rows('r.id=?',[$requestId])[0]??null):null];
            tegh_platform_entitlement_store_receipt($companyId,(string)$user['id'],$operationKey,$payloadHash,$payload,$response);db()->commit();
        }
    }catch(DomainException $error){if(db()->inTransaction())db()->rollBack();$domainError=$error;}catch(Throwable $error){if(db()->inTransaction())db()->rollBack();$fatalError=$error;}finally{$release=db()->prepare('SELECT RELEASE_LOCK(?)');$release->execute([$lockName]);}
    if($fatalError)throw $fatalError;
    if($domainError){$key=$domainError->getMessage();$message=match(true){str_starts_with($key,'cascade_confirmation_required')=>'This change affects required, dependent or conflicting features. Review the impact and explicitly confirm the atomic cascade.',$key==='owner_endorsement_required'=>'A Company Owner or Admin must endorse this company-wide request first.',$key==='owner_endorsement_rejected'=>'The Company Owner or Admin rejected this request.',$key==='request_changed'=>'The request changed after this preview. Refresh before deciding.',$key==='operation_key_conflict'=>'That operation key was already used for a different feature change.',$key==='operation_unresolved'=>'The earlier feature change is still unresolved. Refresh before retrying.',$key==='stale_revision'=>'Feature access changed after this preview. Refresh and review the current revision.',$key==='company_feature_not_enabled'=>'Enable this feature for the company first.',$key==='policy_read_only'=>'This always-included feature is read-only.',$key==='target_inactive'=>'Inactive users and memberships are read-only.',default=>'The requested feature-control target is unavailable.'};$code=match($key){'request_changed'=>'entitlement_request_changed','operation_key_conflict'=>'operation_key_conflict','operation_unresolved'=>'entitlement_operation_unresolved','stale_revision'=>'entitlement_revision_stale','company_feature_not_enabled'=>'company_feature_not_enabled','policy_read_only'=>'entitlement_policy_read_only','target_inactive'=>'entitlement_target_inactive',default=>'entitlement_dependency_confirmation_required'};fail($message,409,$code,false);}
    json_response($response??['ok'=>false]);
}

function tegh_company_user_entitlement_assign(array $user,array $company): never
{
    require_method('POST');require_csrf();require_company_permission($company,'users.manage');$input=request_json();$target=clean_text($input['targetUserId']??'','Company user',64);$feature=clean_text($input['featureKey']??'','Feature key',120);$decision=(string)($input['decision']??'enabled');if(!in_array($decision,['enabled','disabled'],true))fail('Feature assignment decision is invalid.',422,'entitlement_decision_invalid');
    $reason=mb_substr(trim((string)($input['reason']??'Company user assignment.')),0,1000);$operationKey=trim((string)($input['operationKey']??''));if(!preg_match('/^[A-Za-z0-9._:-]{8,120}$/',$operationKey))fail('Provide a stable operation key for this assignment.',422,'operation_key_invalid');
    try{
        db()->beginTransaction();
        $companySubject=tegh_entitlement_subject_existing('company',null,(string)$company['id'],null);if(!$companySubject)throw new DomainException('company_feature_not_enabled');
        $featureLock=db()->prepare('SELECT id FROM feature_entitlements WHERE subject_id=? AND feature_key=? FOR UPDATE');$featureLock->execute([$companySubject['id'],$feature]);$featureLock->fetchColumn();
        if(!tegh_subject_feature_enabled($companySubject,$feature))throw new DomainException('company_feature_not_enabled');
        $subject=tegh_entitlement_subject_for_target('company_user',(string)$company['id'],$target);
        $change=tegh_entitlement_set_locked($subject,$feature,$decision,'request',$user,$reason,$operationKey,'company-admin-assignment');
        if(empty($change['idempotentReplay']))audit_event($user,(string)$company['id'],'entitlement.company_user_assigned','entitlement_subject',(string)$subject['id'],['featureKey'=>$feature,'decision'=>$decision,'revision'=>$change['revision']]);
        db()->commit();
    }catch(DomainException $error){if(db()->inTransaction())db()->rollBack();if($error->getMessage()==='operation_key_conflict')fail('That operation key was already used for a different assignment.',409,'operation_key_conflict',false);if($error->getMessage()==='company_feature_not_enabled')fail('Company users can only be assigned features already enabled for the company.',409,'company_feature_not_enabled',false);fail('The selected company user is unavailable.',409,'entitlement_target_unavailable',false);}catch(Throwable $error){if(db()->inTransaction())db()->rollBack();throw $error;}
    json_response(['assignment'=>$change]);
}

/** @return array<string,mixed> */
function tegh_platform_commercial_status(): array
{
    // Schema 40 deliberately contains no prices, subscriptions, invoices or
    // payment records. Never infer commercial state from legacy account_plan,
    // module_mode, signup intent or an enabled entitlement.
    return [
        'accessStage'=>'private_beta','accessStageLabel'=>'Private Beta',
        'billing'=>'not_implemented','billingLabel'=>'Not implemented',
        'amountPaidCents'=>null,'currency'=>null,'paymentStatus'=>null,
        'paidAt'=>null,'paymentReference'=>null,'authoritativePaymentRecord'=>false,
    ];
}

/** @return array<int,array<string,mixed>> */
function tegh_platform_memberships_for_user(string $userId): array
{
    $stmt=db()->prepare("SELECT cm.company_id,cm.role,cm.status,cm.created_at,cm.updated_at,c.name company_name,c.active company_active
      FROM company_members cm JOIN companies c ON c.id=cm.company_id WHERE cm.user_id=? ORDER BY c.name,c.id");
    $stmt->execute([$userId]);
    return array_map(static fn(array $row):array=>[
        'companyId'=>(string)$row['company_id'],'companyName'=>(string)$row['company_name'],
        'companyActive'=>(bool)$row['company_active'],'role'=>(string)$row['role'],'status'=>(string)$row['status'],
        'createdAt'=>(string)$row['created_at'],'updatedAt'=>(string)$row['updated_at'],
    ],$stmt->fetchAll());
}

/** @return array<int,array<string,mixed>> */
function tegh_platform_signup_intents_for_user(string $userId): array
{
    $stmt=db()->prepare("SELECT i.feature_key,i.state,i.company_id,i.attached_request_id,i.request_reference,i.created_at,i.attached_at,
      f.display_name,c.name company_name,r.state request_state,r.decision_reason
      FROM signup_feature_intents i JOIN feature_catalog f ON f.feature_key=i.feature_key
      LEFT JOIN companies c ON c.id=i.company_id LEFT JOIN entitlement_requests r ON r.id=i.attached_request_id
      WHERE i.user_id=? ORDER BY i.created_at,i.id");$stmt->execute([$userId]);
    return array_map(static fn(array $row):array=>[
        'featureKey'=>(string)$row['feature_key'],'featureName'=>(string)$row['display_name'],'intentState'=>(string)$row['state'],
        'companyId'=>$row['company_id']!==null?(string)$row['company_id']:null,'companyName'=>$row['company_name']!==null?(string)$row['company_name']:null,
        'requestId'=>$row['attached_request_id']!==null?(string)$row['attached_request_id']:null,'requestState'=>$row['request_state']!==null?(string)$row['request_state']:null,
        'decisionReason'=>$row['decision_reason']!==null?(string)$row['decision_reason']:null,'requestReference'=>(string)$row['request_reference'],
        'createdAt'=>(string)$row['created_at'],'attachedAt'=>$row['attached_at']!==null?(string)$row['attached_at']:null,
    ],$stmt->fetchAll());
}

function tegh_platform_registered_users(): never
{
    require_method('GET');
    $query=mb_substr(trim((string)($_GET['q']??'')),0,120);$status=(string)($_GET['status']??'all');$signupSource=(string)($_GET['signupSource']??'all');$companyId=trim((string)($_GET['companyId']??''));
    if(!in_array($status,['all','active','inactive','deleted'],true))fail('User status filter is invalid.',422,'platform_user_filter_invalid');
    if(!in_array($signupSource,['all','initial_setup','public_signup','invitation'],true))fail('Signup source filter is invalid.',422,'platform_user_filter_invalid');
    if($companyId!==''&&!preg_match('/^[A-Za-z0-9._:-]{1,64}$/',$companyId))fail('Company filter is invalid.',422,'platform_user_filter_invalid');
    $page=max(1,min(100000,(int)($_GET['page']??1)));$limit=max(10,min(100,(int)($_GET['limit']??25)));$offset=($page-1)*$limit;
    $where=['1=1'];$params=[];
    if($query!==''){$where[]='(u.display_name LIKE ? OR u.email LIKE ?)';$params[]='%'.$query.'%';$params[]='%'.$query.'%';}
    if($status==='active')$where[]='u.active=1 AND u.deleted_at IS NULL';
    elseif($status==='inactive')$where[]='u.active=0 AND u.deleted_at IS NULL';
    elseif($status==='deleted')$where[]='u.deleted_at IS NOT NULL';
    if($signupSource!=='all'){$where[]='u.signup_source=?';$params[]=$signupSource;}
    if($companyId!==''){$where[]='EXISTS (SELECT 1 FROM company_members cmf WHERE cmf.user_id=u.id AND cmf.company_id=?)';$params[]=$companyId;}
    $whereSql=implode(' AND ',$where);$count=db()->prepare("SELECT COUNT(*) FROM users u WHERE $whereSql");$count->execute($params);$total=(int)$count->fetchColumn();
    $stmt=db()->prepare("SELECT u.id,u.email,u.display_name,u.active,u.signup_source,u.last_login_at,u.deleted_at,u.created_at
      FROM users u WHERE $whereSql ORDER BY u.created_at DESC,u.id DESC LIMIT $limit OFFSET $offset");$stmt->execute($params);$users=[];
    foreach($stmt->fetchAll() as $row){$memberships=tegh_platform_memberships_for_user((string)$row['id']);$roles=[];foreach($memberships as $membership)$roles[]=$membership['companyName'].' · '.$membership['role'].' · '.$membership['status'];$intents=tegh_platform_signup_intents_for_user((string)$row['id']);
        $users[]=['id'=>(string)$row['id'],'name'=>(string)$row['display_name'],'email'=>(string)$row['email'],
          'state'=>$row['deleted_at']!==null?'deleted':((bool)$row['active']?'active':'inactive'),'signupSource'=>(string)$row['signup_source'],
          'signupDate'=>(string)$row['created_at'],'lastLoginAt'=>$row['last_login_at']!==null?(string)$row['last_login_at']:null,
          'membershipCount'=>count($memberships),'membershipRoles'=>$roles,'signupIntents'=>$intents,'commercial'=>tegh_platform_commercial_status()];
    }
    json_response(['users'=>$users,'pagination'=>['page'=>$page,'limit'=>$limit,'total'=>$total,'pages'=>(int)ceil($total/$limit)],
      'commercialPolicy'=>tegh_platform_commercial_status(),'bookAccessGranted'=>false,'metadataOnly'=>true]);
}

function tegh_platform_feature_group(string $featureKey,string $kind): string
{
    if(in_array($featureKey,['core.accounting','audit.basic','banking.manual_reconciliation','ui.navigation','ui.accessibility','ui.accounting_mode'],true))return 'Included foundations';
    if(str_starts_with($featureKey,'tegh.')||str_contains($featureKey,'command_centre'))return 'Tegh & Automation';
    if(str_starts_with($featureKey,'banking.'))return 'Banking and reconciliation';
    return $kind==='ui_option'?'Included foundations':'Modules';
}

function tegh_platform_effective_reason_label(string $reason): string
{
    return match($reason){
      'company_projection'=>'Enabled for the company','company_deny_precedence'=>'Disabled for the company',
      'company_suspended'=>'Company access is suspended','company_user_projection'=>'Enabled for this user',
      'company_user_narrowing'=>'Disabled for this user','company_user_suspended'=>'This user assignment is suspended',
      'catalog_default'=>'Included by product policy','dependency_not_satisfied'=>'A required feature is unavailable',
      'platform_feature_suspended'=>'Suspended platform-wide','platform_feature_retired'=>'Retired platform-wide',
      default=>'Resolved by the current feature policy',
    };
}

/** @return array<string,mixed> */
function tegh_platform_feature_detail_for_membership(array $targetUser,array $membership,array $feature): array
{
    $company=['id'=>$membership['companyId'],'name'=>$membership['companyName']];$key=(string)$feature['featureKey'];
    $companySubject=tegh_entitlement_subject_existing('company',null,(string)$membership['companyId'],null);
    $userSubject=tegh_entitlement_subject_existing('company_user',null,(string)$membership['companyId'],(string)$targetUser['id']);
    $companyProjection=tegh_entitlement_projection($companySubject,$key);$userProjection=tegh_entitlement_projection($userSubject,$key);$companyStored=null;$userStored=null;
    if($companySubject){$stored=db()->prepare('SELECT * FROM feature_entitlements WHERE subject_id=? AND feature_key=? LIMIT 1');$stored->execute([$companySubject['id'],$key]);$companyStored=$stored->fetch()?:null;}
    if($userSubject){$stored=db()->prepare('SELECT * FROM feature_entitlements WHERE subject_id=? AND feature_key=? LIMIT 1');$stored->execute([$userSubject['id'],$key]);$userStored=$stored->fetch()?:null;}
    $effective=tegh_resolve_feature($targetUser,$company,$key);$protected=in_array($key,['core.accounting','audit.basic','banking.manual_reconciliation','ui.navigation','ui.accessibility','ui.accounting_mode'],true);
    $parentDecision=$companyProjection?(string)$companyProjection['decision']:(string)$feature['defaultDecision'];
    $now=gmdate('Y-m-d H:i:s');$companyExpired=$companyStored&&$companyStored['valid_until']!==null&&(string)$companyStored['valid_until']<=$now;
    $companyAvailability=$protected?'Included':((string)$feature['operationalState']==='suspended'?'Suspended':((string)$feature['operationalState']==='retired'?'Retired':($companyExpired?'Expired':($parentDecision==='enabled'?'Enabled':'Disabled'))));
    $userAssignment=$userProjection?((string)$userProjection['decision']==='enabled'?'Enabled for this user':'Disabled for this user'):'Inherit company';
    $effectiveOutcome=!empty($effective['allowed'])?'Enabled':'Disabled';$last=$userStored?:$companyStored;
    return array_merge($feature,[
        'effective'=>$effective,'checked'=>(bool)$effective['allowed'],'readOnly'=>$protected||$membership['status']!=='active'||empty($targetUser['active']),
        'readOnlyReason'=>$protected?'Always included by product policy':($membership['status']!=='active'?'Inactive membership':(empty($targetUser['active'])?'Inactive user':null)),
        'group'=>tegh_platform_feature_group($key,(string)$feature['kind']),'companyAvailability'=>$companyAvailability,'userAssignment'=>$userAssignment,
        'effectiveOutcome'=>$effectiveOutcome,'effectiveReasonLabel'=>tegh_platform_effective_reason_label((string)($effective['reason']??'')),
        'parentCompanyDecision'=>$parentDecision,'companyProjection'=>$companyProjection?:null,'userProjection'=>$userProjection?:null,
        'companyRevision'=>$companySubject?tegh_entitlement_current_revision((string)$companySubject['id']):0,
        'userRevision'=>$userSubject?tegh_entitlement_current_revision((string)$userSubject['id']):0,
        'canPersonalEnable'=>$parentDecision==='enabled'&&(string)$feature['operationalState']==='active','canEnableCompany'=>!$protected&&(string)$feature['operationalState']==='active'&&!empty($membership['companyActive']),
        'lastDecision'=>$last?['scope'=>$userStored?'company_user':'company','decision'=>(string)$last['decision'],'source'=>(string)$last['source'],'reason'=>(string)$last['reason'],'revision'=>(int)$last['revision'],'validFrom'=>$last['valid_from'],'validUntil'=>$last['valid_until']]:null,
    ]);
}

function tegh_platform_registered_user_detail(): never
{
    require_method('GET');$userId=clean_text($_GET['userId']??'','User',64);
    $stmt=db()->prepare('SELECT id,email,display_name,active,signup_source,last_login_at,deleted_at,created_at,updated_at FROM users WHERE id=? LIMIT 1');$stmt->execute([$userId]);$target=$stmt->fetch();
    if(!$target)fail('The registered user is unavailable.',404,'platform_user_unavailable',false);
    $target['active']=(bool)$target['active'];$memberships=tegh_platform_memberships_for_user($userId);$catalog=tegh_feature_catalog_rows();$membershipDetails=[];
    foreach($memberships as $membership){$features=[];foreach($catalog as $feature)if(in_array((string)$feature['scope'],['company','company_user'],true))$features[]=tegh_platform_feature_detail_for_membership($target,$membership,$feature);$membershipDetails[]=array_merge($membership,['features'=>$features]);}
    json_response(['user'=>['id'=>(string)$target['id'],'name'=>(string)$target['display_name'],'email'=>(string)$target['email'],
      'state'=>$target['deleted_at']!==null?'deleted':($target['active']?'active':'inactive'),'active'=>$target['active'],'signupSource'=>(string)$target['signup_source'],
      'signupDate'=>(string)$target['created_at'],'lastLoginAt'=>$target['last_login_at']!==null?(string)$target['last_login_at']:null,
      'updatedAt'=>(string)$target['updated_at'],'commercial'=>tegh_platform_commercial_status(),'signupIntents'=>tegh_platform_signup_intents_for_user($userId),
      'memberships'=>$membershipDetails],'metadataOnly'=>true,'bookAccessGranted'=>false]);
}

function tegh_platform_entitlement_impact_preview(array $actor): never
{
    require_method('POST');require_csrf();$input=request_json();$requestId=trim((string)($input['requestId']??''));
    if($requestId!==''){
        $requestId=clean_text($requestId,'Access request',64);$reviewDecision=(string)($input['requestDecision']??'approve');if(!in_array($reviewDecision,['approve','decline'],true))fail('Request decision is invalid.',422,'entitlement_decision_invalid');
        $request=tegh_entitlement_request_rows('r.id=?',[$requestId])[0]??null;if(!$request||(string)$request['state']!=='pending'||in_array((string)$request['endorsementState'],['required','rejected'],true))fail('The access request is no longer available for review.',409,'request_changed',false);
        $companyId=(string)$request['companyId'];$companySubject=tegh_entitlement_subject_existing('company',null,$companyId,null);if(!$companySubject)fail('The company feature subject is unavailable.',409,'entitlement_target_unavailable',false);
        $scope=(string)$request['targetScope'];$targetUserId=(string)($request['targetUserId']??'');$subject=$companySubject;$userRevision=0;
        if($scope==='company_user'){
            $member=db()->prepare("SELECT cm.status,u.active,u.deleted_at FROM company_members cm JOIN users u ON u.id=cm.user_id WHERE cm.company_id=? AND cm.user_id=? LIMIT 1");$member->execute([$companyId,$targetUserId]);$memberRow=$member->fetch();if(!$memberRow||(string)$memberRow['status']!=='active'||!(bool)$memberRow['active']||$memberRow['deleted_at']!==null)fail('The request target is no longer active.',409,'entitlement_target_inactive',false);
            $userSubject=tegh_entitlement_subject_existing('company_user',null,$companyId,$targetUserId);if($userSubject){$subject=$userSubject;$userRevision=tegh_entitlement_current_revision((string)$userSubject['id']);}
        }
        $requires=[];$dependants=[];$conflicts=[];$changes=[];
        foreach($request['items'] as $item){
            $featureKey=(string)$item['featureKey'];$requested=(string)$item['decision'];$current=tegh_subject_feature_enabled($subject,$featureKey)?'enabled':'disabled';
            $impact=$reviewDecision==='approve'?tegh_entitlement_dependency_impact($subject,$featureKey,$requested):['requires'=>[],'dependants'=>[],'conflicts'=>[]];
            $requires=array_merge($requires,$impact['requires']);$dependants=array_merge($dependants,$impact['dependants']);$conflicts=array_merge($conflicts,$impact['conflicts']);
            $changes[]=['featureKey'=>$featureKey,'featureName'=>(string)$item['name'],'oldDecision'=>$current,'newDecision'=>$reviewDecision==='approve'?$requested:$current];
        }
        $requires=array_values(array_unique($requires));$dependants=array_values(array_unique($dependants));$conflicts=array_values(array_unique($conflicts));
        $affected=db()->prepare("SELECT COUNT(*) FROM company_members cm JOIN users u ON u.id=cm.user_id WHERE cm.company_id=? AND cm.status='active' AND u.active=1 AND u.deleted_at IS NULL");$affected->execute([$companyId]);
        json_response(['impact'=>['requestId'=>$requestId,'requestDecision'=>$reviewDecision,'companyId'=>$companyId,'targetUserId'=>$targetUserId,'featureKey'=>implode(', ',array_column($changes,'featureKey')),'featureName'=>count($changes).' requested feature change'.(count($changes)===1?'':'s'),'scope'=>$scope,'composite'=>count($changes)>1,
          'oldEffectiveDecision'=>'pending request','newEffectiveDecision'=>$reviewDecision==='approve'?'approved access':'declined request','oldCompanyDecision'=>'unchanged until confirmation','newCompanyDecision'=>$reviewDecision==='approve'?'per approved request':'unchanged','oldUserAssignment'=>'unchanged until confirmation','newUserAssignment'=>$reviewDecision==='approve'?'per approved request':'unchanged',
          'companyRevision'=>tegh_entitlement_current_revision((string)$companySubject['id']),'userRevision'=>$userRevision,'parentCompanyDecision'=>'request review','requires'=>$requires,'dependants'=>$dependants,'conflicts'=>$conflicts,'cascadeRequired'=>$reviewDecision==='approve'&&($requires||$dependants||$conflicts),'affectedActiveUsers'=>$scope==='company'?(int)$affected->fetchColumn():1,
          'changes'=>$changes,'roleUnchanged'=>true,'membershipUnchanged'=>true,'bookAccessGranted'=>false],'readOnly'=>true]);
    }
    $companyId=clean_text($input['companyId']??'','Company',64);$featureKey=clean_text($input['featureKey']??'','Feature key',120);$scope=(string)($input['scope']??'company_user');$decision=(string)($input['decision']??'');$userDecision=(string)($input['userDecision']??'');
    if(!in_array($scope,['company','company_user'],true)||!in_array($decision,['enabled','disabled','inherit'],true)||($scope==='company'&&$decision==='inherit'))fail('Feature decision is invalid.',422,'entitlement_decision_invalid');
    if($userDecision!==''&&!in_array($userDecision,['inherit','enabled'],true))fail('User assignment is invalid.',422,'entitlement_decision_invalid');
    $catalogRows=array_values(array_filter(tegh_feature_catalog_rows(),static fn(array $feature):bool=>(string)$feature['featureKey']===$featureKey));$feature=$catalogRows[0]??null;if(!$feature)fail('The feature is unavailable.',404,'entitlement_target_unavailable',false);
    $protected=in_array($featureKey,['core.accounting','audit.basic','banking.manual_reconciliation','ui.navigation','ui.accessibility','ui.accounting_mode'],true);if($protected)fail('This always-included feature is read-only.',409,'entitlement_policy_read_only',false);
    $companySubject=tegh_entitlement_subject_existing('company',null,$companyId,null);if(!$companySubject)fail('The company feature subject is unavailable.',409,'entitlement_target_unavailable',false);
    $targetUserId=trim((string)($input['targetUserId']??''));$detail=null;$userSubject=null;
    if($scope==='company_user'||$userDecision!==''){
        $targetUserId=clean_text($targetUserId,'Company user',64);
        $member=db()->prepare("SELECT u.id,u.active,u.deleted_at,c.id company_id,c.name company_name,c.active company_active,cm.role,cm.status
          FROM company_members cm JOIN users u ON u.id=cm.user_id JOIN companies c ON c.id=cm.company_id WHERE cm.company_id=? AND cm.user_id=? LIMIT 1");$member->execute([$companyId,$targetUserId]);$row=$member->fetch();
        if(!$row)fail('The feature-control target is unavailable.',404,'entitlement_target_unavailable',false);
        $target=['id'=>(string)$row['id'],'active'=>(bool)$row['active']];$membership=['companyId'=>$companyId,'companyName'=>(string)$row['company_name'],'companyActive'=>(bool)$row['company_active'],'role'=>(string)$row['role'],'status'=>(string)$row['status']];$detail=tegh_platform_feature_detail_for_membership($target,$membership,$feature);
        if($membership['status']!=='active'||!$target['active']||$row['deleted_at']!==null)fail('Inactive users or memberships are read-only.',409,'entitlement_target_inactive',false);
        if($scope==='company_user'&&$decision==='enabled'&&!$detail['canPersonalEnable'])fail('Enable this feature for the company first.',409,'company_feature_not_enabled',false);
        $userSubject=tegh_entitlement_subject_existing('company_user',null,$companyId,$targetUserId);
    }else{
        $companyCheck=db()->prepare('SELECT active FROM companies WHERE id=? LIMIT 1');$companyCheck->execute([$companyId]);$active=$companyCheck->fetchColumn();if($active===false||!(bool)$active)fail('The company feature target is unavailable.',404,'entitlement_target_unavailable',false);
        $companyEnabled=tegh_subject_feature_enabled($companySubject,$featureKey);$detail=['effective'=>['allowed'=>$companyEnabled],'parentCompanyDecision'=>$companyEnabled?'enabled':'disabled','userAssignment'=>'Not applicable','companyRevision'=>tegh_entitlement_current_revision((string)$companySubject['id']),'userRevision'=>0];
    }
    // Preflight/impact preview is strictly read-only. If the company-user
    // subject has never needed an override, evaluate dependency impact against
    // the authoritative company subject rather than creating metadata here.
    $subject=$scope==='company'||!$userSubject?$companySubject:$userSubject;
    $impactDecision=$decision==='inherit'?(string)$detail['parentCompanyDecision']:$decision;$impact=tegh_entitlement_dependency_impact($subject,$featureKey,$impactDecision);
    $newEffective=$scope==='company_user'?($decision==='inherit'?(string)$detail['parentCompanyDecision']:$decision):($decision==='disabled'?'disabled':($userDecision==='enabled'||$detail['userAssignment']!=='Disabled for this user'?'enabled':'disabled'));
    $affected=db()->prepare("SELECT COUNT(*) FROM company_members cm JOIN users u ON u.id=cm.user_id WHERE cm.company_id=? AND cm.status='active' AND u.active=1 AND u.deleted_at IS NULL");$affected->execute([$companyId]);
    json_response(['impact'=>['companyId'=>$companyId,'targetUserId'=>$targetUserId,'featureKey'=>$featureKey,
      'featureName'=>(string)$feature['name'],'scope'=>$scope,'composite'=>$scope==='company'&&$userDecision!=='','userDecision'=>$userDecision?:null,
      'oldEffectiveDecision'=>$detail['effective']['allowed']?'enabled':'disabled','newEffectiveDecision'=>$newEffective,
      'oldCompanyDecision'=>$detail['parentCompanyDecision'],'newCompanyDecision'=>$scope==='company'?$decision:$detail['parentCompanyDecision'],
      'oldUserAssignment'=>$detail['userAssignment'],'newUserAssignment'=>$scope==='company'?($userDecision===''?'Not applicable':($userDecision==='enabled'?'Enabled for this user':'Inherit company')):($decision==='inherit'?'Inherit company':($decision==='enabled'?'Enabled for this user':'Disabled for this user')),
      'companyRevision'=>(int)$detail['companyRevision'],'userRevision'=>(int)$detail['userRevision'],'parentCompanyDecision'=>$detail['parentCompanyDecision'],
      'requires'=>$impact['requires'],'dependants'=>$impact['dependants'],'conflicts'=>$impact['conflicts'],'cascadeRequired'=>($impact['requires']||$impact['dependants']||$impact['conflicts']),
      'affectedActiveUsers'=>$scope==='company'?(int)$affected->fetchColumn():1,
      'roleUnchanged'=>true,'membershipUnchanged'=>true,'bookAccessGranted'=>false],'readOnly'=>true]);
}
