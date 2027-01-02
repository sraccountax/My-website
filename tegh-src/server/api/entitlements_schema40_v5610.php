<?php
declare(strict_types=1);

// Stage B: Schema 40 (feature entitlements storage): table contract, status, repair, preflight and upgrade. Moved unchanged from entitlements_v5610.php, which loads this file.

/** @return array<string,string> */
function tegh_schema40_table_sql(): array
{
    return [
        'feature_catalog'=>"CREATE TABLE IF NOT EXISTS feature_catalog (
          feature_key VARCHAR(120) NOT NULL PRIMARY KEY, display_name VARCHAR(180) NOT NULL,
          description VARCHAR(1000) NOT NULL, kind ENUM('module','capability','ui_option') NOT NULL,
          permitted_scope ENUM('account','company','company_user') NOT NULL,
          default_decision ENUM('enabled','disabled') NOT NULL DEFAULT 'disabled',
          operational_state ENUM('active','suspended','retired') NOT NULL DEFAULT 'active',
          billable TINYINT(1) NOT NULL DEFAULT 0, metered TINYINT(1) NOT NULL DEFAULT 0,
          display_order INT NOT NULL DEFAULT 0, metadata_json LONGTEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          KEY feature_catalog_state_order_idx (operational_state,display_order,feature_key)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        'feature_dependencies'=>"CREATE TABLE IF NOT EXISTS feature_dependencies (
          feature_key VARCHAR(120) NOT NULL, related_feature_key VARCHAR(120) NOT NULL,
          relation_type ENUM('requires','conflicts') NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (feature_key,related_feature_key,relation_type),
          CONSTRAINT feature_dependency_feature_fk FOREIGN KEY (feature_key) REFERENCES feature_catalog(feature_key),
          CONSTRAINT feature_dependency_related_fk FOREIGN KEY (related_feature_key) REFERENCES feature_catalog(feature_key)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        'entitlement_subjects'=>"CREATE TABLE IF NOT EXISTS entitlement_subjects (
          id VARCHAR(64) NOT NULL PRIMARY KEY, subject_type ENUM('account','company','company_user') NOT NULL,
          account_user_id VARCHAR(64) NULL, company_id VARCHAR(64) NULL, user_id VARCHAR(64) NULL,
          identity_key CHAR(64) NOT NULL, subject_label VARCHAR(240) NOT NULL DEFAULT '', retired_at DATETIME NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE KEY entitlement_subject_identity_uq (identity_key),
          KEY entitlement_subject_company_user_idx (company_id,user_id,subject_type),
          CONSTRAINT entitlement_subject_scope_ck CHECK (
            (subject_type='account' AND account_user_id IS NOT NULL AND company_id IS NULL AND user_id IS NULL) OR
            (subject_type='company' AND account_user_id IS NULL AND company_id IS NOT NULL AND user_id IS NULL) OR
            (subject_type='company_user' AND account_user_id IS NULL AND company_id IS NOT NULL AND user_id IS NOT NULL) OR
            (retired_at IS NOT NULL AND account_user_id IS NULL AND company_id IS NULL AND user_id IS NULL)
          ),
          CONSTRAINT entitlement_subject_account_user_fk FOREIGN KEY (account_user_id) REFERENCES users(id),
          CONSTRAINT entitlement_subject_company_fk FOREIGN KEY (company_id) REFERENCES companies(id),
          CONSTRAINT entitlement_subject_user_fk FOREIGN KEY (user_id) REFERENCES users(id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        'feature_entitlements'=>"CREATE TABLE IF NOT EXISTS feature_entitlements (
          id VARCHAR(64) NOT NULL PRIMARY KEY, subject_id VARCHAR(64) NOT NULL, feature_key VARCHAR(120) NOT NULL,
          decision ENUM('enabled','disabled') NOT NULL, source ENUM('migration','signup','request','platform_owner','trial','subscription','system') NOT NULL,
          valid_from DATETIME NULL, valid_until DATETIME NULL, revision BIGINT UNSIGNED NOT NULL,
          reason VARCHAR(1000) NOT NULL DEFAULT '', actor_user_id VARCHAR(64) NULL,
          request_reference VARCHAR(80) NOT NULL, operation_key VARCHAR(120) NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          UNIQUE KEY feature_entitlement_subject_feature_uq (subject_id,feature_key),
          UNIQUE KEY feature_entitlement_operation_uq (operation_key),
          KEY feature_entitlement_feature_decision_idx (feature_key,decision,valid_until),
          CONSTRAINT feature_entitlement_validity_ck CHECK (valid_until IS NULL OR valid_from IS NULL OR valid_until>valid_from),
          CONSTRAINT feature_entitlement_revision_ck CHECK (revision>0),
          CONSTRAINT feature_entitlement_subject_fk FOREIGN KEY (subject_id) REFERENCES entitlement_subjects(id),
          CONSTRAINT feature_entitlement_feature_fk FOREIGN KEY (feature_key) REFERENCES feature_catalog(feature_key),
          CONSTRAINT feature_entitlement_actor_fk FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        'feature_entitlement_history'=>"CREATE TABLE IF NOT EXISTS feature_entitlement_history (
          id VARCHAR(64) NOT NULL PRIMARY KEY, entitlement_id VARCHAR(64) NOT NULL,
          subject_id VARCHAR(64) NOT NULL, feature_key VARCHAR(120) NOT NULL, entitlement_revision BIGINT UNSIGNED NOT NULL,
          before_json LONGTEXT NOT NULL, after_json LONGTEXT NOT NULL, actor_user_id VARCHAR(64) NULL,
          source VARCHAR(40) NOT NULL, request_reference VARCHAR(80) NOT NULL, source_reference VARCHAR(120) NULL,
          operation_key VARCHAR(120) NULL, reason VARCHAR(1000) NOT NULL, ip_hash CHAR(64) NOT NULL, user_agent_hash CHAR(64) NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE KEY feature_entitlement_history_revision_uq (entitlement_id,entitlement_revision),
          UNIQUE KEY feature_entitlement_history_operation_uq (operation_key),
          KEY feature_entitlement_history_subject_idx (subject_id,feature_key,created_at),
          CONSTRAINT feature_entitlement_history_entitlement_fk FOREIGN KEY (entitlement_id) REFERENCES feature_entitlements(id),
          CONSTRAINT feature_entitlement_history_subject_fk FOREIGN KEY (subject_id) REFERENCES entitlement_subjects(id),
          CONSTRAINT feature_entitlement_history_feature_fk FOREIGN KEY (feature_key) REFERENCES feature_catalog(feature_key),
          CONSTRAINT feature_entitlement_history_actor_fk FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        'entitlement_requests'=>"CREATE TABLE IF NOT EXISTS entitlement_requests (
          id VARCHAR(64) NOT NULL PRIMARY KEY, requester_user_id VARCHAR(64) NOT NULL,
          company_id VARCHAR(64) NULL, target_scope ENUM('account','company','company_user') NOT NULL,
          target_user_id VARCHAR(64) NULL, message VARCHAR(1000) NOT NULL DEFAULT '',
          state ENUM('pending','approved','declined','cancelled','fulfilled') NOT NULL DEFAULT 'pending',
          endorsement_state ENUM('not_required','required','endorsed','rejected') NOT NULL DEFAULT 'not_required',
          endorsed_by VARCHAR(64) NULL, reviewed_by VARCHAR(64) NULL, decision_reason VARCHAR(1000) NULL,
          fulfilled_revision BIGINT UNSIGNED NULL, deduplication_key CHAR(64) NOT NULL, pending_dedup_key CHAR(64) NULL,
          request_reference VARCHAR(80) NOT NULL, retired_at DATETIME NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          UNIQUE KEY entitlement_request_pending_dedup_uq (pending_dedup_key),
          KEY entitlement_request_inbox_idx (state,company_id,created_at),
          CONSTRAINT entitlement_request_scope_ck CHECK (
            (target_scope='account' AND company_id IS NULL AND target_user_id IS NULL) OR
            (target_scope='company' AND company_id IS NOT NULL AND target_user_id IS NULL) OR
            (target_scope='company_user' AND company_id IS NOT NULL AND target_user_id IS NOT NULL) OR
            (retired_at IS NOT NULL AND company_id IS NULL)
          ),
          CONSTRAINT entitlement_request_requester_fk FOREIGN KEY (requester_user_id) REFERENCES users(id),
          CONSTRAINT entitlement_request_company_fk FOREIGN KEY (company_id) REFERENCES companies(id),
          CONSTRAINT entitlement_request_target_user_fk FOREIGN KEY (target_user_id) REFERENCES users(id),
          CONSTRAINT entitlement_request_endorser_fk FOREIGN KEY (endorsed_by) REFERENCES users(id) ON DELETE SET NULL,
          CONSTRAINT entitlement_request_reviewer_fk FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        'entitlement_request_items'=>"CREATE TABLE IF NOT EXISTS entitlement_request_items (
          id VARCHAR(64) NOT NULL PRIMARY KEY, request_id VARCHAR(64) NOT NULL, feature_key VARCHAR(120) NOT NULL,
          requested_decision ENUM('enabled','disabled') NOT NULL, item_order INT NOT NULL DEFAULT 0,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE KEY entitlement_request_item_feature_uq (request_id,feature_key),
          CONSTRAINT entitlement_request_item_request_fk FOREIGN KEY (request_id) REFERENCES entitlement_requests(id) ON DELETE CASCADE,
          CONSTRAINT entitlement_request_item_feature_fk FOREIGN KEY (feature_key) REFERENCES feature_catalog(feature_key)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        'entitlement_revisions'=>"CREATE TABLE IF NOT EXISTS entitlement_revisions (
          subject_id VARCHAR(64) NOT NULL PRIMARY KEY, revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          CONSTRAINT entitlement_revision_subject_fk FOREIGN KEY (subject_id) REFERENCES entitlement_subjects(id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        'feature_usage_daily'=>"CREATE TABLE IF NOT EXISTS feature_usage_daily (
          id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
          company_id VARCHAR(64) NULL, feature_key VARCHAR(120) NOT NULL, usage_date DATE NOT NULL,
          success_count BIGINT UNSIGNED NOT NULL DEFAULT 0, failure_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
          unit_count BIGINT UNSIGNED NOT NULL DEFAULT 0, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          UNIQUE KEY feature_usage_company_feature_day_uq (company_id,feature_key,usage_date),
          CONSTRAINT feature_usage_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL,
          CONSTRAINT feature_usage_feature_fk FOREIGN KEY (feature_key) REFERENCES feature_catalog(feature_key)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        'signup_feature_intents'=>"CREATE TABLE IF NOT EXISTS signup_feature_intents (
          id VARCHAR(64) NOT NULL PRIMARY KEY, user_id VARCHAR(64) NOT NULL, feature_key VARCHAR(120) NOT NULL,
          state ENUM('pending','attached','cancelled') NOT NULL DEFAULT 'pending', company_id VARCHAR(64) NULL,
          attached_request_id VARCHAR(64) NULL, request_reference VARCHAR(80) NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, attached_at DATETIME NULL,
          UNIQUE KEY signup_feature_intent_user_feature_uq (user_id,feature_key,state),
          KEY signup_feature_intent_company_idx (company_id,state),
          CONSTRAINT signup_feature_intent_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          CONSTRAINT signup_feature_intent_feature_fk FOREIGN KEY (feature_key) REFERENCES feature_catalog(feature_key),
          CONSTRAINT signup_feature_intent_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL,
          CONSTRAINT signup_feature_intent_request_fk FOREIGN KEY (attached_request_id) REFERENCES entitlement_requests(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
    ];
}

/** @return array<string,array<int,string>> */
function tegh_schema40_required_columns(): array
{
    return array_map('array_keys',tegh_schema40_column_ddl());
}

/** Canonical additive definitions used by both preflight and partial repair. */
function tegh_schema40_column_ddl(): array
{
    return [
      'feature_catalog'=>[
        'feature_key'=>'VARCHAR(120) NOT NULL','display_name'=>'VARCHAR(180) NOT NULL','description'=>'VARCHAR(1000) NOT NULL',
        'kind'=>"ENUM('module','capability','ui_option') NOT NULL",'permitted_scope'=>"ENUM('account','company','company_user') NOT NULL",
        'default_decision'=>"ENUM('enabled','disabled') NOT NULL DEFAULT 'disabled'",'operational_state'=>"ENUM('active','suspended','retired') NOT NULL DEFAULT 'active'",
        'billable'=>'TINYINT(1) NOT NULL DEFAULT 0','metered'=>'TINYINT(1) NOT NULL DEFAULT 0','display_order'=>'INT NOT NULL DEFAULT 0','metadata_json'=>'LONGTEXT NOT NULL',
        'created_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP','updated_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'],
      'feature_dependencies'=>[
        'feature_key'=>'VARCHAR(120) NOT NULL','related_feature_key'=>'VARCHAR(120) NOT NULL','relation_type'=>"ENUM('requires','conflicts') NOT NULL",'created_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP'],
      'entitlement_subjects'=>[
        'id'=>'VARCHAR(64) NOT NULL','subject_type'=>"ENUM('account','company','company_user') NOT NULL",'account_user_id'=>'VARCHAR(64) NULL','company_id'=>'VARCHAR(64) NULL','user_id'=>'VARCHAR(64) NULL',
        'identity_key'=>'CHAR(64) NOT NULL','subject_label'=>"VARCHAR(240) NOT NULL DEFAULT ''",'retired_at'=>'DATETIME NULL','created_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP'],
      'feature_entitlements'=>[
        'id'=>'VARCHAR(64) NOT NULL','subject_id'=>'VARCHAR(64) NOT NULL','feature_key'=>'VARCHAR(120) NOT NULL','decision'=>"ENUM('enabled','disabled') NOT NULL",
        'source'=>"ENUM('migration','signup','request','platform_owner','trial','subscription','system') NOT NULL",'valid_from'=>'DATETIME NULL','valid_until'=>'DATETIME NULL','revision'=>'BIGINT UNSIGNED NOT NULL',
        'reason'=>"VARCHAR(1000) NOT NULL DEFAULT ''",'actor_user_id'=>'VARCHAR(64) NULL','request_reference'=>'VARCHAR(80) NOT NULL','operation_key'=>'VARCHAR(120) NULL',
        'created_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP','updated_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'],
      'feature_entitlement_history'=>[
        'id'=>'VARCHAR(64) NOT NULL','entitlement_id'=>'VARCHAR(64) NOT NULL','subject_id'=>'VARCHAR(64) NOT NULL','feature_key'=>'VARCHAR(120) NOT NULL','entitlement_revision'=>'BIGINT UNSIGNED NOT NULL',
        'before_json'=>'LONGTEXT NOT NULL','after_json'=>'LONGTEXT NOT NULL','actor_user_id'=>'VARCHAR(64) NULL','source'=>'VARCHAR(40) NOT NULL','request_reference'=>'VARCHAR(80) NOT NULL','source_reference'=>'VARCHAR(120) NULL','operation_key'=>'VARCHAR(120) NULL',
        'reason'=>'VARCHAR(1000) NOT NULL','ip_hash'=>'CHAR(64) NOT NULL','user_agent_hash'=>'CHAR(64) NOT NULL','created_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP'],
      'entitlement_requests'=>[
        'id'=>'VARCHAR(64) NOT NULL','requester_user_id'=>'VARCHAR(64) NOT NULL','company_id'=>'VARCHAR(64) NULL','target_scope'=>"ENUM('account','company','company_user') NOT NULL",'target_user_id'=>'VARCHAR(64) NULL',
        'message'=>"VARCHAR(1000) NOT NULL DEFAULT ''",'state'=>"ENUM('pending','approved','declined','cancelled','fulfilled') NOT NULL DEFAULT 'pending'",'endorsement_state'=>"ENUM('not_required','required','endorsed','rejected') NOT NULL DEFAULT 'not_required'",
        'endorsed_by'=>'VARCHAR(64) NULL','reviewed_by'=>'VARCHAR(64) NULL','decision_reason'=>'VARCHAR(1000) NULL','fulfilled_revision'=>'BIGINT UNSIGNED NULL','deduplication_key'=>'CHAR(64) NOT NULL','pending_dedup_key'=>'CHAR(64) NULL',
        'request_reference'=>'VARCHAR(80) NOT NULL','retired_at'=>'DATETIME NULL','created_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP','updated_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'],
      'entitlement_request_items'=>[
        'id'=>'VARCHAR(64) NOT NULL','request_id'=>'VARCHAR(64) NOT NULL','feature_key'=>'VARCHAR(120) NOT NULL','requested_decision'=>"ENUM('enabled','disabled') NOT NULL",'item_order'=>'INT NOT NULL DEFAULT 0','created_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP'],
      'entitlement_revisions'=>[
        'subject_id'=>'VARCHAR(64) NOT NULL','revision'=>'BIGINT UNSIGNED NOT NULL DEFAULT 0','updated_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'],
      'feature_usage_daily'=>[
        'id'=>'BIGINT UNSIGNED NOT NULL AUTO_INCREMENT','company_id'=>'VARCHAR(64) NULL','feature_key'=>'VARCHAR(120) NOT NULL','usage_date'=>'DATE NOT NULL','success_count'=>'BIGINT UNSIGNED NOT NULL DEFAULT 0','failure_count'=>'BIGINT UNSIGNED NOT NULL DEFAULT 0','unit_count'=>'BIGINT UNSIGNED NOT NULL DEFAULT 0','updated_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'],
      'signup_feature_intents'=>[
        'id'=>'VARCHAR(64) NOT NULL','user_id'=>'VARCHAR(64) NOT NULL','feature_key'=>'VARCHAR(120) NOT NULL','state'=>"ENUM('pending','attached','cancelled') NOT NULL DEFAULT 'pending'",'company_id'=>'VARCHAR(64) NULL','attached_request_id'=>'VARCHAR(64) NULL','request_reference'=>'VARCHAR(80) NOT NULL','created_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP','attached_at'=>'DATETIME NULL'],
    ];
}

/** @return array<string,array<string,array{unique:bool,columns:array<int,string>}>> */
function tegh_schema40_index_contract(): array
{
    return [
      'feature_catalog'=>['PRIMARY'=>['unique'=>true,'columns'=>['feature_key']],'feature_catalog_state_order_idx'=>['unique'=>false,'columns'=>['operational_state','display_order','feature_key']]],
      'feature_dependencies'=>['PRIMARY'=>['unique'=>true,'columns'=>['feature_key','related_feature_key','relation_type']]],
      'entitlement_subjects'=>['PRIMARY'=>['unique'=>true,'columns'=>['id']],'entitlement_subject_identity_uq'=>['unique'=>true,'columns'=>['identity_key']],'entitlement_subject_company_user_idx'=>['unique'=>false,'columns'=>['company_id','user_id','subject_type']]],
      'feature_entitlements'=>['PRIMARY'=>['unique'=>true,'columns'=>['id']],'feature_entitlement_subject_feature_uq'=>['unique'=>true,'columns'=>['subject_id','feature_key']],'feature_entitlement_operation_uq'=>['unique'=>true,'columns'=>['operation_key']],'feature_entitlement_feature_decision_idx'=>['unique'=>false,'columns'=>['feature_key','decision','valid_until']]],
      'feature_entitlement_history'=>['PRIMARY'=>['unique'=>true,'columns'=>['id']],'feature_entitlement_history_revision_uq'=>['unique'=>true,'columns'=>['entitlement_id','entitlement_revision']],'feature_entitlement_history_operation_uq'=>['unique'=>true,'columns'=>['operation_key']],'feature_entitlement_history_subject_idx'=>['unique'=>false,'columns'=>['subject_id','feature_key','created_at']]],
      'entitlement_requests'=>['PRIMARY'=>['unique'=>true,'columns'=>['id']],'entitlement_request_pending_dedup_uq'=>['unique'=>true,'columns'=>['pending_dedup_key']],'entitlement_request_inbox_idx'=>['unique'=>false,'columns'=>['state','company_id','created_at']]],
      'entitlement_request_items'=>['PRIMARY'=>['unique'=>true,'columns'=>['id']],'entitlement_request_item_feature_uq'=>['unique'=>true,'columns'=>['request_id','feature_key']]],
      'entitlement_revisions'=>['PRIMARY'=>['unique'=>true,'columns'=>['subject_id']]],
      'feature_usage_daily'=>['PRIMARY'=>['unique'=>true,'columns'=>['id']],'feature_usage_company_feature_day_uq'=>['unique'=>true,'columns'=>['company_id','feature_key','usage_date']]],
      'signup_feature_intents'=>['PRIMARY'=>['unique'=>true,'columns'=>['id']],'signup_feature_intent_user_feature_uq'=>['unique'=>true,'columns'=>['user_id','feature_key','state']],'signup_feature_intent_company_idx'=>['unique'=>false,'columns'=>['company_id','state']]],
    ];
}

/** @return array<string,array<string,array<string,string>>> */
function tegh_schema40_foreign_key_contract(): array
{
    $fk=static fn(string $columns,string $target,string $targetColumns='id',string $delete='RESTRICT'):array=>['columns'=>$columns,'targetTable'=>$target,'targetColumns'=>$targetColumns,'updateRule'=>'RESTRICT','deleteRule'=>$delete];
    return [
      'feature_dependencies'=>['feature_dependency_feature_fk'=>$fk('feature_key','feature_catalog','feature_key'),'feature_dependency_related_fk'=>$fk('related_feature_key','feature_catalog','feature_key')],
      // MariaDB rejects CHECK constraints that reference a column governed by
      // ON DELETE SET NULL. These scope columns therefore use RESTRICT, while
      // the audited company-deletion service retires and de-scopes the rows
      // before deleting the company. This preserves both the scope CHECK and
      // immutable commercial history on MySQL and MariaDB.
      'entitlement_subjects'=>['entitlement_subject_account_user_fk'=>$fk('account_user_id','users'),'entitlement_subject_company_fk'=>$fk('company_id','companies'),'entitlement_subject_user_fk'=>$fk('user_id','users')],
      'feature_entitlements'=>['feature_entitlement_subject_fk'=>$fk('subject_id','entitlement_subjects'),'feature_entitlement_feature_fk'=>$fk('feature_key','feature_catalog','feature_key'),'feature_entitlement_actor_fk'=>$fk('actor_user_id','users','id','SET NULL')],
      'feature_entitlement_history'=>['feature_entitlement_history_entitlement_fk'=>$fk('entitlement_id','feature_entitlements'),'feature_entitlement_history_subject_fk'=>$fk('subject_id','entitlement_subjects'),'feature_entitlement_history_feature_fk'=>$fk('feature_key','feature_catalog','feature_key'),'feature_entitlement_history_actor_fk'=>$fk('actor_user_id','users','id','SET NULL')],
      'entitlement_requests'=>['entitlement_request_requester_fk'=>$fk('requester_user_id','users'),'entitlement_request_company_fk'=>$fk('company_id','companies'),'entitlement_request_target_user_fk'=>$fk('target_user_id','users'),'entitlement_request_endorser_fk'=>$fk('endorsed_by','users','id','SET NULL'),'entitlement_request_reviewer_fk'=>$fk('reviewed_by','users','id','SET NULL')],
      'entitlement_request_items'=>['entitlement_request_item_request_fk'=>$fk('request_id','entitlement_requests','id','CASCADE'),'entitlement_request_item_feature_fk'=>$fk('feature_key','feature_catalog','feature_key')],
      'entitlement_revisions'=>['entitlement_revision_subject_fk'=>$fk('subject_id','entitlement_subjects')],
      'feature_usage_daily'=>['feature_usage_company_fk'=>$fk('company_id','companies','id','SET NULL'),'feature_usage_feature_fk'=>$fk('feature_key','feature_catalog','feature_key')],
      'signup_feature_intents'=>['signup_feature_intent_user_fk'=>$fk('user_id','users','id','CASCADE'),'signup_feature_intent_feature_fk'=>$fk('feature_key','feature_catalog','feature_key'),'signup_feature_intent_company_fk'=>$fk('company_id','companies','id','SET NULL'),'signup_feature_intent_request_fk'=>$fk('attached_request_id','entitlement_requests','id','SET NULL')],
    ];
}

/** @return array<string,array<string,string>> */
function tegh_schema40_check_contract(): array
{
    return [
      'entitlement_subjects'=>[
        'entitlement_subject_scope_ck'=>"(subject_type='account' AND account_user_id IS NOT NULL AND company_id IS NULL AND user_id IS NULL) OR (subject_type='company' AND account_user_id IS NULL AND company_id IS NOT NULL AND user_id IS NULL) OR (subject_type='company_user' AND account_user_id IS NULL AND company_id IS NOT NULL AND user_id IS NOT NULL) OR (retired_at IS NOT NULL AND account_user_id IS NULL AND company_id IS NULL AND user_id IS NULL)",
      ],
      'feature_entitlements'=>[
        'feature_entitlement_validity_ck'=>'valid_until IS NULL OR valid_from IS NULL OR valid_until>valid_from',
        'feature_entitlement_revision_ck'=>'revision>0',
      ],
      'entitlement_requests'=>[
        'entitlement_request_scope_ck'=>"(target_scope='account' AND company_id IS NULL AND target_user_id IS NULL) OR (target_scope='company' AND company_id IS NOT NULL AND target_user_id IS NULL) OR (target_scope='company_user' AND company_id IS NOT NULL AND target_user_id IS NOT NULL) OR (retired_at IS NOT NULL AND company_id IS NULL)",
      ],
    ];
}

function tegh_schema40_normalize_check(string $clause): string
{
    $clause=strtolower($clause);
    // IONOS MariaDB can expose CHECK_CLAUSE string literals as
    // _utf8mb4\'value\' instead of _utf8mb4'value'.  Both representations
    // describe the same server-created constraint.  Unescape only the quote
    // representation before removing character-set introducers so a valid,
    // empty table is not falsely classified as a malformed partial schema.
    $clause=str_replace("\\'", "'", $clause);
    $clause=(string)preg_replace('/_[a-z0-9]+(?=\')/','',$clause);
    return str_replace(['`','(',')',' '],['','','',''],(string)preg_replace('/\s+/',' ',$clause));
}

function tegh_schema40_check_actual(string $table,string $constraint): ?string
{
    try{
        if(function_exists('schema_startup_contract_rows'))foreach(schema_startup_contract_rows('checks',$table)??[] as $row)if($row['CONSTRAINT_NAME']===$constraint)return (string)$row['CHECK_CLAUSE'];
        $stmt=db()->prepare('SELECT cc.CHECK_CLAUSE FROM information_schema.TABLE_CONSTRAINTS tc JOIN information_schema.CHECK_CONSTRAINTS cc ON cc.CONSTRAINT_SCHEMA=tc.CONSTRAINT_SCHEMA AND cc.CONSTRAINT_NAME=tc.CONSTRAINT_NAME WHERE tc.CONSTRAINT_SCHEMA=DATABASE() AND tc.TABLE_NAME=? AND tc.CONSTRAINT_NAME=? AND tc.CONSTRAINT_TYPE=\'CHECK\' LIMIT 1');
        $stmt->execute([$table,$constraint]);$clause=$stmt->fetchColumn();return $clause===false?null:(string)$clause;
    }catch(PDOException){return null;}
}

function tegh_schema40_check_violation_candidates(string $table,string $clause): int
{
    try{return (int)db()->query('SELECT COUNT(*) FROM `'.$table.'` WHERE NOT ('.$clause.')')->fetchColumn();}
    catch(PDOException){return tegh_schema_table_rows($table);}
}

/** @return array<string,mixed> */
function tegh_schema40_expected_column(string $definition): array
{
    if(!preg_match('/^(.+?)\s+(NOT\s+NULL|NULL)\b/i',$definition,$match))throw new RuntimeException('Schema 40 column definition cannot be inspected.');
    $type=tegh_schema_normalize_type($match[1]);
    $expected=['type'=>$type,'nullable'=>strtoupper(str_replace(' ','',$match[2]))!=='NOTNULL','default'=>null];
    // MariaDB exposes integer display widths while MySQL 8 generally omits
    // them. They are storage-equivalent contracts and must not make a valid
    // fresh install or resumable migration appear malformed.
    if($type==='int')$expected['typeAlternatives']=['int(11)'];
    elseif($type==='intunsigned')$expected['typeAlternatives']=['int(10) unsigned','int(11) unsigned'];
    elseif($type==='bigint')$expected['typeAlternatives']=['bigint(20)'];
    elseif($type==='bigintunsigned')$expected['typeAlternatives']=['bigint(20) unsigned'];
    if(preg_match('/\bDEFAULT\s+(CURRENT_TIMESTAMP|[-]?[0-9]+|\'[^\']*\')/i',$definition,$default)){$value=tegh_schema_normalize_default($default[1]);$expected['default']=$value;if($value==='current_timestamp')$expected['defaultAlternatives']=['current_timestamp()'];}
    if(str_contains(strtoupper($definition),'AUTO_INCREMENT'))$expected['extra']='auto_increment';
    elseif(str_contains(strtoupper($definition),'ON UPDATE CURRENT_TIMESTAMP'))$expected['extra']='on update current_timestamp';
    return $expected;
}

function tegh_schema40_missing_column_repairable(string $definition,int $rows): bool
{
    if($rows===0)return true;
    $expected=tegh_schema40_expected_column($definition);
    return ($expected['nullable']??false)===true||($expected['default']??null)!==null;
}

function tegh_schema40_duplicate_candidates(string $table,array $columns): int
{
    foreach($columns as $column)if(!schema_column_exists($table,$column))return 0;
    $quoted=array_map(static fn(string $column):string=>'`'.$column.'`',$columns);$nonnull=implode(' AND ',array_map(static fn(string $column):string=>'`'.$column.'` IS NOT NULL',$columns));
    $sql='SELECT 1 FROM `'.$table.'`'.($nonnull!==''?' WHERE '.$nonnull:'').' GROUP BY '.implode(',',$quoted).' HAVING COUNT(*)>1 LIMIT 1';return db()->query($sql)->fetchColumn()===false?0:1;
}

function tegh_schema40_orphan_candidates(string $table,array $contract): int
{
    $columns=explode(',',$contract['columns']);$targets=explode(',',$contract['targetColumns']);$join=[];$nonnull=[];
    foreach($columns as $column)if(!schema_column_exists($table,$column))return 0;
    foreach($columns as $column)$nonnull[]='c.`'.$column.'` IS NOT NULL';
    if(!schema_table_exists($contract['targetTable']))return (int)db()->query('SELECT COUNT(*) FROM `'.$table.'` c WHERE '.implode(' AND ',$nonnull))->fetchColumn();
    foreach($targets as $column)if(!schema_column_exists($contract['targetTable'],$column))return (int)db()->query('SELECT COUNT(*) FROM `'.$table.'` c WHERE '.implode(' AND ',$nonnull))->fetchColumn();
    foreach($columns as $index=>$column)$join[]='c.`'.$column.'`=p.`'.$targets[$index].'`';
    $targetFirst=$targets[0];$sql='SELECT COUNT(*) FROM `'.$table.'` c LEFT JOIN `'.$contract['targetTable'].'` p ON '.implode(' AND ',$join).' WHERE '.implode(' AND ',$nonnull).' AND p.`'.$targetFirst.'` IS NULL';return (int)db()->query($sql)->fetchColumn();
}

/** @return array<string,mixed> */
function tegh_schema40_status(): array
{
    $issues=[];$present=0;
    $definitions=tegh_schema40_column_ddl();
    foreach(tegh_schema40_required_columns() as $table=>$columns){
        if(!schema_table_exists($table)){
            $issues[]=['kind'=>'missing_table','object'=>$table,'expected'=>'Schema 40 canonical table','actual'=>'missing','populated'=>false,'repairable'=>true];
            continue;
        }
        $present++;$rows=tegh_schema_table_rows($table);
        $stmt=db()->prepare('SELECT ENGINE,TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? LIMIT 1');
        $stmt->execute([$table]);$properties=$stmt->fetch()?:[];
        if(strtoupper((string)($properties['ENGINE']??''))!=='INNODB'||strtolower((string)($properties['TABLE_COLLATION']??''))!=='utf8mb4_unicode_ci'){
            $issues[]=['kind'=>'table_contract','object'=>$table,'expected'=>'InnoDB / utf8mb4_unicode_ci','actual'=>$properties,'populated'=>$rows>0,'repairable'=>$rows===0];
        }
        foreach($columns as $column){$definition=$definitions[$table][$column];$actual=tegh_schema_column_actual($table,$column);$expected=tegh_schema40_expected_column($definition);
            if($actual===null){$repairable=tegh_schema40_missing_column_repairable($definition,$rows);$issues[]=['kind'=>'missing_column','object'=>$table.'.'.$column,'expected'=>$expected,'actual'=>'missing','populated'=>$rows>0,'repairable'=>$repairable];}
            elseif(!tegh_schema_contract_equal($expected,$actual))$issues[]=['kind'=>'column_contract','object'=>$table.'.'.$column,'expected'=>$expected,'actual'=>$actual,'populated'=>$rows>0,'repairable'=>$rows===0];
        }
    }
    foreach(tegh_schema40_index_contract() as $table=>$indexes)if(schema_table_exists($table))foreach($indexes as $index=>$expected){$actual=tegh_schema_index_actual($table,$index);$duplicates=$expected['unique']?tegh_schema40_duplicate_candidates($table,$expected['columns']):0;
        if($actual===null)$issues[]=['kind'=>'missing_index','object'=>$table.'.'.$index,'expected'=>$expected,'actual'=>'missing','duplicateCandidates'=>$duplicates,'repairable'=>$duplicates===0];
        elseif(!tegh_schema_contract_equal($expected,$actual))$issues[]=['kind'=>'index_contract','object'=>$table.'.'.$index,'expected'=>$expected,'actual'=>$actual,'repairable'=>false];
    }
    foreach(tegh_schema40_foreign_key_contract() as $table=>$foreignKeys)if(schema_table_exists($table))foreach($foreignKeys as $name=>$expected){$actual=tegh_schema_foreign_key_actual($table,$name);$orphans=tegh_schema40_orphan_candidates($table,$expected);
        if($actual===null)$issues[]=['kind'=>'missing_foreign_key','object'=>$table.'.'.$name,'expected'=>$expected,'actual'=>'missing','orphanCandidates'=>$orphans,'repairable'=>$orphans===0];
        elseif(!tegh_schema_contract_equal($expected,$actual))$issues[]=['kind'=>'foreign_key_contract','object'=>$table.'.'.$name,'expected'=>$expected,'actual'=>$actual,'orphanCandidates'=>$orphans,'repairable'=>false];
    }
    foreach(tegh_schema40_check_contract() as $table=>$checks)if(schema_table_exists($table))foreach($checks as $name=>$expected){$actual=tegh_schema40_check_actual($table,$name);$violations=tegh_schema40_check_violation_candidates($table,$expected);
        if($actual===null)$issues[]=['kind'=>'missing_check','object'=>$table.'.'.$name,'expected'=>$expected,'actual'=>'missing','violationCandidates'=>$violations,'repairable'=>$violations===0];
        elseif(tegh_schema40_normalize_check($expected)!==tegh_schema40_normalize_check($actual))$issues[]=['kind'=>'check_contract','object'=>$table.'.'.$name,'expected'=>$expected,'actual'=>$actual,'violationCandidates'=>$violations,'repairable'=>false];
        elseif($violations>0)$issues[]=['kind'=>'check_data_violation','object'=>$table.'.'.$name,'expected'=>0,'actual'=>$violations,'repairable'=>false];
    }
    if(schema_table_exists('entitlement_subjects')){
        $invalid=(int)db()->query("SELECT COUNT(*) FROM entitlement_subjects WHERE
          (retired_at IS NULL AND subject_type='account' AND (account_user_id IS NULL OR company_id IS NOT NULL OR user_id IS NOT NULL)) OR
          (retired_at IS NULL AND subject_type='company' AND (company_id IS NULL OR account_user_id IS NOT NULL OR user_id IS NOT NULL)) OR
          (retired_at IS NULL AND subject_type='company_user' AND (company_id IS NULL OR user_id IS NULL OR account_user_id IS NOT NULL)) OR
          (retired_at IS NOT NULL AND (account_user_id IS NOT NULL OR company_id IS NOT NULL OR user_id IS NOT NULL))")->fetchColumn();
        if($invalid>0)$issues[]=['kind'=>'subject_scope_leakage','object'=>'entitlement_subjects','expected'=>0,'actual'=>$invalid,'repairable'=>false];
    }
    $cycle=tegh_feature_dependency_cycle();
    if($cycle!==[])$issues[]=['kind'=>'dependency_cycle','object'=>'feature_dependencies','expected'=>'acyclic requires graph','actual'=>$cycle,'repairable'=>false];
    if(schema_table_exists('feature_catalog')){
        $catalogStmt=db()->prepare('SELECT 1 FROM feature_catalog WHERE feature_key=? LIMIT 1');
        foreach(array_keys(tegh_feature_seed_catalog()) as $featureKey){$catalogStmt->execute([$featureKey]);if(!$catalogStmt->fetchColumn())$issues[]=['kind'=>'missing_catalog_seed','object'=>'feature_catalog.'.$featureKey,'expected'=>'registered','actual'=>'missing','repairable'=>true];}
    }
    if(schema_table_exists('feature_dependencies')&&schema_table_exists('feature_catalog')){
        $dependencyStmt=db()->prepare('SELECT 1 FROM feature_dependencies WHERE feature_key=? AND related_feature_key=? AND relation_type=? LIMIT 1');
        foreach(tegh_feature_seed_dependencies() as [$feature,$related,$relation]){$dependencyStmt->execute([$feature,$related,$relation]);if(!$dependencyStmt->fetchColumn())$issues[]=['kind'=>'missing_dependency_seed','object'=>$feature.' '.$relation.' '.$related,'expected'=>'registered','actual'=>'missing','repairable'=>true];}
    }
    if(schema_table_exists('feature_entitlements')&&schema_table_exists('entitlement_subjects')&&schema_table_exists('companies')){
        $base=['core.accounting','audit.basic','banking.manual_reconciliation','tegh.ask.base'];
        $legacyPreserved=['module.payroll','module.document_intake','module.collections','module.financial_analysis'];
        $missingProjection=0;
        foreach(db()->query('SELECT id FROM companies WHERE active=1')->fetchAll() as $company){
            foreach($base as $feature){$q=db()->prepare("SELECT 1 FROM entitlement_subjects s JOIN feature_entitlements e ON e.subject_id=s.id WHERE s.subject_type='company' AND s.company_id=? AND e.feature_key=? AND e.decision='enabled' LIMIT 1");$q->execute([$company['id'],$feature]);if(!$q->fetchColumn())$missingProjection++;}
            $migrated=db()->prepare("SELECT 1 FROM entitlement_subjects s JOIN feature_entitlements e ON e.subject_id=s.id WHERE s.subject_type='company' AND s.company_id=? AND e.source='migration' LIMIT 1");$migrated->execute([$company['id']]);
            if($migrated->fetchColumn())foreach($legacyPreserved as $feature){$q=db()->prepare("SELECT 1 FROM entitlement_subjects s JOIN feature_entitlements e ON e.subject_id=s.id WHERE s.subject_type='company' AND s.company_id=? AND e.feature_key=? AND e.decision='enabled' LIMIT 1");$q->execute([$company['id'],$feature]);if(!$q->fetchColumn())$missingProjection++;}
        }
        if($missingProjection>0)$issues[]=['kind'=>'compatibility_projection_missing','object'=>'feature_entitlements','expected'=>0,'actual'=>$missingProjection,'repairable'=>true];
    }
    return ['ready'=>$issues===[],'issues'=>$issues,'presentTableCount'=>$present,'expectedTableCount'=>count(tegh_schema40_required_columns()),'dependencyCycle'=>$cycle,
        'entitlementMode'=>tegh_entitlement_mode(),'enforcementActivated'=>tegh_entitlement_mode()===TEGH_ENTITLEMENT_MODE_ENFORCED];
}

function tegh_schema40_ensure_tables(): void
{
    foreach(tegh_schema40_table_sql() as $sql)db()->exec($sql);
}

function tegh_schema40_repair_table(string $table): void
{
    $sql=tegh_schema40_table_sql()[$table]??null;$definitions=tegh_schema40_column_ddl()[$table]??null;
    if($sql===null||$definitions===null)throw new RuntimeException('Unknown Schema 40 table repair step.');
    if(!schema_table_exists($table)){db()->exec($sql);return;}
    $rows=tegh_schema_table_rows($table);$properties=db()->prepare('SELECT ENGINE,TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? LIMIT 1');$properties->execute([$table]);$actualProperties=$properties->fetch()?:[];
    if(strtoupper((string)($actualProperties['ENGINE']??''))!=='INNODB'||strtolower((string)($actualProperties['TABLE_COLLATION']??''))!=='utf8mb4_unicode_ci'){
        if($rows>0)throw new RuntimeException('Populated Schema 40 table '.$table.' has a non-canonical engine or collation.');
        db()->exec("ALTER TABLE `$table` ENGINE=InnoDB");db()->exec("ALTER TABLE `$table` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    }
    $deferredAuto=[];
    foreach($definitions as $column=>$definition){$actual=tegh_schema_column_actual($table,$column);$expected=tegh_schema40_expected_column($definition);
        if($actual===null){
            if(!tegh_schema40_missing_column_repairable($definition,$rows))throw new RuntimeException('Populated Schema 40 table '.$table.' is missing required provenance column '.$column.'.');
            if(str_contains(strtoupper($definition),'AUTO_INCREMENT')){$without=preg_replace('/\s+AUTO_INCREMENT/i','',$definition);schema_add_column($table,$column,(string)$without);$deferredAuto[$column]=$definition;}
            else schema_add_column($table,$column,$definition);
        }elseif(!tegh_schema_contract_equal($expected,$actual)){
            if($rows>0)throw new RuntimeException('Populated Schema 40 column '.$table.'.'.$column.' has a non-canonical definition.');
            if(str_contains(strtoupper($definition),'AUTO_INCREMENT'))$deferredAuto[$column]=$definition;
            else db()->exec("ALTER TABLE `$table` MODIFY COLUMN `$column` $definition");
        }
    }
    foreach(tegh_schema40_index_contract()[$table]??[] as $index=>$expected){$actual=tegh_schema_index_actual($table,$index);if($actual!==null){if(!tegh_schema_contract_equal($expected,$actual))throw new RuntimeException('Schema 40 index '.$table.'.'.$index.' has a non-canonical contract.');continue;}
        if($expected['unique']&&tegh_schema40_duplicate_candidates($table,$expected['columns'])>0)throw new RuntimeException('Duplicate populated values prevent the required Schema 40 index '.$table.'.'.$index.'.');
        $columns=implode(',',array_map(static fn(string $column):string=>'`'.$column.'`',$expected['columns']));if($index==='PRIMARY')db()->exec("ALTER TABLE `$table` ADD PRIMARY KEY ($columns)");else schema_add_index($table,$index,$columns,(bool)$expected['unique']);
    }
    foreach($deferredAuto as $column=>$definition)db()->exec("ALTER TABLE `$table` MODIFY COLUMN `$column` $definition");
    foreach(tegh_schema40_foreign_key_contract()[$table]??[] as $name=>$expected){$actual=tegh_schema_foreign_key_actual($table,$name);if($actual!==null){if(!tegh_schema_contract_equal($expected,$actual))throw new RuntimeException('Schema 40 foreign key '.$table.'.'.$name.' has a non-canonical contract.');continue;}
        $orphans=tegh_schema40_orphan_candidates($table,$expected);if($orphans>0)throw new RuntimeException('Orphaned populated rows prevent the required Schema 40 foreign key '.$table.'.'.$name.'.');
        $columns=implode(',',array_map(static fn(string $column):string=>'`'.$column.'`',explode(',',$expected['columns'])));$targetColumns=implode(',',array_map(static fn(string $column):string=>'`'.$column.'`',explode(',',$expected['targetColumns'])));
        db()->exec("ALTER TABLE `$table` ADD CONSTRAINT `$name` FOREIGN KEY ($columns) REFERENCES `{$expected['targetTable']}` ($targetColumns) ON UPDATE {$expected['updateRule']} ON DELETE {$expected['deleteRule']}");
    }
    foreach(tegh_schema40_check_contract()[$table]??[] as $name=>$expected){$actual=tegh_schema40_check_actual($table,$name);if($actual!==null){if(tegh_schema40_normalize_check($expected)!==tegh_schema40_normalize_check($actual))throw new RuntimeException('Schema 40 check '.$table.'.'.$name.' has a non-canonical contract.');continue;}
        $violations=tegh_schema40_check_violation_candidates($table,$expected);if($violations>0)throw new RuntimeException('Populated rows violate the required Schema 40 check '.$table.'.'.$name.'.');
        db()->exec("ALTER TABLE `$table` ADD CONSTRAINT `$name` CHECK ($expected)");
    }
}

function tegh_schema40_table_contract_ready(string $table): bool
{
    $structural=['missing_table','table_contract','missing_column','column_contract','missing_index','index_contract','missing_foreign_key','foreign_key_contract','missing_check','check_contract','check_data_violation'];
    foreach(tegh_schema40_status()['issues'] as $issue)if(in_array((string)$issue['kind'],$structural,true)&&((string)$issue['object']===$table||str_starts_with((string)$issue['object'],$table.'.')))return false;
    return true;
}

/** @return array<string,mixed> */
function tegh_schema40_preflight(): array
{
    $marker=current_database_schema_version();$levels=tegh_schema_structural_levels();$schema39=(bool)($levels[39]??false);$status=tegh_schema40_status();
    $state='unsupported_or_unsafe';$label='Unsupported or unsafe database state';$retry=false;$mutation=true;$schema39Preflight=null;
    if($marker>40){$state='newer_schema';$label='Database is newer than this release';$mutation=false;}
    elseif(!$schema39){
        $schema39Preflight=tegh_schema39_preflight();$state='schema39_'.$schema39Preflight['state'];$label='Schema 39 prerequisite: '.$schema39Preflight['stateLabel'];$retry=(bool)$schema39Preflight['retrySafe'];
    }elseif($marker===40&&$status['ready']){$state='complete_schema_40';$label='Database is already up to date';$retry=true;$mutation=false;}
    elseif($marker===40){$unsafe=array_filter($status['issues'],static fn(array $issue):bool=>empty($issue['repairable']));$state='marker_40_incomplete';$label=$unsafe?'Schema marker is 40 but the entitlement contract is malformed':'Schema marker is 40 but entitlement structures are incomplete';$retry=$unsafe===[];}
    elseif($status['ready']){$state='schema_40_objects_stale_marker';$label='Schema 40 objects are complete but the marker is stale';$retry=true;}
    elseif($status['presentTableCount']===0){$state='complete_schema_39';$label='Complete Schema 39 is eligible for the Schema 40 cumulative upgrade';$retry=true;}
    else{
        $unsafe=array_filter($status['issues'],static fn(array $issue):bool=>empty($issue['repairable']));
        $state='partial_schema_40';$label=$unsafe?'Schema 40 contains a malformed partial contract':'Schema 40 was partially applied and can resume';$retry=$unsafe===[];
    }
    $capabilities=tegh_database_upgrade_capabilities();if($mutation&&(!$capabilities['privilegesReady']||!$capabilities['advisoryLockSupported']))$retry=false;
    $lastStep=null;if(schema_table_exists('database_migration_events')){$q=db()->query("SELECT migration_id,state,request_reference,started_at,completed_at FROM database_migration_events WHERE migration_id LIKE 'schema40.%' ORDER BY event_id DESC LIMIT 1");$lastStep=$q->fetch()?:null;}
    $structuralVersion=$status['ready']?40:($schema39?39:(int)($schema39Preflight['structuralVersion']??0));
    return ['state'=>$state,'stateLabel'=>$label,'markerVersion'=>$marker,'structuralVersion'=>$structuralVersion,'expectedSchemaVersion'=>40,
        'ready'=>$state==='complete_schema_40','retrySafe'=>$retry,'mutationRequired'=>$mutation,'schema39Ready'=>$schema39,
        'contract'=>$status,'capabilities'=>$capabilities,'privateRuntime'=>tegh_private_runtime_status(),'lastMigrationEvent'=>$lastStep,
        'entitlementMode'=>$status['ready']?tegh_entitlement_mode():TEGH_ENTITLEMENT_MODE_SHADOW,
        'build'=>SR_ACCOUNTAX_BUILD,'version'=>SR_ACCOUNTAX_VERSION,'requestReference'=>request_id(),'checkedAt'=>gmdate('c')];
}

function tegh_schema40_private_diagnostic(array $preflight): void
{
    $event=['requestId'=>request_id(),'occurredAt'=>gmdate('c'),'source'=>'schema40_preflight','route'=>'startup/schema40-preflight','httpStatus'=>200,
        'errorCode'=>'schema40_preflight','publicMessage'=>(string)$preflight['stateLabel'],'context'=>system_incident_clean_context($preflight)];
    system_incident_write_private_log($event);
}

function tegh_schema40_mark_checkpoint(string $key,string $value): void
{
    db()->prepare('INSERT INTO app_meta (meta_key,meta_value) VALUES (?,?) ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)')->execute([$key,$value]);
}

function tegh_schema40_meta_value(string $key): ?string
{
    $stmt=db()->prepare('SELECT meta_value FROM app_meta WHERE meta_key=? LIMIT 1');$stmt->execute([$key]);$value=$stmt->fetchColumn();return $value===false?null:(string)$value;
}

/** @return array<string,mixed> */
function tegh_schema40_upgrade(array $user,bool $backupConfirmed): array
{
    $initial=tegh_schema40_preflight();$previous=(int)$initial['markerVersion'];$steps=[];
    if($initial['ready'])return ['ok'=>true,'alreadyUpToDate'=>true,'message'=>'Database is already up to date','previousSchema'=>40,'schemaVersion'=>40,'steps'=>[],'preflight'=>$initial,
        'entitlementMode'=>tegh_entitlement_mode(),'enforcementActivationRequired'=>tegh_entitlement_mode()!==TEGH_ENTITLEMENT_MODE_ENFORCED];
    if(!$backupConfirmed)fail('Confirm the database, website files and private storage backup before starting the upgrade.',409,'database_backup_required');
    if(!$initial['retrySafe'])fail('The protected preflight found an unsupported or unsafe database state. View the diagnostic before retrying.',409,'schema_upgrade_unsafe');
    if(!$initial['schema39Ready']){
        $schema39=tegh_schema39_upgrade($user,true);$steps=array_merge($steps,(array)($schema39['steps']??[]));
    }
    $lock=(int)db()->query("SELECT GET_LOCK('".TEGH_DATABASE_UPGRADE_LOCK."',2)")->fetchColumn();
    if($lock!==1)fail('Another Tegh database upgrade is still running. Wait a moment and retry.',409,'schema_upgrade_busy');
    try{
        $fresh=tegh_schema40_preflight();if(!$fresh['retrySafe']&&!$fresh['ready'])throw new RuntimeException('Schema 40 preflight found an unsupported or unsafe partial contract.');
        if($fresh['ready'])return ['ok'=>true,'alreadyUpToDate'=>true,'message'=>'Database is already up to date','previousSchema'=>$previous,'schemaVersion'=>40,'steps'=>$steps,'preflight'=>$fresh,
            'entitlementMode'=>tegh_entitlement_mode(),'enforcementActivationRequired'=>tegh_entitlement_mode()!==TEGH_ENTITLEMENT_MODE_ENFORCED];
        tegh_migration_ledger_ensure();
        foreach(tegh_schema40_table_sql() as $table=>$sql){
            tegh_run_migration_step('schema40.5400.table.'.$table,static fn()=>tegh_schema40_repair_table($table),static fn():bool=>tegh_schema40_table_contract_ready($table),$steps);
        }
        tegh_run_migration_step('schema40.5400.feature_catalog',static fn()=>tegh_feature_seed(),static fn():bool=>(int)db()->query('SELECT COUNT(*) FROM feature_catalog')->fetchColumn()>=count(tegh_feature_seed_catalog())&&tegh_feature_dependency_cycle()===[],$steps);
        tegh_run_migration_step('schema40.5400.compatibility_projection',static fn()=>tegh_schema40_seed_existing_access(),static fn():bool=>tegh_entitlement_shadow_parity()['passed'],$steps);
        tegh_run_migration_step('schema40.5400.shadow_mode',static function():void{tegh_schema40_set_mode(TEGH_ENTITLEMENT_MODE_SHADOW);tegh_schema40_mark_checkpoint('release_checkpoint_5400','passed');},static fn():bool=>tegh_entitlement_mode()===TEGH_ENTITLEMENT_MODE_SHADOW,$steps);
        $status=tegh_schema40_status();if(!$status['ready'])throw new RuntimeException('Schema 40 post-migration verification is incomplete.');
        tegh_run_migration_step('schema40.adopt_marker',static function():void{tegh_mark_schema_version(40);tegh_schema40_mark_checkpoint('schema_v40_data_ready','1');},static fn():bool=>current_database_schema_version()===40&&tegh_schema40_status()['ready'],$steps);
        system_incident_write_private_log(['requestId'=>request_id(),'occurredAt'=>gmdate('c'),'source'=>'schema40_entitlements','route'=>'startup/migrate','httpStatus'=>200,'errorCode'=>'schema_upgrade_completed','publicMessage'=>'Schema 40 upgrade completed.','context'=>system_incident_clean_context(['actorUserId'=>(string)$user['id'],'previousSchema'=>$previous,'resultingSchema'=>40,'steps'=>$steps,'accountingTransactionsPosted'=>0])]);
        $after=tegh_schema40_preflight();return ['ok'=>true,'alreadyUpToDate'=>false,'message'=>'Upgrade successful','previousSchema'=>$previous,'schemaVersion'=>40,'steps'=>$steps,'preflight'=>$after,
            'entitlementMode'=>TEGH_ENTITLEMENT_MODE_SHADOW,'enforcementActivationRequired'=>true,
            'nextAction'=>'Review the protected shadow parity matrix, then explicitly activate enforcement with recent authentication.'];
    }catch(Throwable $error){
        record_system_incident('Schema 40 upgrade could not be completed. Schema 39 core accounting remains available; entitlement functionality is unavailable.',500,'schema40_upgrade_failed',$error,['source'=>'schema40_entitlements','completedSteps'=>$steps,'initialPreflight'=>$initial]);throw $error;
    }finally{try{db()->query("SELECT RELEASE_LOCK('".TEGH_DATABASE_UPGRADE_LOCK."')");}catch(Throwable){}}
}

function handle_tegh_schema40_preflight(): never
{
    require_method('GET');tegh_require_platform_owner();$result=tegh_schema40_preflight();tegh_schema40_private_diagnostic($result);json_response(['ok'=>true,'preflight'=>$result]);
}

function handle_tegh_schema40_diagnostic(): never
{
    require_method('GET');tegh_require_platform_owner();$result=tegh_schema40_preflight();tegh_schema40_private_diagnostic($result);$events=[];
    if(schema_table_exists('database_migration_events')){$stmt=db()->query('SELECT migration_id,migration_checksum,state,started_at,completed_at,request_reference,build_number,details_json FROM database_migration_events ORDER BY event_id DESC LIMIT 150');foreach($stmt->fetchAll() as $row){$row['details']=json_decode((string)$row['details_json'],true)?:[];unset($row['details_json']);$events[]=$row;}}
    json_response(['ok'=>true,'diagnostic'=>$result,'migrationEvents'=>$events]);
}

function handle_tegh_schema40_upgrade(): never
{
    require_method('POST');$user=tegh_require_platform_owner();require_csrf();$input=request_json();@ignore_user_abort(true);@set_time_limit(85);
    try{json_response(tegh_schema40_upgrade($user,!empty($input['backupConfirmed'])));}catch(Throwable $error){
        error_log('Tegh Schema 40 request='.request_id().' class='.$error::class.' message='.system_incident_redact_text($error->getMessage(),1000));
        fail('Database upgrade could not be completed. No accounting entries were changed. Structural preparation may be partial; Schema 39 core accounting remains available when separately verified. Give this request reference to the Platform Owner: '.request_id().'.',500,'schema_upgrade_failed',false);
    }
}
