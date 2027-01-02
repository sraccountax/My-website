<?php
declare(strict_types=1);

// Stage B: Schema upgrades v18 to v32 with their seeds and backfills. Moved unchanged from migrations.php, which loads this file.

function ensure_v18_system_incident_schema(): void
{
    db()->exec("CREATE TABLE IF NOT EXISTS platform_incident_log (
      id VARCHAR(64) PRIMARY KEY,
      occurred_at DATETIME(6) NOT NULL,
      severity ENUM('info','warning','error','critical') NOT NULL DEFAULT 'info',
      source VARCHAR(40) NOT NULL,
      route VARCHAR(180) NOT NULL,
      method VARCHAR(12) NOT NULL,
      http_status INT NULL,
      error_code VARCHAR(120) NOT NULL,
      public_message VARCHAR(1000) NOT NULL,
      internal_message LONGTEXT NOT NULL,
      exception_class VARCHAR(200) NULL,
      exception_file VARCHAR(1000) NULL,
      exception_line INT NULL,
      stack_trace LONGTEXT NULL,
      request_id VARCHAR(80) NOT NULL,
      user_id VARCHAR(64) NULL,
      user_email VARCHAR(254) NULL,
      company_id VARCHAR(64) NULL,
      ip_hash CHAR(64) NOT NULL DEFAULT '',
      user_agent_hash CHAR(64) NOT NULL DEFAULT '',
      context_json LONGTEXT NOT NULL,
      created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      KEY platform_incident_occurred_idx (occurred_at),
      KEY platform_incident_severity_idx (severity,occurred_at),
      KEY platform_incident_route_idx (route,occurred_at),
      KEY platform_incident_request_idx (request_id),
      KEY platform_incident_user_idx (user_id,occurred_at),
      KEY platform_incident_company_idx (company_id,occurred_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
}

function ensure_fx_accounts(): void
{
    if (!schema_table_exists('companies') || !schema_table_exists('accounts')) return;
    $companies = db()->query('SELECT id FROM companies')->fetchAll();
    $exists = db()->prepare("SELECT COUNT(*) FROM accounts WHERE company_id = ? AND code = '6850'");
    $insert = db()->prepare("INSERT INTO accounts (id, company_id, code, name, account_type, normal_balance, is_control)
        VALUES (?, ?, '6850', 'Foreign Exchange Gain / Loss', 'expense', 'debit', 0)");
    foreach ($companies as $company) {
        $companyId = (string)$company['id'];
        $exists->execute([$companyId]);
        if ((int)$exists->fetchColumn() === 0) $insert->execute([new_id('account'), $companyId]);
    }
}

function ensure_default_invoice_templates(): void
{
    if (!schema_table_exists('invoice_templates')) return;
    $companies = db()->query('SELECT id, province FROM companies')->fetchAll();
    $presets = [
        ['Tegh Standard', 'classic', '#884721', 'INVOICE', 'Thank you for your business.'],
        ['Tegh Modern', 'modern', '#1F5EFF', 'INVOICE', 'Thank you. We appreciate your business.'],
        ['Tegh Minimal', 'minimal', '#111827', 'INVOICE', 'Thank you for your business.'],
        ['Tegh Professional', 'professional', '#0B4F6C', 'TAX INVOICE', 'We appreciate your prompt payment.'],
        ['Tegh Compact', 'compact', '#6B4EFF', 'INVOICE', 'Thank you.'],
    ];
    $defaultCount = db()->prepare('SELECT COUNT(*) FROM invoice_templates WHERE company_id = ? AND is_default = 1 AND active = 1');
    $find = db()->prepare('SELECT id FROM invoice_templates WHERE company_id = ? AND name = ? LIMIT 1');
    // Older installations can still carry the pre-Tegh "SR Books Standard"
    // template. Normalize it without losing a customized logo/address/footer.
    // If Tegh Standard was already seeded by a prior build, a legacy default is
    // merged into Tegh Standard and then deactivated; historical invoices keep
    // their frozen snapshots and template foreign key.
    $legacyFind = db()->prepare("SELECT * FROM invoice_templates WHERE company_id = ? AND name = 'SR Books Standard' LIMIT 1");
    $teghFind = db()->prepare("SELECT * FROM invoice_templates WHERE company_id = ? AND name = 'Tegh Standard' LIMIT 1");
    $mergeLegacy = db()->prepare("UPDATE invoice_templates SET document_title=?,accent_color=?,layout_style=?,font_family=?,business_name_override=?,tax_number_override=?,logo_data=?,business_address=?,business_email=?,business_phone=?,payment_instructions=?,footer=?,show_tax_number=?,show_payment_instructions=?,is_default=1 WHERE id=? AND company_id=?");
    $insert = db()->prepare("INSERT INTO invoice_templates
        (id, company_id, name, is_default, document_title, accent_color, layout_style, business_address, payment_instructions, footer, show_tax_number, show_payment_instructions)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Payment is due by the date shown above.', ?, 1, 1)");
    foreach ($companies as $company) {
        $companyId = (string)$company['id'];
        $legacyFind->execute([$companyId]);
        $legacy = $legacyFind->fetch();
        if ($legacy) {
            $teghFind->execute([$companyId]);
            $tegh = $teghFind->fetch();
            if (!$tegh) {
                db()->prepare("UPDATE invoice_templates SET name='Tegh Standard' WHERE id=? AND company_id=?")
                    ->execute([(string)$legacy['id'],$companyId]);
            } elseif ((bool)$legacy['is_default']) {
                db()->prepare('UPDATE invoice_templates SET is_default=0 WHERE company_id=?')->execute([$companyId]);
                $mergeLegacy->execute([
                    (string)$legacy['document_title'],(string)$legacy['accent_color'],(string)($legacy['layout_style']??'classic'),(string)($legacy['font_family']??'Arial'),
                    $legacy['business_name_override']??null,$legacy['tax_number_override']??null,$legacy['logo_data']??null,$legacy['business_address']??null,
                    $legacy['business_email']??null,$legacy['business_phone']??null,$legacy['payment_instructions']??null,$legacy['footer']??null,
                    (int)($legacy['show_tax_number']??1),(int)($legacy['show_payment_instructions']??1),(string)$tegh['id'],$companyId,
                ]);
                db()->prepare('UPDATE invoice_templates SET active=0,is_default=0 WHERE id=? AND company_id=?')->execute([(string)$legacy['id'],$companyId]);
            } else {
                $previousName='Previous Invoice Template '.substr((string)$legacy['id'],-6);
                db()->prepare('UPDATE invoice_templates SET name=? WHERE id=? AND company_id=?')->execute([$previousName,(string)$legacy['id'],$companyId]);
            }
        }
        $defaultCount->execute([$companyId]);
        $needsDefault = (int)$defaultCount->fetchColumn() === 0;
        $address = (string)$company['province'] . ', Canada';
        foreach ($presets as $index => [$name,$style,$accent,$title,$footer]) {
            $find->execute([$companyId,$name]);
            if ($find->fetchColumn() !== false) continue;
            try {
                $insert->execute([new_id('invtemplate'),$companyId,$name,($needsDefault && $index===0)?1:0,$title,$accent,$style,$address,$footer]);
                if ($needsDefault && $index===0) $needsDefault=false;
            } catch (PDOException $error) {
                if ((string)$error->getCode() !== '23000') throw $error;
            }
        }
    }
}

function ensure_v22_invoice_template_and_payroll_match_schema(): void
{
    if (schema_table_exists('invoice_templates')) {
        schema_add_column('invoice_templates','layout_style',"VARCHAR(30) NOT NULL DEFAULT 'classic' AFTER `accent_color`");
        schema_add_column('invoice_templates','business_name_override','VARCHAR(160) NULL AFTER `layout_style`');
        schema_add_column('invoice_templates','tax_number_override','VARCHAR(40) NULL AFTER `business_name_override`');
        schema_add_column('invoice_templates','logo_data','MEDIUMTEXT NULL AFTER `tax_number_override`');
    }
    if (schema_table_exists('payroll_remittances')) {
        // Schema 21 required a journal for every remittance. Schema 22 also
        // supports payroll-record-only mode, so the journal relationship must
        // be nullable on upgraded databases as it is on a fresh schema.
        if (schema_column_exists('payroll_remittances','journal_entry_id') && !schema_column_nullable('payroll_remittances','journal_entry_id')) {
            db()->exec('ALTER TABLE payroll_remittances MODIFY journal_entry_id VARCHAR(64) NULL');
        }
        schema_add_column('payroll_remittances','bank_transaction_id','VARCHAR(64) NULL AFTER `bank_account_id`');
        if (!schema_index_exists('payroll_remittances','payroll_remittances_bank_transaction_uq')) {
            db()->exec('ALTER TABLE payroll_remittances ADD UNIQUE KEY payroll_remittances_bank_transaction_uq (bank_transaction_id)');
        }
        if (!schema_constraint_exists('payroll_remittances','payroll_remittances_bank_transaction_fk')) {
            db()->exec('ALTER TABLE payroll_remittances ADD CONSTRAINT payroll_remittances_bank_transaction_fk FOREIGN KEY (bank_transaction_id) REFERENCES bank_transactions(id) ON DELETE SET NULL');
        }
    }
}

function ensure_v23_invoice_template_font_schema(): void
{
    if (!schema_table_exists('invoice_templates')) return;
    schema_add_column('invoice_templates','font_family',"VARCHAR(40) NOT NULL DEFAULT 'Arial' AFTER `layout_style`");
}

function ensure_v24_bill_product_service_schema(): void
{
    if (!schema_table_exists('bills') || !schema_table_exists('products_services')) return;
    schema_add_column('bills','product_service_id','VARCHAR(64) NULL AFTER `vendor_id`');
    if (!schema_index_exists('bills','bills_product_service_idx')) {
        db()->exec('ALTER TABLE bills ADD KEY bills_product_service_idx (company_id, product_service_id)');
    }
    if (!schema_constraint_exists('bills','bills_product_service_fk')) {
        db()->exec('ALTER TABLE bills ADD CONSTRAINT bills_product_service_fk FOREIGN KEY (product_service_id) REFERENCES products_services(id) ON DELETE SET NULL');
    }
}

function ensure_v25_bill_quantity_schema(): void
{
    if (!schema_table_exists('bills')) return;
    schema_add_column('bills','quantity_milli','BIGINT NOT NULL DEFAULT 1000 AFTER `product_service_id`');
    db()->exec('UPDATE bills SET quantity_milli=1000 WHERE quantity_milli IS NULL OR quantity_milli<=0');
}

function ensure_v26_expense_tax_schema(): void
{
    if (!schema_table_exists('expenses')) return;
    schema_add_column('expenses','gst_hst_cents','BIGINT NOT NULL DEFAULT 0 AFTER `subtotal_cents`');
    schema_add_column('expenses','pst_cents','BIGINT NOT NULL DEFAULT 0 AFTER `gst_hst_cents`');
    schema_add_column('expenses','tax_entry_mode',"ENUM('none','exclusive','inclusive') NOT NULL DEFAULT 'none' AFTER `tax_cents`");
    db()->exec("UPDATE expenses SET gst_hst_cents=tax_cents, pst_cents=0, tax_entry_mode=IF(tax_cents>0,'exclusive','none') WHERE gst_hst_cents=0 AND pst_cents=0");
}

function ensure_v27_controls_currency_ai_schema(): void
{
    if (schema_table_exists('expenses')) {
        schema_add_column('expenses','currency',"CHAR(3) NOT NULL DEFAULT 'CAD' AFTER `paid_from_account_id`");
        schema_add_column('expenses','exchange_rate_micros','BIGINT NOT NULL DEFAULT 1000000 AFTER `currency`');
        schema_add_column('expenses','foreign_subtotal_cents','BIGINT NOT NULL DEFAULT 0 AFTER `exchange_rate_micros`');
        schema_add_column('expenses','foreign_gst_hst_cents','BIGINT NOT NULL DEFAULT 0 AFTER `foreign_subtotal_cents`');
        schema_add_column('expenses','foreign_pst_cents','BIGINT NOT NULL DEFAULT 0 AFTER `foreign_gst_hst_cents`');
        schema_add_column('expenses','foreign_tax_cents','BIGINT NOT NULL DEFAULT 0 AFTER `foreign_pst_cents`');
        schema_add_column('expenses','foreign_total_cents','BIGINT NOT NULL DEFAULT 0 AFTER `foreign_tax_cents`');
        db()->exec("UPDATE expenses e JOIN companies c ON c.id=e.company_id SET e.currency=c.currency,e.exchange_rate_micros=1000000,e.foreign_subtotal_cents=e.subtotal_cents,e.foreign_gst_hst_cents=e.gst_hst_cents,e.foreign_pst_cents=e.pst_cents,e.foreign_tax_cents=e.tax_cents,e.foreign_total_cents=e.total_cents WHERE e.foreign_total_cents=0");
    }
    db()->exec("CREATE TABLE IF NOT EXISTS ai_agent_action_authorizations (
      id VARCHAR(64) PRIMARY KEY,
      company_id VARCHAR(64) NOT NULL,
      user_id VARCHAR(64) NOT NULL,
      action_type VARCHAR(60) NOT NULL,
      payload_json LONGTEXT NOT NULL,
      payload_hash CHAR(64) NOT NULL,
      status ENUM('pending','authorized','completed','expired','cancelled') NOT NULL DEFAULT 'pending',
      expires_at DATETIME NOT NULL,
      authorized_at DATETIME NULL,
      completed_at DATETIME NULL,
      journal_entry_id VARCHAR(64) NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY ai_action_company_user_idx (company_id,user_id,created_at),
      KEY ai_action_status_idx (status,expires_at),
      CONSTRAINT ai_action_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT ai_action_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS ai_agent_preferences (
      id VARCHAR(64) PRIMARY KEY,
      company_id VARCHAR(64) NOT NULL,
      user_id VARCHAR(64) NOT NULL,
      preference_key VARCHAR(120) NOT NULL,
      preference_json LONGTEXT NOT NULL,
      source VARCHAR(40) NOT NULL DEFAULT 'user_approved',
      active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY ai_pref_company_user_key_uq (company_id,user_id,preference_key),
      CONSTRAINT ai_pref_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT ai_pref_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
}

function ensure_advanced_accounts(): void
{
    if (!schema_table_exists('companies') || !schema_table_exists('accounts')) return;
    $companies = db()->query('SELECT id FROM companies'.(function_exists('tegh_canadian_companies_where')?tegh_canadian_companies_where():''))->fetchAll();
    $specs = [
        ['6810', 'Depreciation Expense', 'expense', 'debit', 0],
        ['2350', 'Employer Payroll Levy Payable', 'liability', 'credit', 1],
        ['7020', 'Employer Payroll Levy Expense', 'expense', 'debit', 0],
    ];
    $exists = db()->prepare('SELECT COUNT(*) FROM accounts WHERE company_id = ? AND code = ?');
    $insert = db()->prepare('INSERT INTO accounts (id, company_id, code, name, account_type, normal_balance, is_control) VALUES (?, ?, ?, ?, ?, ?, ?)');
    foreach ($companies as $company) {
        $companyId = (string)$company['id'];
        foreach ($specs as [$code, $name, $type, $normal, $control]) {
            $exists->execute([$companyId, $code]);
            if ((int)$exists->fetchColumn() === 0) {
                $insert->execute([new_id('account'), $companyId, $code, $name, $type, $normal, $control]);
            }
        }
    }
}

function backfill_invoice_v4_snapshots(): void
{
    if (!schema_column_exists('invoices', 'template_snapshot_json')) return;
    $stmt = db()->query("SELECT i.id, i.template_id, i.template_snapshot_json, i.customer_snapshot_json,
        c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone,
        c.billing_address AS customer_address, c.province AS customer_province,
        co.name AS company_name, co.legal_name, co.province AS company_province, co.tax_number,
        t.name AS template_name, t.document_title, t.accent_color, t.business_address,
        t.business_email, t.business_phone, t.payment_instructions, t.footer,
        t.show_tax_number, t.show_payment_instructions
        FROM invoices i
        JOIN customers c ON c.id = i.customer_id
        JOIN companies co ON co.id = i.company_id
        LEFT JOIN invoice_templates t ON t.id = i.template_id
        WHERE i.template_snapshot_json IS NULL OR i.customer_snapshot_json IS NULL");
    $update = db()->prepare('UPDATE invoices SET template_snapshot_json = COALESCE(template_snapshot_json, ?),
        customer_snapshot_json = COALESCE(customer_snapshot_json, ?) WHERE id = ?');
    foreach ($stmt->fetchAll() as $row) {
        $template = [
            'id' => $row['template_id'] !== null ? (string)$row['template_id'] : null,
            'name' => (string)($row['template_name'] ?? 'Tegh Standard'),
            'documentTitle' => (string)($row['document_title'] ?? 'INVOICE'),
            'accentColor' => (string)($row['accent_color'] ?? '#C94F2D'),
            'businessName' => (string)$row['company_name'],
            'legalName' => (string)$row['legal_name'],
            'businessAddress' => (string)($row['business_address'] ?? ((string)$row['company_province'] . ', Canada')),
            'businessEmail' => $row['business_email'] !== null ? (string)$row['business_email'] : null,
            'businessPhone' => $row['business_phone'] !== null ? (string)$row['business_phone'] : null,
            'taxNumber' => $row['tax_number'] !== null ? (string)$row['tax_number'] : null,
            'paymentInstructions' => $row['payment_instructions'] !== null ? (string)$row['payment_instructions'] : null,
            'footer' => $row['footer'] !== null ? (string)$row['footer'] : null,
            'showTaxNumber' => (bool)($row['show_tax_number'] ?? true),
            'showPaymentInstructions' => (bool)($row['show_payment_instructions'] ?? true),
        ];
        $customer = [
            'name' => (string)$row['customer_name'],
            'email' => $row['customer_email'] !== null ? (string)$row['customer_email'] : null,
            'phone' => $row['customer_phone'] !== null ? (string)$row['customer_phone'] : null,
            'billingAddress' => $row['customer_address'] !== null ? (string)$row['customer_address'] : null,
            'province' => $row['customer_province'] !== null ? (string)$row['customer_province'] : null,
        ];
        $update->execute([
            json_encode($template, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
            json_encode($customer, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
            (string)$row['id'],
        ]);
    }
}

function ensure_v6_seed_data(?string $onlyCompanyId = null): void
{
    if (!schema_table_exists('companies')) return;
    if ($onlyCompanyId === null) {
        // Full-install migration path: existing companies may still require the
        // advanced accounts and legacy period-lock conversion.
        ensure_advanced_accounts();
        if (schema_table_exists('period_locks') && schema_table_exists('accounting_controls')) {
            $legacy = db()->query("SELECT ac.company_id, ac.closed_through_date,
                (SELECT cm.user_id FROM company_members cm WHERE cm.company_id=ac.company_id AND cm.role='owner' ORDER BY cm.created_at LIMIT 1) AS owner_id
                FROM accounting_controls ac WHERE ac.closed_through_date IS NOT NULL")->fetchAll();
            $insertLegacy = db()->prepare("INSERT INTO period_locks (id,company_id,period_start,period_end,locked,reason,updated_by)
                VALUES (?,?,'1900-01-01',?,1,'Carried forward from the previous period control',?)
                ON DUPLICATE KEY UPDATE locked=VALUES(locked),reason=VALUES(reason),updated_by=VALUES(updated_by)");
            foreach ($legacy as $row) {
                if ($row['owner_id'] !== null) $insertLegacy->execute([new_id('periodlock'),$row['company_id'],$row['closed_through_date'],$row['owner_id']]);
            }
            db()->exec('UPDATE accounting_controls SET closed_through_date = NULL WHERE closed_through_date IS NOT NULL');
        }
        $companies = db()->query('SELECT id, province, business_type, country FROM companies'.(function_exists('tegh_canadian_companies_where')?tegh_canadian_companies_where():''))->fetchAll();
    } else {
        // New-company path: do not rescan/reseed every tenant while the company
        // creation transaction is open. The default chart already contains the
        // v6 control accounts, so only this company's levy/rate rows are needed.
        $companyStmt = db()->prepare('SELECT id, province, business_type, country FROM companies WHERE id = ? LIMIT 1');
        $companyStmt->execute([$onlyCompanyId]);
        $companies = $companyStmt->fetchAll();
    }
    $profileInsert = db()->prepare("INSERT INTO employer_levy_profiles
        (company_id, jurisdiction, applicability, posting_mode, eligible_for_exemption, expense_account_id, payable_account_id, updated_by)
        SELECT ?, ?, ?, 'report_only', 1,
          (SELECT id FROM accounts WHERE company_id=? AND code='7020' LIMIT 1),
          (SELECT id FROM accounts WHERE company_id=? AND code='2350' LIMIT 1),
          cm.user_id FROM company_members cm
        WHERE cm.company_id = ? AND cm.role = 'owner' ORDER BY cm.created_at LIMIT 1
        ON DUPLICATE KEY UPDATE jurisdiction=VALUES(jurisdiction),
          expense_account_id=COALESCE(employer_levy_profiles.expense_account_id,VALUES(expense_account_id)),
          payable_account_id=COALESCE(employer_levy_profiles.payable_account_id,VALUES(payable_account_id))");
    $rateExists = db()->prepare('SELECT COUNT(*) FROM employer_levy_rates WHERE company_id = ? AND jurisdiction = ? AND effective_from = ?');
    $rateInsert = db()->prepare('INSERT INTO employer_levy_rates
        (id, company_id, jurisdiction, label, effective_from, payroll_min_cents, payroll_max_cents, exemption_cents, exemption_threshold_cents, rate_bps, rate_decimal, source_url, active, created_by)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, cm.user_id FROM company_members cm
        WHERE cm.company_id = ? AND cm.role = \'owner\' ORDER BY cm.created_at LIMIT 1');
    $statExists = db()->prepare('SELECT COUNT(*) FROM statutory_rates WHERE company_id = ? AND rate_key = ? AND effective_from = ?');
    $statInsert = db()->prepare('INSERT INTO statutory_rates
        (id, company_id, jurisdiction, person_type, rate_key, label, effective_from, value_decimal, value_cents, metadata_json, source_url, source_label, status, created_by, approved_by)
        SELECT ?, ?, ?, \'employee\', ?, ?, ?, ?, ?, \'{}\', ?, ?, \'active\', cm.user_id, cm.user_id FROM company_members cm
        WHERE cm.company_id = ? AND cm.role = \'owner\' ORDER BY cm.created_at LIMIT 1');
    foreach ($companies as $company) {
        $companyId = (string)$company['id'];
        // R220: Canadian employer levies and payroll rates apply only to Canadian (and India-pack) companies; payroll is refused elsewhere.
        $countryCode = function_exists('tegh_country_code') ? (tegh_country_code((string)($company['country'] ?? 'Canada')) ?? 'CA') : 'CA';
        if (!in_array($countryCode, ['CA', 'IN'], true)) continue;
        $province = (string)$company['province'];
        $applicability = $province === 'ON' ? 'jurisdiction_default' : 'not_applicable';
        $profileInsert->execute([$companyId, $province, $applicability, $companyId, $companyId, $companyId]);
        if ($province === 'ON') {
            $bands = [
                [0,20000000,98,0.0098],[20000001,23000000,110,0.01101],[23000001,26000000,122,0.01223],
                [26000001,29000000,134,0.01344],[29000001,32000000,147,0.01465],[32000001,35000000,159,0.01586],
                [35000001,38000000,171,0.01708],[38000001,40000000,183,0.01829],[40000001,null,195,0.0195],
            ];
            $rateExists->execute([$companyId, 'ON', '2026-01-01']);
            if ((int)$rateExists->fetchColumn() === 0) {
                foreach ($bands as [$min,$max,$bps,$decimal]) {
                    $rateInsert->execute([new_id('levyrate'),$companyId,'ON','Ontario employer health tax','2026-01-01',$min,$max,100000000,500000000,$bps,$decimal,
                        'https://www.ontario.ca/document/employer-health-tax-eht',$companyId]);
                }
            }
        }
        $defaults = [
            ['CA','payroll.releaseYear','Approved payroll rate release year','2026-01-01',2026.0,null],
            ['CA','payroll.releaseComplete','Approved payroll rate release completeness marker','2026-01-01',1.0,null],
            ['CA','cpp.rate','CPP employee contribution rate','2026-01-01',0.0595,null],
            ['CA','cpp.baseRate','CPP base contribution rate','2026-01-01',0.0495,null],
            ['CA','cpp.ympe','CPP maximum pensionable earnings','2026-01-01',null,7460000],
            ['CA','cpp.yampe','CPP second earnings ceiling','2026-01-01',null,8500000],
            ['CA','cpp.basicExemption','CPP annual basic exemption','2026-01-01',null,350000],
            ['CA','cpp.max','CPP maximum employee contribution','2026-01-01',null,423045],
            ['CA','cpp.cpp2Rate','CPP second contribution rate','2026-01-01',0.04,null],
            ['CA','cpp.cpp2Max','CPP second maximum contribution','2026-01-01',null,41600],
            ['CA','ei.employeeRate','EI employee premium rate','2026-01-01',0.0163,null],
            ['CA','ei.employeeMax','EI maximum employee premium','2026-01-01',null,112307],
            ['CA','ei.employerRate','EI employer premium rate','2026-01-01',0.02282,null],
            ['CA','ei.mie','EI maximum insurable earnings','2026-01-01',null,6890000],
        ];
        foreach ($defaults as [$jur,$key,$label,$date,$decimal,$cents]) {
            $statExists->execute([$companyId,$key,$date]);
            if ((int)$statExists->fetchColumn() === 0) {
                $statInsert->execute([new_id('rate'),$companyId,$jur,$key,$label,$date,$decimal,$cents,
                    'https://www.canada.ca/en/revenue-agency/services/forms-publications/payroll/t4127-payroll-deductions-formulas.html',
                    'Official payroll deductions formulas',$companyId]);
            }
        }
    }
}

function backfill_audit_hash_chain(): void
{
    if (!schema_table_exists('audit_log') || !schema_column_exists('audit_log','entry_hash')) return;
    $companies = db()->query("SELECT DISTINCT company_id FROM audit_log ORDER BY company_id")->fetchAll();
    $select = db()->prepare('SELECT id,actor_user_id,actor_email,action,entity_type,entity_id,metadata_json,request_id,created_at FROM audit_log WHERE company_id=? ORDER BY created_at,id');
    $update = db()->prepare('UPDATE audit_log SET previous_hash=?,entry_hash=?,request_id=CASE WHEN request_id=\'\' THEN ? ELSE request_id END WHERE id=?');
    foreach ($companies as $company) {
        $companyId=(string)$company['company_id'];$previous='';$select->execute([$companyId]);
        foreach($select->fetchAll() as $row){$rid=(string)($row['request_id']?:'legacy');$created=(string)$row['created_at'];$entry=hash('sha256',implode('|',[$companyId,$previous,(string)$row['id'],(string)$row['actor_user_id'],(string)$row['actor_email'],(string)$row['action'],(string)$row['entity_type'],(string)$row['entity_id'],(string)$row['metadata_json'],$rid,$created]));$update->execute([$previous,$entry,$rid,(string)$row['id']]);$previous=$entry;}
    }
}

function seed_voucher_sequence_rows(): void
{
    if (!schema_table_exists('voucher_sequences') || !schema_table_exists('companies')) return;
    db()->exec("INSERT INTO voucher_sequences (company_id,next_serial) SELECT id,1 FROM companies ON DUPLICATE KEY UPDATE company_id=VALUES(company_id)");
}

function backfill_existing_vouchers(): void
{
    if (!schema_table_exists('vouchers') || !schema_table_exists('voucher_sequences') || !function_exists('voucher_register_saved')) return;
    $companies=db()->query('SELECT id FROM companies ORDER BY created_at,id')->fetchAll();
    foreach($companies as $company){
        $companyId=(string)$company['id'];
        $owner=db()->prepare("SELECT u.id,u.email FROM company_members cm JOIN users u ON u.id=cm.user_id WHERE cm.company_id=? ORDER BY (cm.role='owner') DESC,cm.created_at LIMIT 1");
        $owner->execute([$companyId]);$user=$owner->fetch();if(!$user)continue;
        $items=[];
        $queries=[
            ['invoice','AR','AR',"SELECT id,issue_date d,created_at,CONCAT('Customer invoice ',number) descr,total_cents amount,status,issued_journal_entry_id journal_id FROM invoices WHERE company_id=?"],
            ['bill','AP','AP',"SELECT id,bill_date d,created_at,CONCAT('Vendor bill ',number) descr,total_cents amount,status,issued_journal_entry_id journal_id FROM bills WHERE company_id=?"],
            ['expense','EX','EX',"SELECT id,expense_date d,created_at,CONCAT('Expense · ',vendor) descr,total_cents amount,'posted' status,journal_entry_id journal_id FROM expenses WHERE company_id=?"],
            ['bank_transaction','BS','BS',"SELECT id,transaction_date d,created_at,CONCAT('Bank statement · ',description) descr,ABS(amount_cents) amount,status,journal_entry_id journal_id FROM bank_transactions WHERE company_id=? AND status<>'duplicate'"],
            ['payroll_run','PL','PL',"SELECT id,pay_date d,created_at,CONCAT('Payroll through ',period_end) descr,gross_pay_cents amount,status,accrual_journal_entry_id journal_id FROM payroll_runs WHERE company_id=?"],
            ['manual_journal','GL','GL',"SELECT je.source_id id,je.entry_date d,je.created_at,CONCAT('Manual journal · ',je.memo) descr,COALESCE(SUM(jl.debit_cents),0) amount,je.status,je.id journal_id FROM journal_entries je LEFT JOIN journal_lines jl ON jl.journal_entry_id=je.id WHERE je.company_id=? AND je.source_type='manual_journal' GROUP BY je.id,je.source_id,je.entry_date,je.created_at,je.memo,je.status"],
        ];
        if (schema_table_exists('party_payments')) {
            $queries[]=['customer_payment','AR','AR',"SELECT id,payment_date d,created_at,CONCAT('Customer payment · ',reference) descr,amount_cents amount,status,journal_entry_id journal_id FROM party_payments WHERE company_id=? AND payment_type='customer'"];
            $queries[]=['vendor_payment','AP','AP',"SELECT id,payment_date d,created_at,CONCAT('Vendor payment · ',reference) descr,amount_cents amount,status,journal_entry_id journal_id FROM party_payments WHERE company_id=? AND payment_type='vendor'"];
        }
        foreach($queries as [$source,$prefix,$module,$sql]){$q=db()->prepare($sql);$q->execute([$companyId]);foreach($q->fetchAll() as $row){$row['_source']=$source;$row['_prefix']=$prefix;$row['_module']=$module;$items[]=$row;}}
        usort($items,static function(array $a,array $b):int{return [(string)$a['d'],(string)$a['created_at'],(string)$a['_source'],(string)$a['id']] <=> [(string)$b['d'],(string)$b['created_at'],(string)$b['_source'],(string)$b['id']];});
        db()->beginTransaction();
        try{
            foreach($items as $row){
                $status=(string)$row['status'];
                $posted=match((string)$row['_source']){
                    'invoice'=>$status!=='draft'&&$status!=='void',
                    'bill'=>$status!=='draft',
                    'bank_transaction'=>$status==='posted',
                    'payroll_run'=>in_array($status,['posted','paid'],true),
                    'manual_journal'=>$status==='posted',
                    default=>true,
                };
                voucher_register_saved($user,$companyId,(string)$row['_prefix'],(string)$row['_module'],(string)$row['_source'],(string)$row['id'],(string)$row['d'],(string)$row['descr'],abs((int)$row['amount']),$row['journal_id']!==null?(string)$row['journal_id']:null,$posted);
                if(in_array($status,['void','reversed','excluded'],true))voucher_mark_void($user,$companyId,(string)$row['_source'],(string)$row['id']);
            }
            db()->commit();
        }catch(Throwable $e){if(db()->inTransaction())db()->rollBack();throw $e;}
    }
}

/**
 * Schema 19 is an accounting-integrity upgrade. It adds only additive
 * relationships/metadata and deliberately does not rewrite posted journals,
 * voucher numbers or source documents.
 */
function ensure_v19_accounting_integrity_schema(): void
{
    schema_add_column('companies','pst_registered','TINYINT(1) NOT NULL DEFAULT 0 AFTER `tax_rate_bps`');
    schema_add_column('companies','pst_rate_bps','INT NOT NULL DEFAULT 0 AFTER `pst_registered`');
    schema_add_column('companies','pst_recoverable','TINYINT(1) NOT NULL DEFAULT 0 AFTER `pst_rate_bps`');
    schema_add_column('bank_transactions','reference','VARCHAR(120) NULL AFTER `description`');

    if (schema_table_exists('accounts')) {
        $exists=db()->prepare('SELECT COUNT(*) FROM accounts WHERE company_id=? AND code=?');
        $insert=db()->prepare('INSERT INTO accounts (id,company_id,code,name,account_type,normal_balance,is_control) VALUES (?,?,?,?,?,?,?)');
        foreach(db()->query('SELECT id FROM companies'.(function_exists('tegh_canadian_companies_where')?tegh_canadian_companies_where():''))->fetchAll() as $co){
            foreach([['1110','PST Recoverable','asset','debit',1],['2110','PST Payable','liability','credit',1]] as $spec){
                [$code,$name,$type,$normal,$control]=$spec;$exists->execute([(string)$co['id'],$code]);
                if((int)$exists->fetchColumn()===0)$insert->execute([new_id('account'),(string)$co['id'],$code,$name,$type,$normal,$control]);
            }
        }
    }

    schema_add_column('bills','gst_hst_cents','BIGINT NOT NULL DEFAULT 0 AFTER `subtotal_cents`');
    schema_add_column('bills','pst_cents','BIGINT NOT NULL DEFAULT 0 AFTER `gst_hst_cents`');
    schema_add_column('bills','tax_entry_mode',"ENUM('none','exclusive','inclusive') NOT NULL DEFAULT 'none' AFTER `tax_cents`");
    schema_add_column('bills','foreign_gst_hst_cents','BIGINT NOT NULL DEFAULT 0 AFTER `foreign_subtotal_cents`');
    schema_add_column('bills','foreign_pst_cents','BIGINT NOT NULL DEFAULT 0 AFTER `foreign_gst_hst_cents`');
    // Preserve historical totals exactly. Existing tax was the application's
    // GST/HST bucket; it is classified, not recalculated.
    db()->exec("UPDATE bills SET gst_hst_cents=tax_cents, foreign_gst_hst_cents=foreign_tax_cents, tax_entry_mode=IF(tax_cents>0,'exclusive','none') WHERE pst_cents=0 AND foreign_pst_cents=0 AND gst_hst_cents=0 AND foreign_gst_hst_cents=0");

    if (schema_table_exists('payroll_runs')) {
        db()->exec("ALTER TABLE payroll_runs MODIFY status ENUM('draft','verified','posted','paid','reversed') NOT NULL DEFAULT 'draft'");
        schema_add_column('payroll_runs','gl_status',"ENUM('not_ready','ready_to_post','posted','not_applicable','reversed') NOT NULL DEFAULT 'not_ready' AFTER `status`");
        schema_add_column('payroll_runs','gl_posted_by','VARCHAR(64) NULL AFTER `approved_at`');
        schema_add_column('payroll_runs','gl_posted_at','DATETIME NULL AFTER `gl_posted_by`');
        if (!schema_constraint_exists('payroll_runs','payroll_runs_gl_posted_user_fk')) {
            db()->exec('ALTER TABLE payroll_runs ADD CONSTRAINT payroll_runs_gl_posted_user_fk FOREIGN KEY (gl_posted_by) REFERENCES users(id) ON DELETE SET NULL');
        }
        // Classify legacy runs from immutable posting evidence. No journal or
        // source-document amounts are changed by this backfill.
        db()->exec("UPDATE payroll_runs pr
            LEFT JOIN payroll_journal_drafts pjd ON pjd.payroll_run_id=pr.id
            SET pr.gl_status=CASE
                WHEN pr.status='reversed' THEN 'reversed'
                WHEN pr.accrual_journal_entry_id IS NOT NULL THEN 'posted'
                WHEN pjd.status='draft' THEN 'ready_to_post'
                WHEN pr.status='draft' THEN 'not_ready'
                ELSE 'not_applicable'
            END,
            pr.gl_posted_by=CASE WHEN pr.accrual_journal_entry_id IS NOT NULL THEN pr.approved_by ELSE NULL END,
            pr.gl_posted_at=CASE WHEN pr.accrual_journal_entry_id IS NOT NULL THEN pr.approved_at ELSE NULL END");
        db()->exec("UPDATE payroll_runs SET status='verified' WHERE status='posted' AND gl_status='ready_to_post' AND accrual_journal_entry_id IS NULL");
    }

    db()->exec("CREATE TABLE IF NOT EXISTS transaction_sequences (
      company_id VARCHAR(64) NOT NULL, prefix VARCHAR(4) NOT NULL,
      next_serial BIGINT UNSIGNED NOT NULL DEFAULT 1,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (company_id,prefix),
      CONSTRAINT transaction_sequences_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT transaction_sequences_next_ck CHECK (next_serial > 0)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    // Seed next module numbers above any existing matching voucher numbers.
    // This never renumbers or mutates historical vouchers.
    db()->exec("INSERT INTO transaction_sequences (company_id,prefix,next_serial)
      SELECT company_id,prefix,COALESCE(MAX(CASE WHEN voucher_number REGEXP '^[A-Z]{2,4}-[0-9]+$' THEN CAST(SUBSTRING_INDEX(voucher_number,'-',-1) AS UNSIGNED) ELSE 0 END),0)+1
      FROM vouchers WHERE prefix REGEXP '^[A-Z]{2,4}$' GROUP BY company_id,prefix
      ON DUPLICATE KEY UPDATE next_serial=GREATEST(next_serial,VALUES(next_serial))");

    db()->exec("CREATE TABLE IF NOT EXISTS bank_match_groups (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL, bank_account_id VARCHAR(64) NOT NULL,
      status ENUM('matched','unreconciled') NOT NULL DEFAULT 'matched',
      bank_amount_cents BIGINT NOT NULL, book_amount_cents BIGINT NOT NULL,
      adjustment_journal_entry_id VARCHAR(64) NULL, adjustment_reversal_journal_entry_id VARCHAR(64) NULL, matched_by VARCHAR(64) NOT NULL, matched_at DATETIME NOT NULL,
      unreconciled_by VARCHAR(64) NULL, unreconciled_at DATETIME NULL, unreconcile_reason VARCHAR(1000) NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY bank_match_groups_account_idx (company_id,bank_account_id,status,matched_at),
      CONSTRAINT bank_match_groups_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT bank_match_groups_account_fk FOREIGN KEY (bank_account_id) REFERENCES bank_accounts(id) ON DELETE CASCADE,
      CONSTRAINT bank_match_groups_adjustment_fk FOREIGN KEY (adjustment_journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
      CONSTRAINT bank_match_groups_adjustment_reversal_fk FOREIGN KEY (adjustment_reversal_journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
      CONSTRAINT bank_match_groups_matched_user_fk FOREIGN KEY (matched_by) REFERENCES users(id),
      CONSTRAINT bank_match_groups_unreconciled_user_fk FOREIGN KEY (unreconciled_by) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT bank_match_groups_balanced_ck CHECK (bank_amount_cents=book_amount_cents)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    if (!schema_column_exists('bank_match_groups','adjustment_reversal_journal_entry_id')) {
        db()->exec("ALTER TABLE bank_match_groups ADD COLUMN adjustment_reversal_journal_entry_id VARCHAR(64) NULL AFTER adjustment_journal_entry_id");
    }
    if (!schema_constraint_exists('bank_match_groups','bank_match_groups_adjustment_reversal_fk')) {
        db()->exec("ALTER TABLE bank_match_groups ADD CONSTRAINT bank_match_groups_adjustment_reversal_fk FOREIGN KEY (adjustment_reversal_journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL");
    }

    db()->exec("CREATE TABLE IF NOT EXISTS bank_match_bank_items (
      match_group_id VARCHAR(64) NOT NULL, bank_transaction_id VARCHAR(64) NOT NULL, amount_cents BIGINT NOT NULL,
      PRIMARY KEY(match_group_id,bank_transaction_id), KEY bank_match_bank_items_tx_idx(bank_transaction_id),
      CONSTRAINT bank_match_bank_items_group_fk FOREIGN KEY(match_group_id) REFERENCES bank_match_groups(id) ON DELETE CASCADE,
      CONSTRAINT bank_match_bank_items_tx_fk FOREIGN KEY(bank_transaction_id) REFERENCES bank_transactions(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS bank_match_book_items (
      match_group_id VARCHAR(64) NOT NULL, journal_entry_id VARCHAR(64) NOT NULL, amount_cents BIGINT NOT NULL,
      PRIMARY KEY(match_group_id,journal_entry_id), KEY bank_match_book_items_journal_idx(journal_entry_id),
      CONSTRAINT bank_match_book_items_group_fk FOREIGN KEY(match_group_id) REFERENCES bank_match_groups(id) ON DELETE CASCADE,
      CONSTRAINT bank_match_book_items_journal_fk FOREIGN KEY(journal_entry_id) REFERENCES journal_entries(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS reconciliation_match_groups (
      reconciliation_id VARCHAR(64) NOT NULL, match_group_id VARCHAR(64) NOT NULL,
      PRIMARY KEY(reconciliation_id,match_group_id),
      CONSTRAINT reconciliation_match_groups_reconciliation_fk FOREIGN KEY(reconciliation_id) REFERENCES reconciliations(id) ON DELETE CASCADE,
      CONSTRAINT reconciliation_match_groups_match_fk FOREIGN KEY(match_group_id) REFERENCES bank_match_groups(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
}

/**
 * Schema 20 is a release-security upgrade. Password reset tokens are stored
 * only as hashes, expire quickly and are never exposed through authenticated
 * accounting APIs. This migration is additive and does not touch accounting
 * records, journals or historical sessions.
 */
function ensure_v20_release_audit_schema(): void
{
    db()->exec("CREATE TABLE IF NOT EXISTS password_reset_requests (
      id VARCHAR(64) PRIMARY KEY,
      user_id VARCHAR(64) NULL,
      email_hash CHAR(64) NOT NULL,
      token_hash CHAR(64) NOT NULL,
      requested_ip_hash CHAR(64) NOT NULL,
      expires_at DATETIME NOT NULL,
      used_at DATETIME NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY password_reset_token_uq (token_hash),
      KEY password_reset_user_created_idx (user_id,created_at),
      KEY password_reset_email_created_idx (email_hash,created_at),
      KEY password_reset_expiry_idx (expires_at,used_at),
      CONSTRAINT password_reset_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
}

/**
 * Schema 21 records whether an invoice belongs to a recurring workflow.
 * The flags are additive, default to false for historical one-off documents,
 * and do not modify balances, journals, payments, or reconciliation records.
 */
function ensure_v21_recurring_document_flags(): void
{
    schema_add_column('invoices', 'is_recurring', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER `issued_journal_entry_id`');
    schema_add_column('bills', 'is_recurring', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER `issued_journal_entry_id`');

    // Recurring vendor invoices have always used an RB- number. Preserve that
    // deterministic history when upgrading an existing installation.
    db()->exec("UPDATE bills SET is_recurring = 1 WHERE is_recurring = 0 AND number LIKE 'RB-%'");
}

function ensure_v28_reporting_framework_schema(): void
{
    if (!schema_table_exists('companies')) return;
    schema_add_column('companies','reporting_framework',"ENUM('not_set','aspe','ifrs','other') NOT NULL DEFAULT 'not_set' AFTER `tax_reporting_profile`");
}

function ensure_v29_ai_agent_schema(): void
{
    if (!schema_table_exists('companies') || !schema_table_exists('users')) return;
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
}

function ensure_v30_master_import_schema(): void
{
    if (!schema_table_exists('customers') || !schema_table_exists('vendors')) return;
    schema_add_column('customers','contact_name','VARCHAR(160) NULL AFTER `name`');
    schema_add_column('customers','address_line1','VARCHAR(180) NULL AFTER `billing_address`');
    schema_add_column('customers','address_line2','VARCHAR(180) NULL AFTER `address_line1`');
    schema_add_column('customers','city','VARCHAR(100) NULL AFTER `address_line2`');
    schema_add_column('customers','postal_code','VARCHAR(20) NULL AFTER `province`');
    schema_add_column('customers','country',"VARCHAR(80) NOT NULL DEFAULT 'Canada' AFTER `postal_code`");
    schema_add_column('customers','default_terms_days','INT NOT NULL DEFAULT 30 AFTER `country`');
    schema_add_column('customers','notes','VARCHAR(2000) NULL AFTER `default_terms_days`');
    schema_add_column('customers','status',"ENUM('active','on_hold','inactive') NOT NULL DEFAULT 'active' AFTER `notes`");
    schema_add_column('customers','hold_remarks','VARCHAR(1000) NULL AFTER `status`');
    schema_add_column('customers','hold_at','DATETIME NULL AFTER `hold_remarks`');
    schema_add_column('customers','hold_by','VARCHAR(64) NULL AFTER `hold_at`');
    schema_add_column('customers','release_remarks','VARCHAR(1000) NULL AFTER `hold_by`');
    schema_add_column('customers','released_at','DATETIME NULL AFTER `release_remarks`');
    schema_add_column('customers','released_by','VARCHAR(64) NULL AFTER `released_at`');
    schema_add_column('customers','updated_at','TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER `created_at`');
    schema_add_index('customers','customers_company_status_idx','company_id,status,name');

    schema_add_column('vendors','contact_name','VARCHAR(160) NULL AFTER `name`');
    schema_add_column('vendors','phone','VARCHAR(60) NULL AFTER `email`');
    schema_add_column('vendors','address_line1','VARCHAR(180) NULL AFTER `address`');
    schema_add_column('vendors','address_line2','VARCHAR(180) NULL AFTER `address_line1`');
    schema_add_column('vendors','city','VARCHAR(100) NULL AFTER `address_line2`');
    schema_add_column('vendors','province','CHAR(2) NULL AFTER `city`');
    schema_add_column('vendors','postal_code','VARCHAR(20) NULL AFTER `province`');
    schema_add_column('vendors','country',"VARCHAR(80) NOT NULL DEFAULT 'Canada' AFTER `postal_code`");
    schema_add_column('vendors','notes','VARCHAR(2000) NULL AFTER `default_currency`');
    schema_add_column('vendors','status',"ENUM('active','inactive') NOT NULL DEFAULT 'active' AFTER `notes`");
    schema_add_index('vendors','vendors_company_status_idx','company_id,status,name');
    schema_add_column('invoices','import_reference','VARCHAR(120) NULL AFTER `purchase_order`');
    schema_add_index('invoices','invoices_company_import_ref_uq','company_id,import_reference',true);
    schema_add_column('bills','import_reference','VARCHAR(120) NULL AFTER `memo`');
    schema_add_index('bills','bills_company_import_ref_uq','company_id,import_reference',true);

    db()->exec("UPDATE customers SET status=CASE WHEN active=1 THEN 'active' ELSE 'inactive' END WHERE status IS NULL OR status=''");
    db()->exec("UPDATE vendors SET status=CASE WHEN active=1 THEN 'active' ELSE 'inactive' END WHERE status IS NULL OR status=''");

    db()->exec("CREATE TABLE IF NOT EXISTS party_opening_balances (
      id VARCHAR(64) PRIMARY KEY,
      company_id VARCHAR(64) NOT NULL,
      party_type ENUM('customer','vendor') NOT NULL,
      party_id VARCHAR(64) NOT NULL,
      effective_date DATE NOT NULL,
      amount_cents BIGINT NOT NULL,
      offset_account_id VARCHAR(64) NOT NULL,
      journal_entry_id VARCHAR(64) NOT NULL,
      voucher_id VARCHAR(64) NULL,
      created_by VARCHAR(64) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY party_opening_company_party_uq (company_id,party_type,party_id),
      KEY party_opening_company_date_idx (company_id,party_type,effective_date),
      CONSTRAINT party_opening_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT party_opening_offset_fk FOREIGN KEY (offset_account_id) REFERENCES accounts(id),
      CONSTRAINT party_opening_journal_fk FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id),
      CONSTRAINT party_opening_voucher_fk FOREIGN KEY (voucher_id) REFERENCES vouchers(id) ON DELETE SET NULL,
      CONSTRAINT party_opening_user_fk FOREIGN KEY (created_by) REFERENCES users(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    db()->exec("CREATE TABLE IF NOT EXISTS data_import_previews (
      id VARCHAR(64) PRIMARY KEY,
      company_id VARCHAR(64) NOT NULL,
      user_id VARCHAR(64) NOT NULL,
      import_type ENUM('customers','vendors','products_services','customer_invoices','vendor_invoices') NOT NULL,
      filename VARCHAR(240) NOT NULL DEFAULT '',
      rows_json LONGTEXT NOT NULL,
      validation_json LONGTEXT NOT NULL,
      status ENUM('validated','committing','imported','failed','cancelled') NOT NULL DEFAULT 'validated',
      expires_at DATETIME NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY data_import_company_user_idx (company_id,user_id,status,created_at),
      KEY data_import_expiry_idx (expires_at),
      CONSTRAINT data_import_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT data_import_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    // Keep preview commits one-use even if schema 30 was partially installed before this build.
    db()->exec("ALTER TABLE data_import_previews MODIFY status ENUM('validated','committing','imported','failed','cancelled') NOT NULL DEFAULT 'validated'");
}

function ensure_v31_accounting_import_schema(?array $migrationActor = null): void
{
    if (!schema_table_exists('accounts')) return;
    schema_add_column('accounts','description','VARCHAR(500) NULL AFTER `name`');
    db()->exec("CREATE TABLE IF NOT EXISTS company_system_accounts (
      company_id VARCHAR(64) NOT NULL,
      system_key VARCHAR(80) NOT NULL,
      configured_code VARCHAR(20) NOT NULL,
      account_id VARCHAR(64) NULL,
      status ENUM('active','conflict') NOT NULL DEFAULT 'active',
      conflict_message VARCHAR(1000) NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (company_id,system_key),
      KEY company_system_account_id_idx (company_id,account_id),
      CONSTRAINT company_system_accounts_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT company_system_accounts_account_fk FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    if(schema_table_exists('data_import_previews')){
        db()->exec("ALTER TABLE data_import_previews MODIFY import_type ENUM('customers','vendors','products_services','customer_invoices','vendor_invoices','chart_of_accounts','opening_balances','coa_opening_balances') NOT NULL");
    }
    $companies=db()->query('SELECT id FROM companies')->fetchAll();
    $lookup=db()->prepare('SELECT id,name,account_type,normal_balance,is_control,active FROM accounts WHERE company_id=? AND code=\'9999\' LIMIT 1');
    $insertAccount=db()->prepare('INSERT INTO accounts (id,company_id,code,name,description,account_type,normal_balance,is_control,active) VALUES (?,?,\'9999\',\'Opening Balance Control\',\'Tegh system control account used only by authorized opening-balance services.\',\'equity\',\'credit\',1,1)');
    $map=db()->prepare("INSERT INTO company_system_accounts (company_id,system_key,configured_code,account_id,status,conflict_message) VALUES (?, 'opening_balance_control','9999',?,?,?) ON DUPLICATE KEY UPDATE configured_code=VALUES(configured_code),account_id=VALUES(account_id),status=VALUES(status),conflict_message=VALUES(conflict_message)");
    foreach($companies as $company){
        $companyId=(string)$company['id'];$lookup->execute([$companyId]);$account=$lookup->fetch();
        if(!$account){$id=new_id('account');$insertAccount->execute([$id,$companyId]);$map->execute([$companyId,$id,'active',null]);continue;}
        $compatible=(string)$account['name']==='Opening Balance Control' && (string)$account['account_type']==='equity' && (string)$account['normal_balance']==='credit' && (bool)$account['is_control'] && (bool)$account['active'];
        if($compatible){$map->execute([$companyId,(string)$account['id'],'active',null]);}
        else{$message='Account code 9999 already exists as an ordinary or incompatible account. Tegh did not overwrite it. Opening-balance commits are blocked until the 9999 conflict is resolved safely.';$map->execute([$companyId,null,'conflict',$message]);if($migrationActor){audit_event($migrationActor,$companyId,'opening_balance_control.conflict','company_system_account','opening_balance_control',['configuredCode'=>'9999','message'=>$message,'migration'=>'30_to_31']);}}
    }
}

function ensure_v32_opening_document_schema(): void
{
    if (!schema_table_exists('invoices') || !schema_table_exists('bills')) return;
    schema_add_column('invoices','is_opening_document','TINYINT(1) NOT NULL DEFAULT 0 AFTER `is_recurring`');
    schema_add_column('invoices','opening_import_id','VARCHAR(64) NULL AFTER `is_opening_document`');
    schema_add_column('invoices','original_paid_cents','BIGINT NOT NULL DEFAULT 0 AFTER `opening_import_id`');
    schema_add_column('bills','is_opening_document','TINYINT(1) NOT NULL DEFAULT 0 AFTER `is_recurring`');
    schema_add_column('bills','opening_import_id','VARCHAR(64) NULL AFTER `is_opening_document`');
    schema_add_column('bills','original_paid_cents','BIGINT NOT NULL DEFAULT 0 AFTER `opening_import_id`');
    if(!schema_index_exists('invoices','invoices_company_opening_import_idx')) db()->exec('ALTER TABLE invoices ADD KEY invoices_company_opening_import_idx (company_id,opening_import_id)');
    if(!schema_index_exists('bills','bills_company_opening_import_idx')) db()->exec('ALTER TABLE bills ADD KEY bills_company_opening_import_idx (company_id,opening_import_id)');
    db()->exec("CREATE TABLE IF NOT EXISTS opening_document_imports (
      id VARCHAR(64) PRIMARY KEY,
      company_id VARCHAR(64) NOT NULL,
      document_type ENUM('customer_invoice','vendor_bill') NOT NULL,
      cutover_date DATE NOT NULL,
      filename VARCHAR(240) NOT NULL DEFAULT '',
      source_hash CHAR(64) NOT NULL,
      document_count INT NOT NULL,
      original_total_cents BIGINT NOT NULL,
      previously_paid_cents BIGINT NOT NULL DEFAULT 0,
      outstanding_total_cents BIGINT NOT NULL,
      journal_entry_id VARCHAR(64) NOT NULL,
      created_by VARCHAR(64) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY opening_document_imports_company_hash_uq (company_id,source_hash),
      KEY opening_document_imports_company_date_idx (company_id,document_type,cutover_date),
      CONSTRAINT opening_document_imports_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT opening_document_imports_journal_fk FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id),
      CONSTRAINT opening_document_imports_user_fk FOREIGN KEY (created_by) REFERENCES users(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    if(schema_table_exists('data_import_previews')) db()->exec("ALTER TABLE data_import_previews MODIFY import_type ENUM('customers','vendors','products_services','customer_invoices','vendor_invoices','chart_of_accounts','opening_balances','coa_opening_balances','opening_customer_invoices','opening_vendor_bills') NOT NULL");
}

/**
 * Build 4140 data-only repair. Build 4130's client-side standard GIFI helper
 * could save GIFI 3700 (Dividends declared) onto the three standard equity
 * accounts. Company creation already used the correct mappings, so this repair
 * only corrects the exact legacy standard account code/name combinations and
 * never overwrites customized accounts. No schema change is required.
 */
function ensure_v4140_gifi_mapping_repair(): void
{
    if (!schema_table_exists('accounts') || !schema_table_exists('app_meta') || !schema_column_exists('accounts','gifi_code')) return;
    $check=db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key='release_4140_gifi_repair' LIMIT 1");
    $check->execute();
    if ((string)($check->fetchColumn() ?: '') === '1') return;

    $repairs=[
        ['3500','3000','Owner Capital / Share Capital'],
        ['3600','3100','Owner Draws / Shareholder Advances'],
        ['3600','3200','Retained Earnings'],
    ];
    foreach($repairs as [$gifi,$code,$name]){
        $stmt=db()->prepare("UPDATE accounts SET gifi_code=? WHERE code=? AND name=? AND gifi_code='3700'");
        $stmt->execute([$gifi,$code,$name]);
    }
    db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('release_4140_gifi_repair','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
}
