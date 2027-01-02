<?php
declare(strict_types=1);

// Stage B: Schema upgrades v33 to v39 (AI storage, agents, AP/AR, analysis, payroll tax, delivery and close) with their status checks. Moved unchanged from migrations.php, which loads this file.

function ai_additive_schema_requirements(): array
{
    return [
        'tables'=>[
            'ai_agent_action_authorizations','ai_agent_result_sets','ai_agent_tasks',
            'ai_agent_learning_events','ai_agent_learned_rules','ai_agent_improvements','ai_agent_behavior_versions','ai_agent_review_runs',
            'ai_agent_conversations','ai_agent_memories','ai_agent_memory_history','ai_agent_plans',
        ],
        'columns'=>[
            'ai_agent_action_authorizations'=>['conversation_id','plan_id','task_id','operation_key','result_status','result_json'],
            'ai_agent_tasks'=>['conversation_id','plan_id'],
            'ai_agent_result_sets'=>['conversation_id'],
        ],
        'indexes'=>[
            'ai_agent_action_authorizations'=>['ai_action_company_user_idx','ai_action_status_idx','ai_action_operation_key_idx','ai_action_conversation_idx'],
            'ai_agent_result_sets'=>['ai_result_company_user_idx','ai_result_expiry_idx'],
            'ai_agent_tasks'=>['ai_task_company_user_idx','ai_task_status_idx'],
            'ai_agent_learning_events'=>['ai_learning_company_created_idx','ai_learning_company_action_idx','ai_learning_company_fingerprint_idx'],
            'ai_agent_learned_rules'=>['ai_rules_company_status_idx','ai_rules_company_pattern_idx'],
            'ai_agent_improvements'=>['ai_improvements_company_fingerprint_uq','ai_improvements_company_status_idx'],
            'ai_agent_behavior_versions'=>['ai_behavior_company_version_uq','ai_behavior_company_active_idx'],
            'ai_agent_review_runs'=>['ai_review_company_created_idx'],
            'ai_agent_conversations'=>['ai_conversation_company_user_idx','ai_conversation_expiry_idx'],
            'ai_agent_memories'=>['ai_memory_company_type_idx','ai_memory_company_key_idx','ai_memory_user_idx'],
            'ai_agent_memory_history'=>['ai_memory_history_memory_idx','ai_memory_history_company_idx'],
            'ai_agent_plans'=>['ai_plan_company_user_idx','ai_plan_conversation_idx','ai_plan_expiry_idx'],
        ],
    ];
}

function ai_additive_schema_status(): array
{
    $requirements=ai_additive_schema_requirements();$missingTables=[];$missingColumns=[];$missingIndexes=[];
    foreach($requirements['tables'] as $table)if(!schema_table_exists($table))$missingTables[]=$table;
    foreach($requirements['columns'] as $table=>$columns){
        if(!schema_table_exists($table))continue;
        foreach($columns as $column)if(!schema_column_exists($table,$column))$missingColumns[]=$table.'.'.$column;
    }
    foreach($requirements['indexes'] as $table=>$indexes){
        if(!schema_table_exists($table))continue;
        foreach($indexes as $index)if(!schema_index_exists($table,$index))$missingIndexes[]=$table.'.'.$index;
    }
    return [
        'ready'=>!$missingTables&&!$missingColumns&&!$missingIndexes,
        'missingTables'=>$missingTables,'missingColumns'=>$missingColumns,'missingIndexes'=>$missingIndexes,
    ];
}

function ai_additive_schema_ready(): bool
{
    return (bool)ai_additive_schema_status()['ready'];
}

/**
 * Repair only the additive Tegh AI structures already defined by Schema 34.
 * This intentionally does not change the schema version marker or mutate any
 * accounting, bank, journal, invoice, bill, customer or vendor table.
 */
function ensure_schema34_ai_storage(?array $actor=null): array
{
    if(!schema_table_exists('companies')||!schema_table_exists('users')){
        throw new RuntimeException('Core company/user tables are unavailable; AI-only repair cannot run safely.');
    }
    $before=ai_additive_schema_status();

    // Schema 27/29 AI foundations are additive too. Re-create them only when a
    // production database carries a Schema 34 marker but missed those objects.
    db()->exec("CREATE TABLE IF NOT EXISTS ai_agent_action_authorizations (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL, user_id VARCHAR(64) NOT NULL,
      action_type VARCHAR(60) NOT NULL, payload_json LONGTEXT NOT NULL, payload_hash CHAR(64) NOT NULL,
      status ENUM('pending','authorized','completed','expired','cancelled') NOT NULL DEFAULT 'pending',
      expires_at DATETIME NOT NULL, authorized_at DATETIME NULL, completed_at DATETIME NULL, journal_entry_id VARCHAR(64) NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY ai_action_company_user_idx (company_id,user_id,created_at), KEY ai_action_status_idx (status,expires_at),
      CONSTRAINT ai_action_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT ai_action_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS ai_agent_result_sets (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL, user_id VARCHAR(64) NOT NULL, kind VARCHAR(40) NOT NULL,
      query_json LONGTEXT NOT NULL, record_ids_json LONGTEXT NOT NULL, selected_ids_json LONGTEXT NOT NULL, status_snapshot_json LONGTEXT NOT NULL,
      expires_at DATETIME NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY ai_result_company_user_idx (company_id,user_id,updated_at), KEY ai_result_expiry_idx (expires_at),
      CONSTRAINT ai_result_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT ai_result_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS ai_agent_tasks (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL, user_id VARCHAR(64) NOT NULL, action_id VARCHAR(120) NOT NULL, intent VARCHAR(500) NOT NULL,
      module VARCHAR(80) NOT NULL DEFAULT '', workflow_state VARCHAR(60) NOT NULL DEFAULT 'active', collected_json LONGTEXT NOT NULL, missing_json LONGTEXT NOT NULL,
      result_set_id VARCHAR(64) NULL, pending_confirmation_id VARCHAR(64) NULL,
      status ENUM('active','waiting_input','waiting_confirmation','suspended','cancelled','completed') NOT NULL DEFAULT 'active',
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY ai_task_company_user_idx (company_id,user_id,updated_at), KEY ai_task_status_idx (status,updated_at),
      CONSTRAINT ai_task_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT ai_task_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT ai_task_result_fk FOREIGN KEY (result_set_id) REFERENCES ai_agent_result_sets(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    ensure_v33_ai_learning_schema();
    ensure_v34_human_agent_schema();

    // CREATE TABLE IF NOT EXISTS does not repair indexes on partially-created
    // tables, so explicitly ensure every Schema-34 AI index used by the app.
    $indexSpecs=[
      ['ai_agent_action_authorizations','ai_action_company_user_idx','company_id,user_id,created_at',false],
      ['ai_agent_action_authorizations','ai_action_status_idx','status,expires_at',false],
      ['ai_agent_action_authorizations','ai_action_operation_key_idx','operation_key',false],
      ['ai_agent_action_authorizations','ai_action_conversation_idx','company_id,user_id,conversation_id,created_at',false],
      ['ai_agent_result_sets','ai_result_company_user_idx','company_id,user_id,updated_at',false],['ai_agent_result_sets','ai_result_expiry_idx','expires_at',false],
      ['ai_agent_tasks','ai_task_company_user_idx','company_id,user_id,updated_at',false],['ai_agent_tasks','ai_task_status_idx','status,updated_at',false],
      ['ai_agent_learning_events','ai_learning_company_created_idx','company_id,created_at',false],
      ['ai_agent_learning_events','ai_learning_company_action_idx','company_id,action_id(96),created_at',false],
      ['ai_agent_learning_events','ai_learning_company_fingerprint_idx','company_id,command_fingerprint,created_at',false],
      ['ai_agent_learned_rules','ai_rules_company_status_idx','company_id,status,confidence_bps',false],
      ['ai_agent_learned_rules','ai_rules_company_pattern_idx','company_id,pattern_type,pattern_value(64)',false],
      ['ai_agent_improvements','ai_improvements_company_fingerprint_uq','company_id,evidence_fingerprint',true],
      ['ai_agent_improvements','ai_improvements_company_status_idx','company_id,status,created_at',false],
      ['ai_agent_behavior_versions','ai_behavior_company_version_uq','company_id,version_number',true],
      ['ai_agent_behavior_versions','ai_behavior_company_active_idx','company_id,active,version_number',false],
      ['ai_agent_review_runs','ai_review_company_created_idx','company_id,created_at',false],
      ['ai_agent_conversations','ai_conversation_company_user_idx','company_id,user_id,status,updated_at',false],['ai_agent_conversations','ai_conversation_expiry_idx','expires_at',false],
      ['ai_agent_memories','ai_memory_company_type_idx','company_id,memory_type,status,confidence_bps',false],
      ['ai_agent_memories','ai_memory_company_key_idx','company_id,normalized_key(64),scope_type,scope_key(32)',false],
      ['ai_agent_memories','ai_memory_user_idx','company_id,user_id,memory_type,status',false],
      ['ai_agent_memory_history','ai_memory_history_memory_idx','memory_id,created_at',false],['ai_agent_memory_history','ai_memory_history_company_idx','company_id,created_at',false],
      ['ai_agent_plans','ai_plan_company_user_idx','company_id,user_id,status,updated_at',false],['ai_agent_plans','ai_plan_conversation_idx','conversation_id,created_at',false],['ai_agent_plans','ai_plan_expiry_idx','expires_at',false],
    ];
    foreach($indexSpecs as [$table,$index,$columns,$unique])if(schema_table_exists($table))schema_add_index($table,$index,$columns,$unique);

    $after=ai_additive_schema_status();$stamp=gmdate('c');
    try{
        if(schema_table_exists('app_meta')){
            $value=json_encode(['at'=>$stamp,'actorUserId'=>$actor['id']??null,'ready'=>$after['ready'],'before'=>$before,'after'=>$after],JSON_UNESCAPED_SLASHES|JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
            db()->prepare("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v34_ai_storage_repair_last',?) ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)")->execute([$value]);
        }
    }catch(Throwable $logError){error_log('Tegh AI storage repair metadata log failed: '.$logError->getMessage());}
    error_log('Tegh Schema 34 AI storage repair '.($after['ready']?'completed':'incomplete').' at '.$stamp);
    return ['before'=>$before,'after'=>$after,'schemaVersion'=>current_database_schema_version(),'accountingDataAffected'=>false];
}

/** Schema 33: tenant-scoped Tegh AI learning, evaluation and behavior versioning. */
function ensure_v33_ai_learning_schema(): void
{
    db()->exec("CREATE TABLE IF NOT EXISTS ai_agent_learning_events (
      id VARCHAR(64) PRIMARY KEY,
      company_id VARCHAR(64) NOT NULL,
      user_id VARCHAR(64) NOT NULL,
      event_type VARCHAR(50) NOT NULL,
      module VARCHAR(80) NULL,
      action_id VARCHAR(120) NULL,
      intent_category VARCHAR(50) NULL,
      confidence_bps INT NOT NULL DEFAULT 0,
      `signal` SMALLINT NOT NULL DEFAULT 0,
      outcome VARCHAR(30) NOT NULL DEFAULT 'observed',
      command_fingerprint CHAR(64) NULL,
      command_sample VARCHAR(300) NULL,
      context_json LONGTEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY ai_learning_company_created_idx (company_id,created_at),
      KEY ai_learning_company_action_idx (company_id,action_id(96),created_at),
      KEY ai_learning_company_fingerprint_idx (company_id,command_fingerprint,created_at),
      CONSTRAINT ai_learning_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT ai_learning_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS ai_agent_learned_rules (
      id VARCHAR(64) PRIMARY KEY,
      company_id VARCHAR(64) NOT NULL,
      user_id VARCHAR(64) NULL,
      scope_type ENUM('company','user','bank_account','vendor','description') NOT NULL DEFAULT 'company',
      scope_key VARCHAR(128) NOT NULL DEFAULT '',
      pattern_type VARCHAR(40) NOT NULL,
      pattern_value VARCHAR(255) NOT NULL,
      suggestion_type VARCHAR(40) NOT NULL,
      suggestion_json LONGTEXT NOT NULL,
      positive_count INT NOT NULL DEFAULT 0,
      negative_count INT NOT NULL DEFAULT 0,
      confidence_bps INT NOT NULL DEFAULT 0,
      status ENUM('enabled','disabled','retired') NOT NULL DEFAULT 'enabled',
      source ENUM('inferred','explicit','correction','system') NOT NULL DEFAULT 'inferred',
      last_used_at DATETIME NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY ai_rules_company_status_idx (company_id,status,confidence_bps),
      KEY ai_rules_company_pattern_idx (company_id,pattern_type,pattern_value(64)),
      CONSTRAINT ai_rules_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT ai_rules_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS ai_agent_improvements (
      id VARCHAR(64) PRIMARY KEY,
      company_id VARCHAR(64) NOT NULL,
      created_by VARCHAR(64) NOT NULL,
      category VARCHAR(60) NOT NULL,
      title VARCHAR(220) NOT NULL,
      problem_summary VARCHAR(1000) NOT NULL,
      current_behavior VARCHAR(1000) NOT NULL DEFAULT '',
      proposed_change_json LONGTEXT NOT NULL,
      evidence_count INT NOT NULL DEFAULT 0,
      evidence_fingerprint CHAR(64) NOT NULL,
      baseline_metrics_json LONGTEXT NOT NULL,
      candidate_metrics_json LONGTEXT NOT NULL,
      regression_json LONGTEXT NOT NULL,
      safety_status ENUM('pending','passed','failed','protected_change') NOT NULL DEFAULT 'pending',
      status ENUM('proposed','evaluated','enabled','rejected','rolled_back','review_required') NOT NULL DEFAULT 'proposed',
      approved_by VARCHAR(64) NULL,
      approved_at DATETIME NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY ai_improvements_company_fingerprint_uq (company_id,evidence_fingerprint),
      KEY ai_improvements_company_status_idx (company_id,status,created_at),
      CONSTRAINT ai_improvements_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT ai_improvements_created_user_fk FOREIGN KEY (created_by) REFERENCES users(id),
      CONSTRAINT ai_improvements_approved_user_fk FOREIGN KEY (approved_by) REFERENCES users(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS ai_agent_behavior_versions (
      id VARCHAR(64) PRIMARY KEY,
      company_id VARCHAR(64) NOT NULL,
      version_number INT NOT NULL,
      config_json LONGTEXT NOT NULL,
      source_improvement_id VARCHAR(64) NULL,
      metrics_json LONGTEXT NOT NULL,
      active TINYINT(1) NOT NULL DEFAULT 0,
      created_by VARCHAR(64) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY ai_behavior_company_version_uq (company_id,version_number),
      KEY ai_behavior_company_active_idx (company_id,active,version_number),
      CONSTRAINT ai_behavior_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT ai_behavior_improvement_fk FOREIGN KEY (source_improvement_id) REFERENCES ai_agent_improvements(id) ON DELETE SET NULL,
      CONSTRAINT ai_behavior_user_fk FOREIGN KEY (created_by) REFERENCES users(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS ai_agent_review_runs (
      id VARCHAR(64) PRIMARY KEY,
      company_id VARCHAR(64) NOT NULL,
      run_by VARCHAR(64) NOT NULL,
      run_mode ENUM('manual','automatic') NOT NULL DEFAULT 'manual',
      event_count INT NOT NULL DEFAULT 0,
      cluster_count INT NOT NULL DEFAULT 0,
      candidate_count INT NOT NULL DEFAULT 0,
      status ENUM('completed','failed') NOT NULL DEFAULT 'completed',
      summary_json LONGTEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY ai_review_company_created_idx (company_id,created_at),
      CONSTRAINT ai_review_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT ai_review_user_fk FOREIGN KEY (run_by) REFERENCES users(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    schema_try_add_check('ai_agent_learning_events','ai_learning_confidence_ck','confidence_bps BETWEEN 0 AND 10000');
    schema_try_add_check('ai_agent_learning_events','ai_learning_signal_ck','`signal` BETWEEN -1 AND 1');
    schema_try_add_check('ai_agent_learned_rules','ai_rules_counts_ck','positive_count >= 0 AND negative_count >= 0 AND confidence_bps BETWEEN 0 AND 10000');

}

function ensure_v34_human_agent_schema(): void
{
    if (!schema_table_exists('companies') || !schema_table_exists('users')) return;
    db()->exec("CREATE TABLE IF NOT EXISTS ai_agent_conversations (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL, user_id VARCHAR(64) NOT NULL,
      status ENUM('active','suspended','completed','cancelled') NOT NULL DEFAULT 'active', bookkeeping_mode ENUM('guided','full') NOT NULL DEFAULT 'guided',
      active_task_id VARCHAR(64) NULL, last_intent VARCHAR(500) NOT NULL DEFAULT '', summary_json LONGTEXT NOT NULL, verified_context_json LONGTEXT NOT NULL,
      revision INT NOT NULL DEFAULT 1, expires_at DATETIME NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY ai_conversation_company_user_idx (company_id,user_id,status,updated_at), KEY ai_conversation_expiry_idx (expires_at),
      CONSTRAINT ai_conversation_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT ai_conversation_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS ai_agent_memories (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL, user_id VARCHAR(64) NULL,
      memory_type ENUM('working','conversation','user_preference','company_semantic','episodic','procedural','system_improvement') NOT NULL,
      scope_type ENUM('company','user','bank_account','customer','vendor','description','workflow','system') NOT NULL DEFAULT 'company', scope_key VARCHAR(128) NOT NULL DEFAULT '',
      normalized_key VARCHAR(180) NOT NULL, value_json LONGTEXT NOT NULL, source ENUM('explicit','observed','inferred','system') NOT NULL DEFAULT 'observed',
      evidence_count INT NOT NULL DEFAULT 1, evidence_json LONGTEXT NOT NULL, confidence_bps INT NOT NULL DEFAULT 0,
      status ENUM('enabled','conflict','disabled','retired') NOT NULL DEFAULT 'enabled', reason VARCHAR(500) NOT NULL DEFAULT '', version INT NOT NULL DEFAULT 1,
      last_used_at DATETIME NULL, review_after DATETIME NULL, expires_at DATETIME NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY ai_memory_company_type_idx (company_id,memory_type,status,confidence_bps), KEY ai_memory_company_key_idx (company_id,normalized_key(64),scope_type,scope_key(32)),
      KEY ai_memory_user_idx (company_id,user_id,memory_type,status),
      CONSTRAINT ai_memory_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT ai_memory_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS ai_agent_memory_history (
      id VARCHAR(64) PRIMARY KEY, memory_id VARCHAR(64) NOT NULL, company_id VARCHAR(64) NOT NULL, changed_by VARCHAR(64) NULL,
      change_type ENUM('created','updated','corrected','conflict','enabled','disabled','retired','forgotten','decayed') NOT NULL,
      before_json LONGTEXT NULL, after_json LONGTEXT NULL, reason VARCHAR(500) NOT NULL DEFAULT '', created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY ai_memory_history_memory_idx (memory_id,created_at), KEY ai_memory_history_company_idx (company_id,created_at),
      CONSTRAINT ai_memory_history_memory_fk FOREIGN KEY (memory_id) REFERENCES ai_agent_memories(id) ON DELETE CASCADE,
      CONSTRAINT ai_memory_history_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT ai_memory_history_user_fk FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS ai_agent_plans (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL, user_id VARCHAR(64) NOT NULL, conversation_id VARCHAR(64) NOT NULL, task_id VARCHAR(64) NULL,
      user_goal VARCHAR(500) NOT NULL, risk_level ENUM('low','medium','high','critical') NOT NULL DEFAULT 'low', confidence_bps INT NOT NULL DEFAULT 0,
      plan_json LONGTEXT NOT NULL, plan_hash CHAR(64) NOT NULL, status ENUM('proposed','waiting_input','waiting_confirmation','executing','completed','failed','cancelled','superseded','needs_review') NOT NULL DEFAULT 'proposed',
      requires_confirmation TINYINT(1) NOT NULL DEFAULT 0, expires_at DATETIME NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY ai_plan_company_user_idx (company_id,user_id,status,updated_at), KEY ai_plan_conversation_idx (conversation_id,created_at), KEY ai_plan_expiry_idx (expires_at),
      CONSTRAINT ai_plan_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT ai_plan_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT ai_plan_conversation_fk FOREIGN KEY (conversation_id) REFERENCES ai_agent_conversations(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    if (schema_table_exists('ai_agent_action_authorizations')) {
        schema_add_column('ai_agent_action_authorizations','conversation_id','VARCHAR(64) NULL AFTER `journal_entry_id`');
        schema_add_column('ai_agent_action_authorizations','plan_id','VARCHAR(64) NULL AFTER `conversation_id`');
        schema_add_column('ai_agent_action_authorizations','task_id','VARCHAR(64) NULL AFTER `plan_id`');
        schema_add_column('ai_agent_action_authorizations','operation_key','CHAR(64) NULL AFTER `task_id`');
        schema_add_column('ai_agent_action_authorizations','result_status',"ENUM('none','completed','needs_review','failed') NOT NULL DEFAULT 'none' AFTER `operation_key`");
        schema_add_column('ai_agent_action_authorizations','result_json','LONGTEXT NULL AFTER `result_status`');
        schema_add_index('ai_agent_action_authorizations','ai_action_operation_key_idx','operation_key');
        schema_add_index('ai_agent_action_authorizations','ai_action_conversation_idx','company_id,user_id,conversation_id,created_at');
    }
    if (schema_table_exists('ai_agent_tasks')) {
        schema_add_column('ai_agent_tasks','conversation_id','VARCHAR(64) NULL AFTER `pending_confirmation_id`');
        schema_add_column('ai_agent_tasks','plan_id','VARCHAR(64) NULL AFTER `conversation_id`');
    }
    if (schema_table_exists('ai_agent_result_sets')) schema_add_column('ai_agent_result_sets','conversation_id','VARCHAR(64) NULL AFTER `status_snapshot_json`');

    schema_try_add_check('ai_agent_memories','ai_memory_confidence_ck','confidence_bps BETWEEN 0 AND 10000');
    schema_try_add_check('ai_agent_memories','ai_memory_evidence_ck','evidence_count >= 0');
    schema_try_add_check('ai_agent_plans','ai_plan_confidence_ck','confidence_bps BETWEEN 0 AND 10000');

    // Existing Schema 33 learned rules remain authoritative recommendations. Link them into durable memory
    // without duplicating raw transaction text or changing their accounting effect.
    if (schema_table_exists('ai_agent_learned_rules')) {
        try {
            $rows=db()->query("SELECT * FROM ai_agent_learned_rules WHERE status IN ('enabled','disabled','retired')")->fetchAll();
            $exists=db()->prepare("SELECT id FROM ai_agent_memories WHERE company_id=? AND normalized_key=? AND scope_type=? AND scope_key=? LIMIT 1");
            $insert=db()->prepare("INSERT INTO ai_agent_memories (id,company_id,user_id,memory_type,scope_type,scope_key,normalized_key,value_json,source,evidence_count,evidence_json,confidence_bps,status,reason,last_used_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
            foreach($rows as $row){
                $key='learned_rule:'.(string)$row['id'];$exists->execute([(string)$row['company_id'],$key,(string)$row['scope_type'],(string)$row['scope_key']]);if($exists->fetchColumn())continue;
                $value=json_encode(['legacyRuleId'=>(string)$row['id'],'patternType'=>(string)$row['pattern_type'],'patternValue'=>(string)$row['pattern_value'],'suggestionType'=>(string)$row['suggestion_type'],'suggestion'=>json_decode((string)$row['suggestion_json'],true)?:[]],JSON_UNESCAPED_SLASHES|JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
                $status=(string)$row['status']==='enabled'?'enabled':((string)$row['status']==='disabled'?'disabled':'retired');
                $insert->execute([new_id('aimem'),(string)$row['company_id'],$row['user_id']?:null,'company_semantic',(string)$row['scope_type'],(string)$row['scope_key'],$key,$value,(string)$row['source']==='inferred'?'inferred':'explicit',(int)$row['positive_count']+(int)$row['negative_count'],json_encode(['legacyRuleId'=>(string)$row['id']],JSON_THROW_ON_ERROR),(int)$row['confidence_bps'],$status,'Migrated from Tegh 4.2 learned rule.', $row['last_used_at']]);
            }
        } catch (Throwable $legacyMemoryError) {
            // Legacy-rule copying is recoverable because Schema 33 learned rules remain
            // readable in their original table. Do not block the core accounting workspace.
            error_log('Tegh legacy AI memory copy deferred: '.$legacyMemoryError->getMessage());
        }
    }
}

function native_agent_schema_requirements(): array
{
    $columns=native_agent_schema_column_definitions();
    return [
        'tables'=>['native_agent_policies','native_agent_runs','native_agent_findings'],
        'columns'=>array_map('array_keys',$columns),
        'indexes'=>[
            'native_agent_policies'=>['PRIMARY','native_agent_policy_company_uq','native_agent_policy_updated_idx'],
            'native_agent_runs'=>['PRIMARY','native_agent_run_identity_uq','native_agent_run_company_status_idx','native_agent_run_lease_idx'],
            'native_agent_findings'=>['PRIMARY','native_agent_finding_company_fingerprint_uq','native_agent_finding_company_state_idx','native_agent_finding_agent_state_idx','native_agent_finding_assignee_idx','native_agent_finding_run_idx'],
        ],
        'constraints'=>array_map('array_keys',native_agent_schema_foreign_keys()),
    ];
}

/** Final Schema 35 column definitions used by both readiness and repair. */
function native_agent_schema_column_definitions(): array
{
    return [
        'native_agent_policies'=>[
            'id'=>'VARCHAR(64) NOT NULL','company_id'=>'VARCHAR(64) NOT NULL',
            'supervisor_enabled'=>'TINYINT(1) NOT NULL DEFAULT 1','bookkeeping_enabled'=>'TINYINT(1) NOT NULL DEFAULT 1',
            'reconciliation_enabled'=>'TINYINT(1) NOT NULL DEFAULT 1','close_enabled'=>'TINYINT(1) NOT NULL DEFAULT 1',
            'cadence'=>"ENUM('manual','daily','weekly') NOT NULL DEFAULT 'manual'",'opportunistic_enabled'=>'TINYINT(1) NOT NULL DEFAULT 1',
            'materiality_cents'=>'BIGINT NOT NULL DEFAULT 10000','stale_days'=>'INT NOT NULL DEFAULT 30',
            'confidence_review_bps'=>'INT NOT NULL DEFAULT 8000',
            'notification_min_severity'=>"ENUM('info','warning','critical') NOT NULL DEFAULT 'warning'",'connected_enabled'=>'TINYINT(1) NOT NULL DEFAULT 0',
            'thresholds_json'=>'LONGTEXT NOT NULL','revision'=>'INT NOT NULL DEFAULT 1','policy_hash'=>'CHAR(64) NOT NULL',
            'created_by'=>'VARCHAR(64) NULL','updated_by'=>'VARCHAR(64) NULL',
            'created_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP','updated_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
        ],
        'native_agent_runs'=>[
            'id'=>'VARCHAR(64) NOT NULL','company_id'=>'VARCHAR(64) NOT NULL','agent_type'=>'VARCHAR(40) NOT NULL',
            'trigger_type'=>"ENUM('manual','scheduled','opportunistic') NOT NULL DEFAULT 'manual'",'initiated_by'=>'VARCHAR(64) NULL',
            'status'=>"ENUM('running','completed','partial','failed','skipped','interrupted') NOT NULL DEFAULT 'running'",'idempotency_key'=>'CHAR(64) NOT NULL',
            'policy_revision'=>'INT NOT NULL','policy_hash'=>'CHAR(64) NOT NULL','source_revision_hash'=>'CHAR(64) NOT NULL',
            'lease_owner'=>'VARCHAR(64) NOT NULL','lease_expires_at'=>'DATETIME NOT NULL','cursor_json'=>'LONGTEXT NOT NULL','summary_json'=>'LONGTEXT NOT NULL',
            'processed_count'=>'INT NOT NULL DEFAULT 0','finding_count'=>'INT NOT NULL DEFAULT 0','notification_count'=>'INT NOT NULL DEFAULT 0',
            'error_code'=>'VARCHAR(80) NULL','error_message'=>'VARCHAR(500) NULL','started_at'=>'DATETIME NOT NULL','completed_at'=>'DATETIME NULL',
            'created_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP','updated_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
        ],
        'native_agent_findings'=>[
            'id'=>'VARCHAR(64) NOT NULL','company_id'=>'VARCHAR(64) NOT NULL','last_seen_run_id'=>'VARCHAR(64) NULL',
            'agent_type'=>'VARCHAR(40) NOT NULL','finding_type'=>'VARCHAR(80) NOT NULL','fingerprint'=>'CHAR(64) NOT NULL',
            'severity'=>"ENUM('info','warning','critical') NOT NULL DEFAULT 'warning'",'confidence_bps'=>'INT NOT NULL DEFAULT 10000',
            'title'=>'VARCHAR(220) NOT NULL','explanation'=>'VARCHAR(1200) NOT NULL','evidence_json'=>'LONGTEXT NOT NULL','evidence_hash'=>'CHAR(64) NOT NULL',
            'source_revision_hash'=>'CHAR(64) NOT NULL','source_date'=>'DATETIME NULL','policy_revision'=>'INT NOT NULL','affected_count'=>'INT NOT NULL DEFAULT 1',
            'proposed_action_id'=>'VARCHAR(120) NULL','proposed_inputs_json'=>'LONGTEXT NOT NULL',
            'execution_class'=>"ENUM('immediate','prepared','authorized') NOT NULL DEFAULT 'immediate'",
            'state'=>"ENUM('open','snoozed','dismissed','resolved','superseded') NOT NULL DEFAULT 'open'",'assigned_user_id'=>'VARCHAR(64) NULL',
            'first_seen_at'=>'DATETIME NOT NULL','last_seen_at'=>'DATETIME NOT NULL','snoozed_until'=>'DATETIME NULL','snoozed_by'=>'VARCHAR(64) NULL',
            'dismissed_at'=>'DATETIME NULL','dismissed_by'=>'VARCHAR(64) NULL','accepted_task_id'=>'VARCHAR(64) NULL','accepted_at'=>'DATETIME NULL',
            'accepted_by'=>'VARCHAR(64) NULL','resolved_at'=>'DATETIME NULL','resolved_by'=>'VARCHAR(64) NULL',
            'resolution_note'=>"VARCHAR(500) NOT NULL DEFAULT ''",'created_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP',
            'updated_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
        ],
    ];
}

function native_agent_schema_foreign_keys(): array
{
    return [
        'native_agent_policies'=>[
            'native_agent_policy_company_fk'=>'FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE',
            'native_agent_policy_created_user_fk'=>'FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL',
            'native_agent_policy_updated_user_fk'=>'FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL',
        ],
        'native_agent_runs'=>[
            'native_agent_run_company_fk'=>'FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE',
            'native_agent_run_user_fk'=>'FOREIGN KEY (initiated_by) REFERENCES users(id) ON DELETE SET NULL',
        ],
        'native_agent_findings'=>[
            'native_agent_finding_company_fk'=>'FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE',
            'native_agent_finding_run_fk'=>'FOREIGN KEY (last_seen_run_id) REFERENCES native_agent_runs(id) ON DELETE SET NULL',
            'native_agent_finding_assignee_fk'=>'FOREIGN KEY (assigned_user_id) REFERENCES users(id) ON DELETE SET NULL',
            'native_agent_finding_snooze_user_fk'=>'FOREIGN KEY (snoozed_by) REFERENCES users(id) ON DELETE SET NULL',
            'native_agent_finding_dismiss_user_fk'=>'FOREIGN KEY (dismissed_by) REFERENCES users(id) ON DELETE SET NULL',
            'native_agent_finding_accepted_task_fk'=>'FOREIGN KEY (accepted_task_id) REFERENCES ai_agent_tasks(id) ON DELETE SET NULL',
            'native_agent_finding_accepted_user_fk'=>'FOREIGN KEY (accepted_by) REFERENCES users(id) ON DELETE SET NULL',
            'native_agent_finding_resolve_user_fk'=>'FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL',
        ],
    ];
}

function native_agent_schema_status(): array
{
    $requirements=native_agent_schema_requirements();$missingTables=[];$missingColumns=[];$missingIndexes=[];$missingConstraints=[];
    foreach($requirements['tables'] as $table)if(!schema_table_exists($table))$missingTables[]=$table;
    foreach($requirements['columns'] as $table=>$columns){
        if(!schema_table_exists($table))continue;
        foreach($columns as $column)if(!schema_column_exists($table,$column))$missingColumns[]=$table.'.'.$column;
    }
    foreach($requirements['indexes'] as $table=>$indexes){
        if(!schema_table_exists($table))continue;
        foreach($indexes as $index)if(!schema_index_exists($table,$index))$missingIndexes[]=$table.'.'.$index;
    }
    foreach($requirements['constraints'] as $table=>$constraints){
        if(!schema_table_exists($table))continue;
        foreach($constraints as $constraint)if(!schema_constraint_exists($table,$constraint))$missingConstraints[]=$table.'.'.$constraint;
    }
    return ['ready'=>!$missingTables&&!$missingColumns&&!$missingIndexes&&!$missingConstraints,'missingTables'=>$missingTables,'missingColumns'=>$missingColumns,'missingIndexes'=>$missingIndexes,'missingConstraints'=>$missingConstraints];
}

/** Schema 35 adds only company-scoped Native Agent metadata. */
function ensure_v35_native_agent_schema(): void
{
    if(!schema_table_exists('companies')||!schema_table_exists('users'))return;
    db()->exec("CREATE TABLE IF NOT EXISTS native_agent_policies (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL,
      supervisor_enabled TINYINT(1) NOT NULL DEFAULT 1, bookkeeping_enabled TINYINT(1) NOT NULL DEFAULT 1,
      reconciliation_enabled TINYINT(1) NOT NULL DEFAULT 1, close_enabled TINYINT(1) NOT NULL DEFAULT 1,
      cadence ENUM('manual','daily','weekly') NOT NULL DEFAULT 'manual', opportunistic_enabled TINYINT(1) NOT NULL DEFAULT 1,
      materiality_cents BIGINT NOT NULL DEFAULT 10000, stale_days INT NOT NULL DEFAULT 30, confidence_review_bps INT NOT NULL DEFAULT 8000,
      notification_min_severity ENUM('info','warning','critical') NOT NULL DEFAULT 'warning', connected_enabled TINYINT(1) NOT NULL DEFAULT 0,
      thresholds_json LONGTEXT NOT NULL, revision INT NOT NULL DEFAULT 1, policy_hash CHAR(64) NOT NULL,
      created_by VARCHAR(64) NULL, updated_by VARCHAR(64) NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY native_agent_policy_company_uq (company_id), KEY native_agent_policy_updated_idx (updated_at),
      CONSTRAINT native_agent_policy_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT native_agent_policy_created_user_fk FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT native_agent_policy_updated_user_fk FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS native_agent_runs (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL, agent_type VARCHAR(40) NOT NULL,
      trigger_type ENUM('manual','scheduled','opportunistic') NOT NULL DEFAULT 'manual', initiated_by VARCHAR(64) NULL,
      status ENUM('running','completed','partial','failed','skipped','interrupted') NOT NULL DEFAULT 'running', idempotency_key CHAR(64) NOT NULL,
      policy_revision INT NOT NULL, policy_hash CHAR(64) NOT NULL, source_revision_hash CHAR(64) NOT NULL,
      lease_owner VARCHAR(64) NOT NULL, lease_expires_at DATETIME NOT NULL, cursor_json LONGTEXT NOT NULL, summary_json LONGTEXT NOT NULL,
      processed_count INT NOT NULL DEFAULT 0, finding_count INT NOT NULL DEFAULT 0, notification_count INT NOT NULL DEFAULT 0,
      error_code VARCHAR(80) NULL, error_message VARCHAR(500) NULL, started_at DATETIME NOT NULL, completed_at DATETIME NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY native_agent_run_identity_uq (company_id,agent_type,idempotency_key),
      KEY native_agent_run_company_status_idx (company_id,status,started_at), KEY native_agent_run_lease_idx (status,lease_expires_at),
      CONSTRAINT native_agent_run_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT native_agent_run_user_fk FOREIGN KEY (initiated_by) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS native_agent_findings (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL, last_seen_run_id VARCHAR(64) NULL,
      agent_type VARCHAR(40) NOT NULL, finding_type VARCHAR(80) NOT NULL, fingerprint CHAR(64) NOT NULL,
      severity ENUM('info','warning','critical') NOT NULL DEFAULT 'warning', confidence_bps INT NOT NULL DEFAULT 10000,
      title VARCHAR(220) NOT NULL, explanation VARCHAR(1200) NOT NULL, evidence_json LONGTEXT NOT NULL, evidence_hash CHAR(64) NOT NULL,
      source_revision_hash CHAR(64) NOT NULL, source_date DATETIME NULL, policy_revision INT NOT NULL, affected_count INT NOT NULL DEFAULT 1,
      proposed_action_id VARCHAR(120) NULL, proposed_inputs_json LONGTEXT NOT NULL,
      execution_class ENUM('immediate','prepared','authorized') NOT NULL DEFAULT 'immediate',
      state ENUM('open','snoozed','dismissed','resolved','superseded') NOT NULL DEFAULT 'open', assigned_user_id VARCHAR(64) NULL,
      first_seen_at DATETIME NOT NULL, last_seen_at DATETIME NOT NULL, snoozed_until DATETIME NULL, snoozed_by VARCHAR(64) NULL,
      dismissed_at DATETIME NULL, dismissed_by VARCHAR(64) NULL, resolved_at DATETIME NULL, resolved_by VARCHAR(64) NULL,
      accepted_task_id VARCHAR(64) NULL, accepted_at DATETIME NULL, accepted_by VARCHAR(64) NULL,
      resolution_note VARCHAR(500) NOT NULL DEFAULT '', created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY native_agent_finding_company_fingerprint_uq (company_id,fingerprint),
      KEY native_agent_finding_company_state_idx (company_id,state,severity,last_seen_at),
      KEY native_agent_finding_agent_state_idx (company_id,agent_type,state,last_seen_at),
      KEY native_agent_finding_assignee_idx (company_id,assigned_user_id,state), KEY native_agent_finding_run_idx (last_seen_run_id),
      CONSTRAINT native_agent_finding_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT native_agent_finding_run_fk FOREIGN KEY (last_seen_run_id) REFERENCES native_agent_runs(id) ON DELETE SET NULL,
      CONSTRAINT native_agent_finding_assignee_fk FOREIGN KEY (assigned_user_id) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT native_agent_finding_snooze_user_fk FOREIGN KEY (snoozed_by) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT native_agent_finding_dismiss_user_fk FOREIGN KEY (dismissed_by) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT native_agent_finding_accepted_task_fk FOREIGN KEY (accepted_task_id) REFERENCES ai_agent_tasks(id) ON DELETE SET NULL,
      CONSTRAINT native_agent_finding_accepted_user_fk FOREIGN KEY (accepted_by) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT native_agent_finding_resolve_user_fk FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    // CREATE TABLE IF NOT EXISTS cannot repair an interrupted CREATE/ALTER that
    // left an incomplete table. Add missing columns only when the partial table
    // is empty. A populated table with a missing column indicates structural
    // loss; inventing policy, provenance or finding evidence would be unsafe.
    foreach(native_agent_schema_column_definitions() as $table=>$columns){
        $missing=array_values(array_filter(array_keys($columns),static fn(string $column):bool=>!schema_column_exists($table,$column)));
        if(!$missing)continue;
        $rowCount=(int)db()->query("SELECT COUNT(*) FROM `$table`")->fetchColumn();
        if($rowCount>0)throw new RuntimeException('Schema 35 repair stopped because '.$table.' contains rows but is missing: '.implode(', ',$missing).'. Restore the structure from a verified backup; Tegh will not fabricate Native Agent metadata.');
        foreach($missing as $column)schema_add_column($table,$column,$columns[$column]);
    }

    foreach(['native_agent_policies','native_agent_runs','native_agent_findings'] as $table){
        if(!schema_index_exists($table,'PRIMARY'))db()->exec("ALTER TABLE `$table` ADD PRIMARY KEY (`id`)");
    }
    foreach([
      ['native_agent_policies','native_agent_policy_company_uq','company_id',true],['native_agent_policies','native_agent_policy_updated_idx','updated_at',false],
      ['native_agent_runs','native_agent_run_identity_uq','company_id,agent_type,idempotency_key',true],['native_agent_runs','native_agent_run_company_status_idx','company_id,status,started_at',false],['native_agent_runs','native_agent_run_lease_idx','status,lease_expires_at',false],
      ['native_agent_findings','native_agent_finding_company_fingerprint_uq','company_id,fingerprint',true],['native_agent_findings','native_agent_finding_company_state_idx','company_id,state,severity,last_seen_at',false],['native_agent_findings','native_agent_finding_agent_state_idx','company_id,agent_type,state,last_seen_at',false],['native_agent_findings','native_agent_finding_assignee_idx','company_id,assigned_user_id,state',false],['native_agent_findings','native_agent_finding_run_idx','last_seen_run_id',false],
    ] as [$table,$index,$columns,$unique])schema_add_index($table,$index,$columns,$unique);
    foreach(native_agent_schema_foreign_keys() as $table=>$constraints){
        foreach($constraints as $name=>$definition){
            if(!schema_constraint_exists($table,$name))db()->exec("ALTER TABLE `$table` ADD CONSTRAINT `$name` $definition");
        }
    }
    schema_try_add_check('native_agent_policies','native_agent_policy_thresholds_ck','materiality_cents >= 0 AND stale_days BETWEEN 1 AND 3650 AND confidence_review_bps BETWEEN 0 AND 10000 AND revision >= 1');
    schema_try_add_check('native_agent_runs','native_agent_run_counts_ck','processed_count >= 0 AND finding_count >= 0 AND notification_count >= 0');
    schema_try_add_check('native_agent_findings','native_agent_finding_confidence_ck','confidence_bps BETWEEN 0 AND 10000 AND affected_count >= 0');
}

/** Final additive Schema 36 structure for AP/AR, document intake and collections. */
function native_ap_ar_schema_column_definitions(): array
{
    return [
        'native_agent_policies'=>[
            'ap_enabled'=>'TINYINT(1) NOT NULL DEFAULT 1',
            'ar_enabled'=>'TINYINT(1) NOT NULL DEFAULT 1',
        ],
        'native_agent_documents'=>[
            'id'=>'VARCHAR(64) NOT NULL','company_id'=>'VARCHAR(64) NOT NULL',
            'document_type'=>"ENUM('vendor_bill','customer_invoice') NOT NULL",'original_name'=>'VARCHAR(240) NOT NULL',
            'storage_path'=>'VARCHAR(500) NOT NULL','mime_type'=>'VARCHAR(100) NOT NULL','file_extension'=>'VARCHAR(10) NOT NULL',
            'size_bytes'=>'BIGINT NOT NULL','sha256'=>'CHAR(64) NOT NULL',
            'state'=>"ENUM('uploaded','extracting','review','ready','prepared','linked','dismissed','stale','failed') NOT NULL DEFAULT 'uploaded'",
            'extraction_method'=>"ENUM('none','pdf_text','ocr','manual') NOT NULL DEFAULT 'none'",
            'candidate_json'=>'LONGTEXT NOT NULL','candidate_hash'=>'CHAR(64) NOT NULL','source_revision_hash'=>'CHAR(64) NOT NULL',
            'proposed_action_id'=>'VARCHAR(120) NOT NULL','linked_entity_type'=>"ENUM('bill','invoice') NULL",'linked_entity_id'=>'VARCHAR(64) NULL',
            'uploaded_by'=>'VARCHAR(64) NOT NULL','reviewed_by'=>'VARCHAR(64) NULL','reviewed_at'=>'DATETIME NULL',
            'prepared_task_id'=>'VARCHAR(64) NULL','prepared_by'=>'VARCHAR(64) NULL','prepared_at'=>'DATETIME NULL',
            'linked_by'=>'VARCHAR(64) NULL','linked_at'=>'DATETIME NULL','dismissed_by'=>'VARCHAR(64) NULL','dismissed_at'=>'DATETIME NULL',
            'failure_code'=>'VARCHAR(80) NULL','created_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP',
            'updated_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
        ],
        'native_agent_collection_drafts'=>[
            'id'=>'VARCHAR(64) NOT NULL','company_id'=>'VARCHAR(64) NOT NULL','invoice_id'=>'VARCHAR(64) NOT NULL','fingerprint'=>'CHAR(64) NOT NULL',
            'level'=>"ENUM('friendly','firm','final') NOT NULL DEFAULT 'friendly'",'channel'=>"ENUM('email') NOT NULL DEFAULT 'email'",
            'recipient_email'=>'VARCHAR(254) NOT NULL','subject'=>'VARCHAR(240) NOT NULL','body_text'=>'TEXT NOT NULL',
            'source_revision_hash'=>'CHAR(64) NOT NULL','content_hash'=>'CHAR(64) NOT NULL',
            'state'=>"ENUM('draft','approved','sending','sent','failed','stale','dismissed') NOT NULL DEFAULT 'draft'",
            'created_by'=>'VARCHAR(64) NOT NULL','updated_by'=>'VARCHAR(64) NOT NULL','approved_by'=>'VARCHAR(64) NULL','approved_at'=>'DATETIME NULL',
            'sending_started_at'=>'DATETIME NULL','sent_at'=>'DATETIME NULL','failed_at'=>'DATETIME NULL','failure_message'=>'VARCHAR(500) NULL',
            'outbound_email_id'=>'VARCHAR(64) NULL','followup_id'=>'VARCHAR(64) NULL','dismissed_by'=>'VARCHAR(64) NULL','dismissed_at'=>'DATETIME NULL',
            'created_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP','updated_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
        ],
    ];
}

function native_ap_ar_schema_foreign_keys(): array
{
    return [
        'native_agent_documents'=>[
            'native_agent_document_company_fk'=>'FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE',
            'native_agent_document_uploaded_user_fk'=>'FOREIGN KEY (uploaded_by) REFERENCES users(id)',
            'native_agent_document_reviewed_user_fk'=>'FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL',
            'native_agent_document_prepared_task_fk'=>'FOREIGN KEY (prepared_task_id) REFERENCES ai_agent_tasks(id) ON DELETE SET NULL',
            'native_agent_document_prepared_user_fk'=>'FOREIGN KEY (prepared_by) REFERENCES users(id) ON DELETE SET NULL',
            'native_agent_document_linked_user_fk'=>'FOREIGN KEY (linked_by) REFERENCES users(id) ON DELETE SET NULL',
            'native_agent_document_dismissed_user_fk'=>'FOREIGN KEY (dismissed_by) REFERENCES users(id) ON DELETE SET NULL',
        ],
        'native_agent_collection_drafts'=>[
            'native_agent_collection_company_fk'=>'FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE',
            'native_agent_collection_invoice_fk'=>'FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE',
            'native_agent_collection_created_user_fk'=>'FOREIGN KEY (created_by) REFERENCES users(id)',
            'native_agent_collection_updated_user_fk'=>'FOREIGN KEY (updated_by) REFERENCES users(id)',
            'native_agent_collection_approved_user_fk'=>'FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL',
            'native_agent_collection_outbound_email_fk'=>'FOREIGN KEY (outbound_email_id) REFERENCES outbound_emails(id) ON DELETE SET NULL',
            'native_agent_collection_followup_fk'=>'FOREIGN KEY (followup_id) REFERENCES invoice_followups(id) ON DELETE SET NULL',
            'native_agent_collection_dismissed_user_fk'=>'FOREIGN KEY (dismissed_by) REFERENCES users(id) ON DELETE SET NULL',
        ],
    ];
}

function native_ap_ar_schema_requirements(): array
{
    $columns=native_ap_ar_schema_column_definitions();
    return [
        'tables'=>['native_agent_documents','native_agent_collection_drafts'],
        'columns'=>array_map('array_keys',$columns),
        'indexes'=>[
            'native_agent_documents'=>['PRIMARY','native_agent_document_company_sha_type_uq','native_agent_document_company_state_idx','native_agent_document_link_idx','native_agent_document_task_idx'],
            'native_agent_collection_drafts'=>['PRIMARY','native_agent_collection_company_fingerprint_uq','native_agent_collection_company_state_idx','native_agent_collection_invoice_idx','native_agent_collection_mail_idx'],
        ],
        'constraints'=>array_map('array_keys',native_ap_ar_schema_foreign_keys()),
    ];
}

function native_ap_ar_schema_status(): array
{
    $requirements=native_ap_ar_schema_requirements();$missingTables=[];$missingColumns=[];$missingIndexes=[];$missingConstraints=[];
    foreach($requirements['tables'] as $table)if(!schema_table_exists($table))$missingTables[]=$table;
    foreach($requirements['columns'] as $table=>$columns){if(!schema_table_exists($table))continue;foreach($columns as $column)if(!schema_column_exists($table,$column))$missingColumns[]=$table.'.'.$column;}
    foreach($requirements['indexes'] as $table=>$indexes){if(!schema_table_exists($table))continue;foreach($indexes as $index)if(!schema_index_exists($table,$index))$missingIndexes[]=$table.'.'.$index;}
    foreach($requirements['constraints'] as $table=>$constraints){if(!schema_table_exists($table))continue;foreach($constraints as $constraint)if(!schema_constraint_exists($table,$constraint))$missingConstraints[]=$table.'.'.$constraint;}
    foreach(['ap_enabled','ar_enabled'] as $column)if(!schema_column_exists('native_agent_policies',$column))$missingColumns[]='native_agent_policies.'.$column;
    return ['ready'=>!$missingTables&&!$missingColumns&&!$missingIndexes&&!$missingConstraints,'missingTables'=>$missingTables,'missingColumns'=>$missingColumns,'missingIndexes'=>$missingIndexes,'missingConstraints'=>$missingConstraints];
}

/** Schema 36 is additive. It never changes accounting records or invents provenance. */
function ensure_v36_native_ap_ar_schema(): void
{
    ensure_v35_native_agent_schema();
    if(!schema_table_exists('native_agent_policies')||!schema_table_exists('invoices')||!schema_table_exists('outbound_emails')||!schema_table_exists('invoice_followups'))return;
    foreach(['ap_enabled','ar_enabled'] as $column){
        if(!schema_column_exists('native_agent_policies',$column))schema_add_column('native_agent_policies',$column,'TINYINT(1) NOT NULL DEFAULT 1');
    }
    db()->exec("CREATE TABLE IF NOT EXISTS native_agent_documents (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL,
      document_type ENUM('vendor_bill','customer_invoice') NOT NULL, original_name VARCHAR(240) NOT NULL,
      storage_path VARCHAR(500) NOT NULL, mime_type VARCHAR(100) NOT NULL, file_extension VARCHAR(10) NOT NULL,
      size_bytes BIGINT NOT NULL, sha256 CHAR(64) NOT NULL,
      state ENUM('uploaded','extracting','review','ready','prepared','linked','dismissed','stale','failed') NOT NULL DEFAULT 'uploaded',
      extraction_method ENUM('none','pdf_text','ocr','manual') NOT NULL DEFAULT 'none', candidate_json LONGTEXT NOT NULL,
      candidate_hash CHAR(64) NOT NULL, source_revision_hash CHAR(64) NOT NULL, proposed_action_id VARCHAR(120) NOT NULL,
      linked_entity_type ENUM('bill','invoice') NULL, linked_entity_id VARCHAR(64) NULL,
      uploaded_by VARCHAR(64) NOT NULL, reviewed_by VARCHAR(64) NULL, reviewed_at DATETIME NULL,
      prepared_task_id VARCHAR(64) NULL, prepared_by VARCHAR(64) NULL, prepared_at DATETIME NULL,
      linked_by VARCHAR(64) NULL, linked_at DATETIME NULL, dismissed_by VARCHAR(64) NULL, dismissed_at DATETIME NULL,
      failure_code VARCHAR(80) NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY native_agent_document_company_sha_type_uq (company_id,sha256,document_type),
      KEY native_agent_document_company_state_idx (company_id,state,updated_at),
      KEY native_agent_document_link_idx (company_id,linked_entity_type,linked_entity_id), KEY native_agent_document_task_idx (prepared_task_id),
      CONSTRAINT native_agent_document_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT native_agent_document_uploaded_user_fk FOREIGN KEY (uploaded_by) REFERENCES users(id),
      CONSTRAINT native_agent_document_reviewed_user_fk FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT native_agent_document_prepared_task_fk FOREIGN KEY (prepared_task_id) REFERENCES ai_agent_tasks(id) ON DELETE SET NULL,
      CONSTRAINT native_agent_document_prepared_user_fk FOREIGN KEY (prepared_by) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT native_agent_document_linked_user_fk FOREIGN KEY (linked_by) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT native_agent_document_dismissed_user_fk FOREIGN KEY (dismissed_by) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS native_agent_collection_drafts (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL, invoice_id VARCHAR(64) NOT NULL, fingerprint CHAR(64) NOT NULL,
      level ENUM('friendly','firm','final') NOT NULL DEFAULT 'friendly', channel ENUM('email') NOT NULL DEFAULT 'email',
      recipient_email VARCHAR(254) NOT NULL, subject VARCHAR(240) NOT NULL, body_text TEXT NOT NULL,
      source_revision_hash CHAR(64) NOT NULL, content_hash CHAR(64) NOT NULL,
      state ENUM('draft','approved','sending','sent','failed','stale','dismissed') NOT NULL DEFAULT 'draft',
      created_by VARCHAR(64) NOT NULL, updated_by VARCHAR(64) NOT NULL, approved_by VARCHAR(64) NULL, approved_at DATETIME NULL,
      sending_started_at DATETIME NULL, sent_at DATETIME NULL, failed_at DATETIME NULL, failure_message VARCHAR(500) NULL,
      outbound_email_id VARCHAR(64) NULL, followup_id VARCHAR(64) NULL, dismissed_by VARCHAR(64) NULL, dismissed_at DATETIME NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY native_agent_collection_company_fingerprint_uq (company_id,fingerprint),
      KEY native_agent_collection_company_state_idx (company_id,state,updated_at),
      KEY native_agent_collection_invoice_idx (company_id,invoice_id,state), KEY native_agent_collection_mail_idx (outbound_email_id),
      CONSTRAINT native_agent_collection_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT native_agent_collection_invoice_fk FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
      CONSTRAINT native_agent_collection_created_user_fk FOREIGN KEY (created_by) REFERENCES users(id),
      CONSTRAINT native_agent_collection_updated_user_fk FOREIGN KEY (updated_by) REFERENCES users(id),
      CONSTRAINT native_agent_collection_approved_user_fk FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT native_agent_collection_outbound_email_fk FOREIGN KEY (outbound_email_id) REFERENCES outbound_emails(id) ON DELETE SET NULL,
      CONSTRAINT native_agent_collection_followup_fk FOREIGN KEY (followup_id) REFERENCES invoice_followups(id) ON DELETE SET NULL,
      CONSTRAINT native_agent_collection_dismissed_user_fk FOREIGN KEY (dismissed_by) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    foreach(native_ap_ar_schema_column_definitions() as $table=>$columns){
        if($table==='native_agent_policies')continue;
        $missing=array_values(array_filter(array_keys($columns),static fn(string $column):bool=>!schema_column_exists($table,$column)));
        if(!$missing)continue;
        $rowCount=(int)db()->query("SELECT COUNT(*) FROM `$table`")->fetchColumn();
        if($rowCount>0)throw new RuntimeException('Schema 36 repair stopped because '.$table.' contains rows but is missing: '.implode(', ',$missing).'. Restore verified structure; Tegh will not fabricate review or approval provenance.');
        foreach($missing as $column)schema_add_column($table,$column,$columns[$column]);
    }
    foreach(['native_agent_documents','native_agent_collection_drafts'] as $table)if(!schema_index_exists($table,'PRIMARY'))db()->exec("ALTER TABLE `$table` ADD PRIMARY KEY (`id`)");
    foreach([
      ['native_agent_documents','native_agent_document_company_sha_type_uq','company_id,sha256,document_type',true],
      ['native_agent_documents','native_agent_document_company_state_idx','company_id,state,updated_at',false],
      ['native_agent_documents','native_agent_document_link_idx','company_id,linked_entity_type,linked_entity_id',false],
      ['native_agent_documents','native_agent_document_task_idx','prepared_task_id',false],
      ['native_agent_collection_drafts','native_agent_collection_company_fingerprint_uq','company_id,fingerprint',true],
      ['native_agent_collection_drafts','native_agent_collection_company_state_idx','company_id,state,updated_at',false],
      ['native_agent_collection_drafts','native_agent_collection_invoice_idx','company_id,invoice_id,state',false],
      ['native_agent_collection_drafts','native_agent_collection_mail_idx','outbound_email_id',false],
    ] as [$table,$index,$columns,$unique])schema_add_index($table,$index,$columns,$unique);
    foreach(native_ap_ar_schema_foreign_keys() as $table=>$constraints)foreach($constraints as $name=>$definition)if(!schema_constraint_exists($table,$name))db()->exec("ALTER TABLE `$table` ADD CONSTRAINT `$name` $definition");
    schema_try_add_check('native_agent_documents','native_agent_document_size_ck','size_bytes > 0 AND size_bytes <= 10485760');
}

/** Final additive Schema 37 structure for saved Financial Analyst assumptions. */
function financial_analysis_schema_column_definitions(): array
{
    return [
        'native_agent_policies'=>[
            'financial_analyst_enabled'=>'TINYINT(1) NOT NULL DEFAULT 1',
        ],
        'financial_scenarios'=>[
            'id'=>'VARCHAR(64) NOT NULL','company_id'=>'VARCHAR(64) NOT NULL','name'=>'VARCHAR(160) NOT NULL',
            'description'=>"VARCHAR(1000) NOT NULL DEFAULT ''",'horizon_start'=>'DATE NOT NULL','horizon_end'=>'DATE NOT NULL',
            'base_kind'=>"ENUM('open_items','budget') NOT NULL DEFAULT 'open_items'",'source_budget_id'=>'VARCHAR(64) NULL',
            'status'=>"ENUM('draft','active','archived') NOT NULL DEFAULT 'draft'",'assumptions_json'=>'LONGTEXT NOT NULL',
            'revision'=>'INT NOT NULL DEFAULT 1','scenario_hash'=>'CHAR(64) NOT NULL','created_by'=>'VARCHAR(64) NOT NULL',
            'updated_by'=>'VARCHAR(64) NOT NULL','created_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP',
            'updated_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
        ],
        'financial_scenario_adjustments'=>[
            'id'=>'VARCHAR(64) NOT NULL','company_id'=>'VARCHAR(64) NOT NULL','scenario_id'=>'VARCHAR(64) NOT NULL',
            'adjustment_date'=>'DATE NOT NULL','direction'=>"ENUM('inflow','outflow') NOT NULL",'amount_cents'=>'BIGINT NOT NULL',
            'activity'=>"ENUM('operating','investing','financing') NOT NULL DEFAULT 'operating'",'description'=>'VARCHAR(500) NOT NULL',
            'probability_bps'=>'INT NOT NULL DEFAULT 10000','created_by'=>'VARCHAR(64) NOT NULL','updated_by'=>'VARCHAR(64) NOT NULL',
            'created_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP','updated_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
        ],
    ];
}

function financial_analysis_schema_foreign_keys(): array
{
    return [
        'financial_scenarios'=>[
            'financial_scenario_company_fk'=>'FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE',
            'financial_scenario_budget_fk'=>'FOREIGN KEY (source_budget_id) REFERENCES budgets(id) ON DELETE RESTRICT',
            'financial_scenario_created_user_fk'=>'FOREIGN KEY (created_by) REFERENCES users(id)',
            'financial_scenario_updated_user_fk'=>'FOREIGN KEY (updated_by) REFERENCES users(id)',
        ],
        'financial_scenario_adjustments'=>[
            'financial_adjustment_company_fk'=>'FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE',
            'financial_adjustment_scenario_fk'=>'FOREIGN KEY (scenario_id) REFERENCES financial_scenarios(id) ON DELETE CASCADE',
            'financial_adjustment_created_user_fk'=>'FOREIGN KEY (created_by) REFERENCES users(id)',
            'financial_adjustment_updated_user_fk'=>'FOREIGN KEY (updated_by) REFERENCES users(id)',
        ],
    ];
}

function financial_analysis_schema_requirements(): array
{
    $columns=financial_analysis_schema_column_definitions();
    return [
        'tables'=>['financial_scenarios','financial_scenario_adjustments'],
        'columns'=>array_map('array_keys',$columns),
        'indexes'=>[
            'financial_scenarios'=>['PRIMARY','financial_scenario_company_state_idx','financial_scenario_budget_idx'],
            'financial_scenario_adjustments'=>['PRIMARY','financial_adjustment_company_scenario_date_idx'],
        ],
        'constraints'=>array_map('array_keys',financial_analysis_schema_foreign_keys()),
    ];
}

function financial_analysis_schema_status(): array
{
    $requirements=financial_analysis_schema_requirements();$missingTables=[];$missingColumns=[];$missingIndexes=[];$missingConstraints=[];
    foreach($requirements['tables'] as $table)if(!schema_table_exists($table))$missingTables[]=$table;
    foreach($requirements['columns'] as $table=>$columns){if(!schema_table_exists($table))continue;foreach($columns as $column)if(!schema_column_exists($table,$column))$missingColumns[]=$table.'.'.$column;}
    foreach($requirements['indexes'] as $table=>$indexes){if(!schema_table_exists($table))continue;foreach($indexes as $index)if(!schema_index_exists($table,$index))$missingIndexes[]=$table.'.'.$index;}
    foreach($requirements['constraints'] as $table=>$constraints){if(!schema_table_exists($table))continue;foreach($constraints as $constraint)if(!schema_constraint_exists($table,$constraint))$missingConstraints[]=$table.'.'.$constraint;}
    if(!schema_column_exists('native_agent_policies','financial_analyst_enabled'))$missingColumns[]='native_agent_policies.financial_analyst_enabled';
    return ['ready'=>!$missingTables&&!$missingColumns&&!$missingIndexes&&!$missingConstraints,'missingTables'=>$missingTables,'missingColumns'=>$missingColumns,'missingIndexes'=>$missingIndexes,'missingConstraints'=>$missingConstraints];
}

/** Schema 37 stores assumptions only and never changes accounting records. */
function ensure_v37_financial_analysis_schema(): void
{
    ensure_v36_native_ap_ar_schema();
    if(!schema_table_exists('native_agent_policies')||!schema_table_exists('budgets')||!schema_table_exists('users'))return;
    if(!schema_column_exists('native_agent_policies','financial_analyst_enabled'))schema_add_column('native_agent_policies','financial_analyst_enabled','TINYINT(1) NOT NULL DEFAULT 1');
    db()->exec("CREATE TABLE IF NOT EXISTS financial_scenarios (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL, name VARCHAR(160) NOT NULL,
      description VARCHAR(1000) NOT NULL DEFAULT '', horizon_start DATE NOT NULL, horizon_end DATE NOT NULL,
      base_kind ENUM('open_items','budget') NOT NULL DEFAULT 'open_items', source_budget_id VARCHAR(64) NULL,
      status ENUM('draft','active','archived') NOT NULL DEFAULT 'draft', assumptions_json LONGTEXT NOT NULL,
      revision INT NOT NULL DEFAULT 1, scenario_hash CHAR(64) NOT NULL, created_by VARCHAR(64) NOT NULL, updated_by VARCHAR(64) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY financial_scenario_company_state_idx (company_id,status,updated_at), KEY financial_scenario_budget_idx (company_id,source_budget_id),
      CONSTRAINT financial_scenario_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT financial_scenario_budget_fk FOREIGN KEY (source_budget_id) REFERENCES budgets(id) ON DELETE RESTRICT,
      CONSTRAINT financial_scenario_created_user_fk FOREIGN KEY (created_by) REFERENCES users(id),
      CONSTRAINT financial_scenario_updated_user_fk FOREIGN KEY (updated_by) REFERENCES users(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS financial_scenario_adjustments (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL, scenario_id VARCHAR(64) NOT NULL,
      adjustment_date DATE NOT NULL, direction ENUM('inflow','outflow') NOT NULL, amount_cents BIGINT NOT NULL,
      activity ENUM('operating','investing','financing') NOT NULL DEFAULT 'operating', description VARCHAR(500) NOT NULL,
      probability_bps INT NOT NULL DEFAULT 10000, created_by VARCHAR(64) NOT NULL, updated_by VARCHAR(64) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY financial_adjustment_company_scenario_date_idx (company_id,scenario_id,adjustment_date),
      CONSTRAINT financial_adjustment_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT financial_adjustment_scenario_fk FOREIGN KEY (scenario_id) REFERENCES financial_scenarios(id) ON DELETE CASCADE,
      CONSTRAINT financial_adjustment_created_user_fk FOREIGN KEY (created_by) REFERENCES users(id),
      CONSTRAINT financial_adjustment_updated_user_fk FOREIGN KEY (updated_by) REFERENCES users(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    foreach(financial_analysis_schema_column_definitions() as $table=>$columns){
        if($table==='native_agent_policies')continue;$missing=array_values(array_filter(array_keys($columns),static fn(string $column):bool=>!schema_column_exists($table,$column)));if(!$missing)continue;
        $rowCount=(int)db()->query("SELECT COUNT(*) FROM `$table`")->fetchColumn();if($rowCount>0)throw new RuntimeException('Schema 37 repair stopped because '.$table.' contains rows but is missing: '.implode(', ',$missing).'. Restore verified structure; Tegh will not fabricate scenario provenance.');foreach($missing as $column)schema_add_column($table,$column,$columns[$column]);
    }
    foreach(['financial_scenarios','financial_scenario_adjustments'] as $table)if(!schema_index_exists($table,'PRIMARY'))db()->exec("ALTER TABLE `$table` ADD PRIMARY KEY (`id`)");
    foreach([
      ['financial_scenarios','financial_scenario_company_state_idx','company_id,status,updated_at',false],
      ['financial_scenarios','financial_scenario_budget_idx','company_id,source_budget_id',false],
      ['financial_scenario_adjustments','financial_adjustment_company_scenario_date_idx','company_id,scenario_id,adjustment_date',false],
    ] as [$table,$index,$columns,$unique])schema_add_index($table,$index,$columns,$unique);
    foreach(financial_analysis_schema_foreign_keys() as $table=>$constraints)foreach($constraints as $name=>$definition)if(!schema_constraint_exists($table,$name))db()->exec("ALTER TABLE `$table` ADD CONSTRAINT `$name` $definition");
    schema_try_add_check('financial_scenarios','financial_scenario_horizon_ck','horizon_start <= horizon_end AND DATEDIFF(horizon_end,horizon_start) BETWEEN 0 AND 365');
    schema_try_add_check('financial_scenarios','financial_scenario_revision_ck','revision >= 1');
    schema_try_add_check('financial_scenarios','financial_scenario_budget_base_ck',"(base_kind='budget' AND source_budget_id IS NOT NULL) OR (base_kind='open_items' AND source_budget_id IS NULL)");
    schema_try_add_check('financial_scenario_adjustments','financial_adjustment_amount_ck','amount_cents > 0');
    schema_try_add_check('financial_scenario_adjustments','financial_adjustment_probability_ck','probability_bps BETWEEN 0 AND 10000');
}

function payroll_tax_autonomy_schema_column_definitions(): array
{
    return [
        'native_agent_autonomy_policies'=>[
            'id'=>'VARCHAR(64) NOT NULL','company_id'=>'VARCHAR(64) NOT NULL','action_id'=>'VARCHAR(120) NOT NULL',
            'enabled'=>'TINYINT(1) NOT NULL DEFAULT 0','max_severity'=>"ENUM('info','warning') NOT NULL DEFAULT 'info'",
            'daily_limit'=>'INT NOT NULL DEFAULT 0','cooldown_minutes'=>'INT NOT NULL DEFAULT 60','max_snooze_days'=>'INT NOT NULL DEFAULT 7',
            'constraints_json'=>'LONGTEXT NOT NULL','revision'=>'INT NOT NULL DEFAULT 1','policy_hash'=>'CHAR(64) NOT NULL',
            'suspended_at'=>'DATETIME NULL','suspended_by'=>'VARCHAR(64) NULL','suspension_reason'=>"VARCHAR(500) NOT NULL DEFAULT ''",
            'created_by'=>'VARCHAR(64) NOT NULL','updated_by'=>'VARCHAR(64) NOT NULL','created_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP',
            'updated_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
        ],
        'native_agent_autonomy_runs'=>[
            'id'=>'VARCHAR(64) NOT NULL','company_id'=>'VARCHAR(64) NOT NULL','policy_id'=>'VARCHAR(64) NOT NULL','finding_id'=>'VARCHAR(64) NULL',
            'requested_by'=>'VARCHAR(64) NULL','action_id'=>'VARCHAR(120) NOT NULL','idempotency_key'=>'CHAR(64) NOT NULL',
            'policy_revision'=>'INT NOT NULL','policy_hash'=>'CHAR(64) NOT NULL','source_revision_hash'=>'CHAR(64) NOT NULL',
            'status'=>"ENUM('running','completed','denied','needs_review','failed') NOT NULL DEFAULT 'running'",'result_json'=>'LONGTEXT NOT NULL',
            'error_code'=>'VARCHAR(80) NULL','error_message'=>'VARCHAR(500) NULL','started_at'=>'DATETIME NOT NULL','completed_at'=>'DATETIME NULL',
            'created_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP','updated_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
        ],
    ];
}

function payroll_tax_autonomy_schema_foreign_keys(): array
{
    return [
        'native_agent_autonomy_policies'=>[
            'native_agent_autonomy_company_fk'=>'FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE',
            'native_agent_autonomy_created_user_fk'=>'FOREIGN KEY (created_by) REFERENCES users(id)',
            'native_agent_autonomy_updated_user_fk'=>'FOREIGN KEY (updated_by) REFERENCES users(id)',
            'native_agent_autonomy_suspended_user_fk'=>'FOREIGN KEY (suspended_by) REFERENCES users(id) ON DELETE SET NULL',
        ],
        'native_agent_autonomy_runs'=>[
            'native_agent_autonomy_run_company_fk'=>'FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE',
            'native_agent_autonomy_run_policy_fk'=>'FOREIGN KEY (policy_id) REFERENCES native_agent_autonomy_policies(id) ON DELETE RESTRICT',
            'native_agent_autonomy_run_finding_fk'=>'FOREIGN KEY (finding_id) REFERENCES native_agent_findings(id) ON DELETE SET NULL',
            'native_agent_autonomy_run_user_fk'=>'FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE SET NULL',
        ],
    ];
}

function payroll_tax_autonomy_schema_status(): array
{
    $tables=['native_agent_autonomy_policies','native_agent_autonomy_runs'];$columns=payroll_tax_autonomy_schema_column_definitions();$foreign=payroll_tax_autonomy_schema_foreign_keys();
    $indexes=[
        'native_agent_autonomy_policies'=>['PRIMARY','native_agent_autonomy_company_action_uq','native_agent_autonomy_company_enabled_idx'],
        'native_agent_autonomy_runs'=>['PRIMARY','native_agent_autonomy_run_identity_uq','native_agent_autonomy_run_company_status_idx','native_agent_autonomy_run_policy_idx','native_agent_autonomy_run_finding_idx'],
    ];$missingTables=[];$missingColumns=[];$missingIndexes=[];$missingConstraints=[];
    foreach($tables as $table)if(!schema_table_exists($table))$missingTables[]=$table;
    foreach($columns as $table=>$definitions)if(schema_table_exists($table))foreach(array_keys($definitions) as $column)if(!schema_column_exists($table,$column))$missingColumns[]=$table.'.'.$column;
    foreach($indexes as $table=>$names)if(schema_table_exists($table))foreach($names as $name)if(!schema_index_exists($table,$name))$missingIndexes[]=$table.'.'.$name;
    foreach($foreign as $table=>$definitions)if(schema_table_exists($table))foreach(array_keys($definitions) as $name)if(!schema_constraint_exists($table,$name))$missingConstraints[]=$table.'.'.$name;
    if(!schema_column_exists('native_agent_policies','payroll_tax_agent_enabled'))$missingColumns[]='native_agent_policies.payroll_tax_agent_enabled';
    return ['ready'=>!$missingTables&&!$missingColumns&&!$missingIndexes&&!$missingConstraints,'missingTables'=>$missingTables,'missingColumns'=>$missingColumns,'missingIndexes'=>$missingIndexes,'missingConstraints'=>$missingConstraints];
}

/** Schema 38 adds only Payroll/Tax specialist policy and autonomy metadata. */
function ensure_v38_payroll_tax_autonomy_schema(): void
{
    ensure_v37_financial_analysis_schema();
    if(!schema_table_exists('native_agent_policies')||!schema_table_exists('native_agent_findings')||!schema_table_exists('users'))return;
    if(!schema_column_exists('native_agent_policies','payroll_tax_agent_enabled'))schema_add_column('native_agent_policies','payroll_tax_agent_enabled','TINYINT(1) NOT NULL DEFAULT 1');
    db()->exec("CREATE TABLE IF NOT EXISTS native_agent_autonomy_policies (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL, action_id VARCHAR(120) NOT NULL,
      enabled TINYINT(1) NOT NULL DEFAULT 0, max_severity ENUM('info','warning') NOT NULL DEFAULT 'info',
      daily_limit INT NOT NULL DEFAULT 0, cooldown_minutes INT NOT NULL DEFAULT 60, max_snooze_days INT NOT NULL DEFAULT 7,
      constraints_json LONGTEXT NOT NULL, revision INT NOT NULL DEFAULT 1, policy_hash CHAR(64) NOT NULL,
      suspended_at DATETIME NULL, suspended_by VARCHAR(64) NULL, suspension_reason VARCHAR(500) NOT NULL DEFAULT '',
      created_by VARCHAR(64) NOT NULL, updated_by VARCHAR(64) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY native_agent_autonomy_company_action_uq (company_id,action_id),
      KEY native_agent_autonomy_company_enabled_idx (company_id,enabled,suspended_at),
      CONSTRAINT native_agent_autonomy_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT native_agent_autonomy_created_user_fk FOREIGN KEY (created_by) REFERENCES users(id),
      CONSTRAINT native_agent_autonomy_updated_user_fk FOREIGN KEY (updated_by) REFERENCES users(id),
      CONSTRAINT native_agent_autonomy_suspended_user_fk FOREIGN KEY (suspended_by) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS native_agent_autonomy_runs (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL, policy_id VARCHAR(64) NOT NULL, finding_id VARCHAR(64) NULL,
      requested_by VARCHAR(64) NULL, action_id VARCHAR(120) NOT NULL, idempotency_key CHAR(64) NOT NULL,
      policy_revision INT NOT NULL, policy_hash CHAR(64) NOT NULL, source_revision_hash CHAR(64) NOT NULL,
      status ENUM('running','completed','denied','needs_review','failed') NOT NULL DEFAULT 'running', result_json LONGTEXT NOT NULL,
      error_code VARCHAR(80) NULL, error_message VARCHAR(500) NULL, started_at DATETIME NOT NULL, completed_at DATETIME NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY native_agent_autonomy_run_identity_uq (company_id,idempotency_key),
      KEY native_agent_autonomy_run_company_status_idx (company_id,status,started_at), KEY native_agent_autonomy_run_policy_idx (policy_id,started_at),
      KEY native_agent_autonomy_run_finding_idx (finding_id,started_at),
      CONSTRAINT native_agent_autonomy_run_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT native_agent_autonomy_run_policy_fk FOREIGN KEY (policy_id) REFERENCES native_agent_autonomy_policies(id) ON DELETE RESTRICT,
      CONSTRAINT native_agent_autonomy_run_finding_fk FOREIGN KEY (finding_id) REFERENCES native_agent_findings(id) ON DELETE SET NULL,
      CONSTRAINT native_agent_autonomy_run_user_fk FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    foreach(payroll_tax_autonomy_schema_column_definitions() as $table=>$definitions){$missing=array_values(array_filter(array_keys($definitions),static fn(string $column):bool=>!schema_column_exists($table,$column)));if(!$missing)continue;$count=(int)db()->query("SELECT COUNT(*) FROM `$table`")->fetchColumn();if($count>0)throw new RuntimeException('Schema 38 repair stopped because '.$table.' contains rows but is missing: '.implode(', ',$missing).'. Restore verified structure; Tegh will not fabricate autonomy provenance.');foreach($missing as $column)schema_add_column($table,$column,$definitions[$column]);}
    foreach(['native_agent_autonomy_policies','native_agent_autonomy_runs'] as $table)if(!schema_index_exists($table,'PRIMARY'))db()->exec("ALTER TABLE `$table` ADD PRIMARY KEY (`id`)");
    foreach([
      ['native_agent_autonomy_policies','native_agent_autonomy_company_action_uq','company_id,action_id',true],
      ['native_agent_autonomy_policies','native_agent_autonomy_company_enabled_idx','company_id,enabled,suspended_at',false],
      ['native_agent_autonomy_runs','native_agent_autonomy_run_identity_uq','company_id,idempotency_key',true],
      ['native_agent_autonomy_runs','native_agent_autonomy_run_company_status_idx','company_id,status,started_at',false],
      ['native_agent_autonomy_runs','native_agent_autonomy_run_policy_idx','policy_id,started_at',false],
      ['native_agent_autonomy_runs','native_agent_autonomy_run_finding_idx','finding_id,started_at',false],
    ] as [$table,$name,$columns,$unique])schema_add_index($table,$name,$columns,$unique);
    foreach(payroll_tax_autonomy_schema_foreign_keys() as $table=>$definitions)foreach($definitions as $name=>$definition)if(!schema_constraint_exists($table,$name))db()->exec("ALTER TABLE `$table` ADD CONSTRAINT `$name` $definition");
    schema_try_add_check('native_agent_autonomy_policies','native_agent_autonomy_limits_ck','daily_limit BETWEEN 0 AND 100 AND cooldown_minutes BETWEEN 1 AND 10080 AND max_snooze_days BETWEEN 1 AND 30 AND revision >= 1');
    schema_try_add_check('native_agent_autonomy_runs','native_agent_autonomy_run_policy_revision_ck','policy_revision >= 1');
}

/** Final additive Schema 39 structure for delivery evidence and review records. */
function release_v39_schema_column_definitions(): array
{
    return [
        'payroll_runs'=>[
            'create_operation_key'=>'VARCHAR(64) NULL','create_request_hash'=>'CHAR(64) NULL',
        ],
        'native_agent_collection_drafts'=>[
            'message_length'=>"ENUM('concise','standard','detailed') NOT NULL DEFAULT 'standard'",
            'template_id'=>'VARCHAR(64) NULL','template_revision'=>'INT NULL','template_hash'=>'CHAR(64) NULL',
            'template_snapshot_json'=>'LONGTEXT NULL','source_facts_json'=>'LONGTEXT NULL','delivery_attempt_id'=>'VARCHAR(64) NULL',
            'delivery_outcome'=>"ENUM('none','accepted','failed','deferred','manual_review','diagnostic_warning') NOT NULL DEFAULT 'none'",
            'recovery_status'=>"ENUM('none','confirmed_sent_external','confirmed_not_received') NOT NULL DEFAULT 'none'",
            'recovery_reason'=>'VARCHAR(500) NULL','recovered_by'=>'VARCHAR(64) NULL','recovered_at'=>'DATETIME NULL',
        ],
        'outbound_email_attempts'=>[
            'id'=>'VARCHAR(64) NOT NULL','outbound_email_id'=>'VARCHAR(64) NOT NULL','collection_draft_id'=>'VARCHAR(64) NULL',
            'company_id'=>'VARCHAR(64) NULL','initiated_by'=>'VARCHAR(64) NULL','attempt_number'=>'INT NOT NULL',
            'operation_key'=>'CHAR(64) NOT NULL',
            'stage'=>"ENUM('connection','greeting','ehlo','starttls','authentication','mail_from','rcpt_to','data_initialization','final_data_acceptance','quit','sendmail') NOT NULL DEFAULT 'connection'",
            'smtp_reply_code'=>'INT NULL','enhanced_code'=>'VARCHAR(20) NULL',
            'provider_diagnostic'=>"VARCHAR(500) NOT NULL DEFAULT ''",
            'outcome'=>"ENUM('accepted','definitive_preaccept_failure','temporary_preaccept_failure','ambiguous_after_submission','diagnostic_failure_after_acceptance') NULL",
            'acceptance_certainty'=>"ENUM('yes','no','unknown') NOT NULL DEFAULT 'unknown'",
            'started_at'=>'DATETIME NOT NULL','accepted_at'=>'DATETIME NULL','completed_at'=>'DATETIME NULL',
            'created_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP',
        ],
        'collection_message_templates'=>[
            'id'=>'VARCHAR(64) NOT NULL','company_id'=>'VARCHAR(64) NOT NULL','tone'=>"ENUM('friendly','firm','final') NOT NULL",
            'message_length'=>"ENUM('concise','standard','detailed') NOT NULL DEFAULT 'standard'",
            'subject_template'=>'VARCHAR(240) NOT NULL','body_template'=>'TEXT NOT NULL',
            'signature_block'=>"VARCHAR(1000) NOT NULL DEFAULT ''",'payment_instructions'=>"VARCHAR(1000) NOT NULL DEFAULT ''",
            'revision'=>'INT NOT NULL','template_hash'=>'CHAR(64) NOT NULL','change_note'=>"VARCHAR(500) NOT NULL DEFAULT ''",
            'created_by'=>'VARCHAR(64) NOT NULL','created_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP',
        ],
        'month_end_attestations'=>[
            'id'=>'VARCHAR(64) NOT NULL','company_id'=>'VARCHAR(64) NOT NULL','period_start'=>'DATE NOT NULL','period_end'=>'DATE NOT NULL',
            'evidence_hash'=>'CHAR(64) NOT NULL','evidence_revision'=>'VARCHAR(120) NOT NULL','attestation_version'=>'INT NOT NULL DEFAULT 1',
            'attestation_text'=>'VARCHAR(500) NOT NULL','note'=>"VARCHAR(500) NOT NULL DEFAULT ''",'attested_by'=>'VARCHAR(64) NOT NULL',
            'attested_at'=>'DATETIME NOT NULL','created_at'=>'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP',
        ],
    ];
}

function release_v39_schema_foreign_keys(): array
{
    return [
        'native_agent_collection_drafts'=>[
            'native_agent_collection_recovered_user_fk'=>'FOREIGN KEY (recovered_by) REFERENCES users(id) ON DELETE SET NULL',
        ],
        'outbound_email_attempts'=>[
            'outbound_email_attempt_mail_fk'=>'FOREIGN KEY (outbound_email_id) REFERENCES outbound_emails(id) ON DELETE CASCADE',
            'outbound_email_attempt_collection_fk'=>'FOREIGN KEY (collection_draft_id) REFERENCES native_agent_collection_drafts(id) ON DELETE SET NULL',
            'outbound_email_attempt_company_fk'=>'FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL',
            'outbound_email_attempt_user_fk'=>'FOREIGN KEY (initiated_by) REFERENCES users(id) ON DELETE SET NULL',
        ],
        'collection_message_templates'=>[
            'collection_template_company_fk'=>'FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE',
            'collection_template_user_fk'=>'FOREIGN KEY (created_by) REFERENCES users(id)',
        ],
        'month_end_attestations'=>[
            'month_end_attestation_company_fk'=>'FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE',
            'month_end_attestation_user_fk'=>'FOREIGN KEY (attested_by) REFERENCES users(id)',
        ],
    ];
}

function release_v39_schema_requirements(): array
{
    return [
        'tables'=>['payroll_runs','outbound_email_attempts','collection_message_templates','month_end_attestations'],
        'columns'=>array_map('array_keys',release_v39_schema_column_definitions()),
        'indexes'=>[
            'payroll_runs'=>['payroll_runs_create_operation_uq'],
            'native_agent_collection_drafts'=>['native_agent_collection_attempt_idx'],
            'outbound_email_attempts'=>['PRIMARY','outbound_email_attempt_operation_uq','outbound_email_attempt_number_uq','outbound_email_attempt_company_outcome_idx','outbound_email_attempt_collection_idx'],
            'collection_message_templates'=>['PRIMARY','collection_template_company_tone_length_revision_uq','collection_template_company_current_idx'],
            'month_end_attestations'=>['PRIMARY','month_end_attestation_identity_uq','month_end_attestation_company_period_idx'],
        ],
        'constraints'=>array_map('array_keys',release_v39_schema_foreign_keys()),
    ];
}

function release_v39_schema_status(): array
{
    $requirements=release_v39_schema_requirements();$missingTables=[];$missingColumns=[];$missingIndexes=[];$missingConstraints=[];$invalidTableProperties=[];
    foreach($requirements['tables'] as $table)if(!schema_table_exists($table))$missingTables[]=$table;
    foreach($requirements['tables'] as $table){
        if(!schema_table_exists($table))continue;
        $stmt=db()->prepare('SELECT engine,table_collation FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=?');$stmt->execute([$table]);$properties=$stmt->fetch();
        if(strtoupper((string)($properties['engine']??''))!=='INNODB'||strtolower((string)($properties['table_collation']??''))!=='utf8mb4_unicode_ci')$invalidTableProperties[]=$table.'.engine_or_collation';
    }
    foreach($requirements['columns'] as $table=>$columns){if(!schema_table_exists($table))continue;foreach($columns as $column)if(!schema_column_exists($table,$column))$missingColumns[]=$table.'.'.$column;}
    foreach($requirements['indexes'] as $table=>$indexes){if(!schema_table_exists($table))continue;foreach($indexes as $index)if(!schema_index_exists($table,$index))$missingIndexes[]=$table.'.'.$index;}
    foreach($requirements['constraints'] as $table=>$constraints){if(!schema_table_exists($table))continue;foreach($constraints as $constraint)if(!schema_constraint_exists($table,$constraint))$missingConstraints[]=$table.'.'.$constraint;}
    if(schema_table_exists('outbound_emails')){
        $stmt=db()->prepare("SELECT column_type FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='outbound_emails' AND column_name='status'");$stmt->execute();
        if(!str_contains(strtolower((string)$stmt->fetchColumn()),'manual_review'))$missingColumns[]='outbound_emails.status:structured';
    }
    return ['ready'=>!$missingTables&&!$missingColumns&&!$missingIndexes&&!$missingConstraints&&!$invalidTableProperties,'missingTables'=>$missingTables,'missingColumns'=>$missingColumns,'missingIndexes'=>$missingIndexes,'missingConstraints'=>$missingConstraints,'invalidTableProperties'=>$invalidTableProperties];
}

function ensure_v39_delivery_collection_close_schema(): void
{
    ensure_v38_payroll_tax_autonomy_schema();
    foreach(['companies','users','payroll_runs','outbound_emails','native_agent_collection_drafts'] as $table)if(!schema_table_exists($table))return;

    foreach(['payroll_runs','native_agent_collection_drafts'] as $table)foreach(release_v39_schema_column_definitions()[$table] as $column=>$definition)schema_add_column($table,$column,$definition);
    $stmt=db()->prepare("SELECT column_type FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='outbound_emails' AND column_name='status'");$stmt->execute();
    if(!str_contains(strtolower((string)$stmt->fetchColumn()),'manual_review'))db()->exec("ALTER TABLE outbound_emails MODIFY COLUMN status ENUM('pending','sent','failed','deferred','manual_review','sent_warning') NOT NULL DEFAULT 'pending'");

    db()->exec("CREATE TABLE IF NOT EXISTS collection_message_templates (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL, tone ENUM('friendly','firm','final') NOT NULL,
      message_length ENUM('concise','standard','detailed') NOT NULL DEFAULT 'standard', subject_template VARCHAR(240) NOT NULL,
      body_template TEXT NOT NULL, signature_block VARCHAR(1000) NOT NULL DEFAULT '', payment_instructions VARCHAR(1000) NOT NULL DEFAULT '',
      revision INT NOT NULL, template_hash CHAR(64) NOT NULL, change_note VARCHAR(500) NOT NULL DEFAULT '', created_by VARCHAR(64) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY collection_template_company_tone_length_revision_uq (company_id,tone,message_length,revision),
      KEY collection_template_company_current_idx (company_id,tone,message_length,created_at),
      CONSTRAINT collection_template_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT collection_template_user_fk FOREIGN KEY (created_by) REFERENCES users(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS outbound_email_attempts (
      id VARCHAR(64) PRIMARY KEY, outbound_email_id VARCHAR(64) NOT NULL, collection_draft_id VARCHAR(64) NULL,
      company_id VARCHAR(64) NULL, initiated_by VARCHAR(64) NULL, attempt_number INT NOT NULL, operation_key CHAR(64) NOT NULL,
      stage ENUM('connection','greeting','ehlo','starttls','authentication','mail_from','rcpt_to','data_initialization','final_data_acceptance','quit','sendmail') NOT NULL DEFAULT 'connection',
      smtp_reply_code INT NULL, enhanced_code VARCHAR(20) NULL, provider_diagnostic VARCHAR(500) NOT NULL DEFAULT '',
      outcome ENUM('accepted','definitive_preaccept_failure','temporary_preaccept_failure','ambiguous_after_submission','diagnostic_failure_after_acceptance') NULL,
      acceptance_certainty ENUM('yes','no','unknown') NOT NULL DEFAULT 'unknown', started_at DATETIME NOT NULL,
      accepted_at DATETIME NULL, completed_at DATETIME NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY outbound_email_attempt_operation_uq (operation_key),
      UNIQUE KEY outbound_email_attempt_number_uq (outbound_email_id,attempt_number),
      KEY outbound_email_attempt_company_outcome_idx (company_id,outcome,started_at),
      KEY outbound_email_attempt_collection_idx (collection_draft_id,started_at),
      CONSTRAINT outbound_email_attempt_mail_fk FOREIGN KEY (outbound_email_id) REFERENCES outbound_emails(id) ON DELETE CASCADE,
      CONSTRAINT outbound_email_attempt_collection_fk FOREIGN KEY (collection_draft_id) REFERENCES native_agent_collection_drafts(id) ON DELETE SET NULL,
      CONSTRAINT outbound_email_attempt_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL,
      CONSTRAINT outbound_email_attempt_user_fk FOREIGN KEY (initiated_by) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS month_end_attestations (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL, period_start DATE NOT NULL, period_end DATE NOT NULL,
      evidence_hash CHAR(64) NOT NULL, evidence_revision VARCHAR(120) NOT NULL, attestation_version INT NOT NULL DEFAULT 1,
      attestation_text VARCHAR(500) NOT NULL, note VARCHAR(500) NOT NULL DEFAULT '', attested_by VARCHAR(64) NOT NULL,
      attested_at DATETIME NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY month_end_attestation_identity_uq (company_id,period_start,evidence_hash,attested_by,attestation_version),
      KEY month_end_attestation_company_period_idx (company_id,period_start,period_end,attested_at),
      CONSTRAINT month_end_attestation_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT month_end_attestation_user_fk FOREIGN KEY (attested_by) REFERENCES users(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    $definitions=release_v39_schema_column_definitions();
    foreach(['outbound_email_attempts','collection_message_templates','month_end_attestations'] as $table){
        $missing=array_values(array_filter(array_keys($definitions[$table]),static fn(string $column):bool=>!schema_column_exists($table,$column)));
        if(!$missing)continue;$rowCount=(int)db()->query("SELECT COUNT(*) FROM `$table`")->fetchColumn();
        if($rowCount>0)throw new RuntimeException('Schema 39 repair stopped because '.$table.' contains rows but is missing: '.implode(', ',$missing).'. Restore the verified structure; Tegh will not fabricate delivery or review provenance.');
        foreach($missing as $column)schema_add_column($table,$column,$definitions[$table][$column]);
    }
    // Foreign-key text columns must have the same character set and collation
    // as their Schema 38 parents. An interrupted empty CREATE can be normalized
    // safely; doing so on a populated partial could rewrite unverified evidence,
    // so that case remains a hard failure.
    foreach(['outbound_email_attempts','collection_message_templates','month_end_attestations'] as $table){
        $stmt=db()->prepare('SELECT engine,table_collation FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=?');$stmt->execute([$table]);$properties=$stmt->fetch();
        if(strtoupper((string)($properties['engine']??''))==='INNODB'&&strtolower((string)($properties['table_collation']??''))==='utf8mb4_unicode_ci')continue;
        $rowCount=(int)db()->query("SELECT COUNT(*) FROM `$table`")->fetchColumn();
        if($rowCount>0)throw new RuntimeException('Schema 39 repair stopped because '.$table.' contains rows but has an incompatible engine or collation. Restore the verified structure; Tegh will not rewrite delivery or review provenance.');
        db()->exec("ALTER TABLE `$table` ENGINE=InnoDB, CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    }
    foreach(['outbound_email_attempts','collection_message_templates','month_end_attestations'] as $table)if(!schema_index_exists($table,'PRIMARY'))db()->exec("ALTER TABLE `$table` ADD PRIMARY KEY (`id`)");
    foreach([
      ['payroll_runs','payroll_runs_create_operation_uq','company_id,created_by,create_operation_key',true],
      ['native_agent_collection_drafts','native_agent_collection_attempt_idx','delivery_attempt_id',false],
      ['outbound_email_attempts','outbound_email_attempt_operation_uq','operation_key',true],
      ['outbound_email_attempts','outbound_email_attempt_number_uq','outbound_email_id,attempt_number',true],
      ['outbound_email_attempts','outbound_email_attempt_company_outcome_idx','company_id,outcome,started_at',false],
      ['outbound_email_attempts','outbound_email_attempt_collection_idx','collection_draft_id,started_at',false],
      ['collection_message_templates','collection_template_company_tone_length_revision_uq','company_id,tone,message_length,revision',true],
      ['collection_message_templates','collection_template_company_current_idx','company_id,tone,message_length,created_at',false],
      ['month_end_attestations','month_end_attestation_identity_uq','company_id,period_start,evidence_hash,attested_by,attestation_version',true],
      ['month_end_attestations','month_end_attestation_company_period_idx','company_id,period_start,period_end,attested_at',false],
    ] as [$table,$name,$columns,$unique])schema_add_index($table,$name,$columns,$unique);
    foreach(release_v39_schema_foreign_keys() as $table=>$constraints)foreach($constraints as $name=>$definition)if(!schema_constraint_exists($table,$name))db()->exec("ALTER TABLE `$table` ADD CONSTRAINT `$name` $definition");
    schema_try_add_check('outbound_email_attempts','outbound_email_attempt_number_ck','attempt_number >= 1');
    schema_try_add_check('collection_message_templates','collection_template_revision_ck','revision >= 1');
    schema_try_add_check('month_end_attestations','month_end_attestation_period_ck','period_start <= period_end AND attestation_version >= 1');

    // A predecessor `sending` row has no conclusive acceptance evidence. Mark
    // only the new additive outcome field; never infer Sent or Failed.
    db()->exec("UPDATE native_agent_collection_drafts SET delivery_outcome='manual_review' WHERE state='sending' AND delivery_outcome='none'");
    db()->exec("UPDATE outbound_emails e JOIN native_agent_collection_drafts d ON d.outbound_email_id=e.id SET e.status='manual_review' WHERE d.state='sending' AND e.status='pending'");
}
