<?php
declare(strict_types=1);

// Stage B: The workspace payload (workspace_data, handle_workspace). Moved unchanged from accounting.php, which loads this file.

function workspace_data(array $user, array $company): array
{
    $companyId = (string)$company['id'];
    $today = canadian_today();
    $periodStart = fiscal_period_start($today, (string)$company['fiscal_year_end']);

    // V-89: one scan of the company's journal lines gives each account's balances and the ledger's posted debit and
    // credit totals (these were a second full scan further down). Totals add up every group, whatever its account.
    $stmt = db()->prepare("SELECT jl.account_id,
            SUM(CASE WHEN je.status = 'posted' AND je.entry_date <= ? THEN jl.debit_cents - jl.credit_cents ELSE 0 END) AS signed_balance_cents,
            SUM(CASE WHEN je.status = 'posted' AND je.entry_date BETWEEN ? AND ? THEN jl.debit_cents - jl.credit_cents ELSE 0 END) AS period_signed_balance_cents,
            SUM(CASE WHEN je.status = 'posted' AND je.entry_date <= ? THEN jl.debit_cents ELSE 0 END) AS posted_debits,
            SUM(CASE WHEN je.status = 'posted' AND je.entry_date <= ? THEN jl.credit_cents ELSE 0 END) AS posted_credits
          FROM journal_lines jl JOIN journal_entries je ON je.id = jl.journal_entry_id
          WHERE je.company_id = ? GROUP BY jl.account_id");
    $stmt->execute([$today, $periodStart, $today, $today, $today, $companyId]);
    $balanceByAccount = []; $ledgerDebits = 0; $ledgerCredits = 0;
    foreach ($stmt->fetchAll() as $b) {
        $balanceByAccount[(string)$b['account_id']] = $b;
        $ledgerDebits += (int)$b['posted_debits']; $ledgerCredits += (int)$b['posted_credits'];
    }
    $stmt = db()->prepare("SELECT a.* FROM accounts a WHERE a.company_id = ? ORDER BY a.code");
    $stmt->execute([$companyId]);
    $accountRows = $stmt->fetchAll();
    foreach ($accountRows as &$accountRow) {
        $b = $balanceByAccount[(string)$accountRow['id']] ?? null;
        $accountRow['signed_balance_cents'] = $b['signed_balance_cents'] ?? 0;
        $accountRow['period_signed_balance_cents'] = $b['period_signed_balance_cents'] ?? 0;
    }
    unset($accountRow, $balanceByAccount);
    $accounts = [];
    $accountById = [];
    $accountByCode = [];
    foreach ($accountRows as $row) {
        $signed = (int)$row['signed_balance_cents'];
        $periodSigned = (int)$row['period_signed_balance_cents'];
        $normal = (string)$row['normal_balance'];
        $mapped = [
            'id' => (string)$row['id'], 'code' => (string)$row['code'], 'name' => (string)$row['name'],
            'description'=>$row['description']!==null?(string)$row['description']:null,'systemControl'=>((string)$row['code']==='9999' && (bool)$row['is_control']),
            'type' => (string)$row['account_type'], 'normalBalance' => $normal,
            'isControl' => (bool)$row['is_control'], 'active' => (bool)$row['active'],
            'balanceCents' => $normal === 'debit' ? $signed : -$signed,
            'periodBalanceCents' => $normal === 'debit' ? $periodSigned : -$periodSigned,
            // R172: the GIFI screen fills standard codes only where none is set; it needs the current code to know.
            'gifiCode' => isset($row['gifi_code']) && $row['gifi_code'] !== null ? (string)$row['gifi_code'] : '',
        ];
        $accounts[] = $mapped;
        $accountById[$mapped['id']] = $mapped;
        $accountByCode[$mapped['code']] = $mapped;
    }

    $invoiceTemplates = invoice_templates_for_company($company);
    $templateById = [];
    foreach ($invoiceTemplates as $template) $templateById[(string)$template['id']] = $template;
    $defaultTemplate = $invoiceTemplates[0] ?? null;

    $stmt = db()->prepare('SELECT c.id,c.name,c.contact_name,c.email,c.phone,c.billing_address,c.address_line1,c.address_line2,c.city,c.province,c.postal_code,c.country,c.default_terms_days,c.notes,c.status,c.hold_remarks,c.hold_at,c.release_remarks,c.released_at,c.active,
        pob.amount_cents AS opening_balance_cents,pob.effective_date AS opening_balance_date,vx.voucher_number AS opening_voucher_number,
        EXISTS(SELECT 1 FROM invoices i WHERE i.company_id=c.company_id AND i.customer_id=c.id) AS locked
        FROM customers c
        LEFT JOIN party_opening_balances pob ON pob.company_id=c.company_id AND pob.party_type=\'customer\' AND pob.party_id=c.id
        LEFT JOIN vouchers vx ON vx.id=pob.voucher_id
        WHERE c.company_id = ? ORDER BY CASE c.status WHEN \'active\' THEN 0 WHEN \'on_hold\' THEN 1 ELSE 2 END,c.name');
    $stmt->execute([$companyId]);
    $customers = array_map(static fn(array $row): array => [
        'id'=>(string)$row['id'],'name'=>(string)$row['name'],'contactName'=>$row['contact_name']!==null?(string)$row['contact_name']:null,
        'email'=>$row['email']!==null?(string)$row['email']:null,'phone'=>$row['phone']!==null?(string)$row['phone']:null,
        'billingAddress'=>$row['billing_address']!==null?(string)$row['billing_address']:null,'addressLine1'=>$row['address_line1']!==null?(string)$row['address_line1']:null,
        'addressLine2'=>$row['address_line2']!==null?(string)$row['address_line2']:null,'city'=>$row['city']!==null?(string)$row['city']:null,
        'province'=>$row['province']!==null?(string)$row['province']:null,'postalCode'=>$row['postal_code']!==null?(string)$row['postal_code']:null,
        'country'=>(string)($row['country']??'Canada'),'defaultTermsDays'=>(int)($row['default_terms_days']??30),'paymentTerms'=>tegh_terms_label((int)($row['default_terms_days']??30)),
        'notes'=>$row['notes']!==null?(string)$row['notes']:null,'status'=>(string)($row['status']??((bool)$row['active']?'active':'inactive')),
        'holdRemarks'=>$row['hold_remarks']!==null?(string)$row['hold_remarks']:null,'holdAt'=>$row['hold_at']!==null?(string)$row['hold_at']:null,
        'releaseRemarks'=>$row['release_remarks']!==null?(string)$row['release_remarks']:null,'releasedAt'=>$row['released_at']!==null?(string)$row['released_at']:null,
        'active'=>(bool)$row['active'],'openingBalanceCents'=>(int)($row['opening_balance_cents']??0),'openingBalanceDate'=>$row['opening_balance_date']!==null?(string)$row['opening_balance_date']:null,
        'openingVoucherNumber'=>$row['opening_voucher_number']!==null?(string)$row['opening_voucher_number']:null,'locked'=>(bool)$row['locked'],
    ], $stmt->fetchAll());

    // Native invoice editors consume the product/service catalogue directly.
    // Keeping this in the workspace payload avoids timing-dependent DOM overlays
    // and lets invoice lines persist an actual product/service link.
    $stmt = db()->prepare("SELECT ps.id,ps.kind,ps.code,ps.name,ps.description,ps.unit_price_cents,ps.taxable,ps.income_account_id,ps.active,
        a.code AS account_code,a.name AS account_name
        FROM products_services ps
        LEFT JOIN accounts a ON a.id=ps.income_account_id
        WHERE ps.company_id=? AND ps.active=1
        ORDER BY ps.kind,ps.name");
    $stmt->execute([$companyId]);
    $productsServices = array_map(static fn(array $row): array => [
        'id'=>(string)$row['id'], 'kind'=>(string)$row['kind'],
        'code'=>$row['code'] !== null ? (string)$row['code'] : null,
        'name'=>(string)$row['name'],
        'description'=>$row['description'] !== null ? (string)$row['description'] : null,
        'unitPriceCents'=>(int)$row['unit_price_cents'], 'taxable'=>(bool)$row['taxable'],
        'incomeAccountId'=>$row['income_account_id'] !== null ? (string)$row['income_account_id'] : null,
        'incomeAccount'=>$row['account_code'] !== null ? ((string)$row['account_code'].' · '.(string)$row['account_name']) : null,
        'active'=>(bool)$row['active'],
    ], $stmt->fetchAll());

    // V-89 (Stage B): invoice lines are not part of the workspace. A company with about 43,000 invoices (228,000 lines) ran
    // this request out of memory. Screens that need an invoice's lines load them with GET invoices/lines (invoice_lines_by_invoice).

    // V-89: STRAIGHT_JOIN reads the company's invoices first. Left to itself the optimizer started from customers and sorted a
    // temporary table (2.2 s for 42,900 invoices; 0.6 s this way). A small company still reads invoices by its company index.
    $stmt = db()->prepare("SELECT STRAIGHT_JOIN i.*, c.name AS customer_name, c.email AS customer_email,
        c.phone AS customer_phone, c.billing_address AS customer_address, c.province AS customer_province, COALESCE(vx.voucher_number,ovx.voucher_number) AS voucher_number, odi.journal_entry_id AS opening_journal_entry_id
        FROM invoices i JOIN customers c ON c.id = i.customer_id
        LEFT JOIN vouchers vx ON vx.company_id=i.company_id AND vx.source_type='invoice' AND vx.source_id=i.id
        LEFT JOIN opening_document_imports odi ON odi.id=i.opening_import_id AND odi.company_id=i.company_id
        LEFT JOIN vouchers ovx ON ovx.company_id=i.company_id AND ovx.source_type='opening_customer_invoices' AND ovx.source_id=i.opening_import_id
        WHERE i.company_id = ? ORDER BY i.issue_date DESC, i.number DESC");
    $stmt->execute([$companyId]);
    // V-89: invoices share a few template snapshots and one customer snapshot per customer. Decode each distinct snapshot
    // (and each template's fallback) once; PHP then shares the same array across the invoices instead of copying it.
    $snapshotCache = []; $fallbackCache = [];
    $snapshot = static function (mixed $json, array $fallback) use (&$snapshotCache): array {
        if (!is_string($json) || $json === '') return $fallback;
        if (!array_key_exists($json, $snapshotCache)) { $bad = ['__teghUndecodable' => true]; $decoded = decode_invoice_snapshot($json, $bad); $snapshotCache[$json] = $decoded === $bad ? null : $decoded; }
        return $snapshotCache[$json] ?? $fallback;
    };
    $mapInvoice = static function (array $row) use ($today, $templateById, $defaultTemplate, $company, $snapshot, &$fallbackCache): array {
        $status = (string)$row['status'];
        $display = $status === 'sent' && (string)$row['due_date'] < $today && (int)$row['balance_cents'] > 0
            ? 'Overdue' : ($status === 'draft' ? 'Draft' : ($status === 'sent' ? 'Sent' : ($status === 'paid' ? 'Paid' : 'Void')));
        $currentTemplate = $templateById[(string)($row['template_id'] ?? '')] ?? $defaultTemplate;
        $templateFallback = $fallbackCache[(string)($currentTemplate['id'] ?? '')] ??= ($currentTemplate !== null
            ? invoice_template_snapshot_from_mapped($currentTemplate, $company)
            : ['documentTitle' => 'INVOICE', 'accentColor' => '#C94F2D', 'businessName' => (string)$company['name']]);
        $customerFallback = [
            'name' => (string)$row['customer_name'],
            'email' => $row['customer_email'] !== null ? (string)$row['customer_email'] : null,
            'phone' => $row['customer_phone'] !== null ? (string)$row['customer_phone'] : null,
            'billingAddress' => $row['customer_address'] !== null ? (string)$row['customer_address'] : null,
            'province' => $row['customer_province'] !== null ? (string)$row['customer_province'] : null,
        ];
        return [
            'id' => (string)$row['id'], 'number' => (string)$row['number'], 'customerId' => (string)$row['customer_id'],
            'customerName' => (string)$row['customer_name'], 'issueDate' => (string)$row['issue_date'], 'dueDate' => (string)$row['due_date'],
            'status' => $status, 'displayStatus' => $display, 'subtotalCents' => (int)$row['subtotal_cents'],
            'taxCents' => (int)$row['tax_cents'], 'totalCents' => (int)$row['total_cents'],
            'balanceCents' => (int)$row['balance_cents'], 'message' => (string)$row['message'],
            'currency' => (string)$row['currency'], 'exchangeRateMicros' => (int)$row['exchange_rate_micros'],
            'foreignSubtotalCents' => (int)$row['foreign_subtotal_cents'], 'foreignTaxCents' => (int)$row['foreign_tax_cents'],
            'foreignTotalCents' => (int)$row['foreign_total_cents'], 'foreignBalanceCents' => (int)$row['foreign_balance_cents'],
            'purchaseOrder' => $row['purchase_order'] !== null ? (string)$row['purchase_order'] : null,
            'templateId' => $row['template_id'] !== null ? (string)$row['template_id'] : null,
            'templateSnapshot' => $snapshot($row['template_snapshot_json'], $templateFallback),
            'customerSnapshot' => $snapshot($row['customer_snapshot_json'], $customerFallback),
            'journalEntryId' => $row['issued_journal_entry_id'] !== null ? (string)$row['issued_journal_entry_id'] : ($row['opening_journal_entry_id']!==null?(string)$row['opening_journal_entry_id']:null),
            'isOpeningDocument'=>(bool)($row['is_opening_document']??false),'openingImportId'=>$row['opening_import_id']!==null?(string)$row['opening_import_id']:null,'originalPaidCents'=>(int)($row['original_paid_cents']??0),
            'isRecurring' => (bool)($row['is_recurring'] ?? false),
            'transactionNumber'=>$row['voucher_number']!==null?(string)$row['voucher_number']:null,
        ];
    };
    $invoices = [];
    while (($row = $stmt->fetch()) !== false) $invoices[] = $mapInvoice($row);
    $stmt->closeCursor(); unset($snapshotCache, $fallbackCache);

    $stmt = db()->prepare("SELECT e.*, category.name AS category_name, paid.name AS paid_from_name, vx.voucher_number
        FROM expenses e JOIN accounts category ON category.id = e.category_account_id JOIN accounts paid ON paid.id = e.paid_from_account_id
        LEFT JOIN vouchers vx ON vx.company_id=e.company_id AND vx.source_type='expense' AND vx.source_id=e.id
        WHERE e.company_id = ? AND e.status IN ('posted','void') ORDER BY e.expense_date DESC, e.created_at DESC");
    $stmt->execute([$companyId]);
    $expenses = array_map(static fn(array $row): array => [
        'id' => (string)$row['id'], 'vendor' => (string)$row['vendor'], 'expenseDate' => (string)$row['expense_date'],
        'categoryAccountId' => (string)$row['category_account_id'], 'categoryName' => (string)$row['category_name'],
        'paidFromAccountId' => (string)$row['paid_from_account_id'], 'paidFromName' => (string)$row['paid_from_name'],
        'currency'=>(string)($row['currency']??'CAD'),'exchangeRateMicros'=>(int)($row['exchange_rate_micros']??1000000),
        'foreignSubtotalCents'=>(int)($row['foreign_subtotal_cents']??$row['subtotal_cents']),'foreignGstHstCents'=>(int)($row['foreign_gst_hst_cents']??$row['gst_hst_cents']??0),'foreignPstCents'=>(int)($row['foreign_pst_cents']??$row['pst_cents']??0),'foreignTaxCents'=>(int)($row['foreign_tax_cents']??$row['tax_cents']),'foreignTotalCents'=>(int)($row['foreign_total_cents']??$row['total_cents']),
        'subtotalCents' => (int)$row['subtotal_cents'], 'gstHstCents' => (int)($row['gst_hst_cents'] ?? $row['tax_cents']),
        'pstCents' => (int)($row['pst_cents'] ?? 0), 'taxCents' => (int)$row['tax_cents'],
        'taxEntryMode' => (string)($row['tax_entry_mode'] ?? ((int)$row['tax_cents'] > 0 ? 'exclusive' : 'none')),
        'totalCents' => (int)$row['total_cents'], 'taxCode' => (string)$row['tax_code'],
        'hasReceipt' => $row['receipt_path'] !== null, 'status' => (string)$row['status'],
        'journalEntryId' => $row['journal_entry_id'] !== null ? (string)$row['journal_entry_id'] : null,
        'sourceType' => 'expense', 'sourceId' => (string)$row['id'], 'transactionNumber'=>$row['voucher_number']!==null?(string)$row['voucher_number']:null,
    ], $stmt->fetchAll());
    $expenseEntries = [];
    $expenseEntryStmt = db()->prepare("SELECT journal_entry_id FROM expenses WHERE company_id = ? AND status = 'posted'");
    $expenseEntryStmt->execute([$companyId]);
    foreach ($expenseEntryStmt->fetchAll() as $row) {
        $expenseEntries[(string)$row['journal_entry_id']] = true;
    }

    $stmt = db()->prepare('SELECT * FROM bank_accounts WHERE company_id = ? AND active = 1 ORDER BY account_type, name');
    $stmt->execute([$companyId]);
    $bankAccountRows = $stmt->fetchAll();
    $bankAccounts = [];
    foreach ($bankAccountRows as $row) {
        $ledger = $accountById[(string)$row['ledger_account_id']] ?? null;
        $normalBalance = (int)($ledger['balanceCents'] ?? 0);
        $bankAccounts[] = [
            'id' => (string)$row['id'], 'ledgerAccountId' => (string)$row['ledger_account_id'], 'name' => (string)$row['name'],
            'accountType' => (string)$row['account_type'], 'maskedNumber' => $row['masked_number'] !== null ? (string)$row['masked_number'] : null,
            'currency' => (string)$row['currency'],
            'statementBalanceCents' => (int)$row['statement_balance_cents'],
            'bookBalanceCents' => $row['account_type'] === 'credit_card' ? -$normalBalance : $normalBalance,
            'lastReconciledDate' => $row['last_reconciled_date'] !== null ? (string)$row['last_reconciled_date'] : null,
        ];
    }

    $stmt = db()->prepare("SELECT bt.*, suggested.name AS suggested_account_name, decided.name AS decided_account_name,
        decided.account_type AS decided_account_type, decided.is_control AS decided_account_is_control,
        ba.name AS bank_account_name, ba.ledger_account_id, v.voucher_number AS transaction_number,
        (SELECT pp.id FROM party_payments pp WHERE pp.company_id=bt.company_id AND pp.bank_transaction_id=bt.id AND pp.status='posted' LIMIT 1) AS party_payment_id,
        COALESCE((SELECT SUM(tl.debit_cents - tl.credit_cents) FROM journal_lines tl JOIN accounts ta ON ta.id = tl.account_id WHERE tl.journal_entry_id = bt.journal_entry_id AND ta.code = '1100'), 0) AS posted_tax_cents,
        COALESCE((SELECT SUM(cl.debit_cents - cl.credit_cents) FROM journal_lines cl WHERE cl.journal_entry_id = bt.journal_entry_id AND cl.account_id = bt.decided_account_id), 0) AS posted_category_cents
        FROM bank_transactions bt JOIN bank_accounts ba ON ba.id = bt.bank_account_id
        LEFT JOIN vouchers v ON v.company_id=bt.company_id AND v.source_type='bank_transaction' AND v.source_id=bt.id
        LEFT JOIN accounts suggested ON suggested.id = bt.suggested_account_id
        LEFT JOIN accounts decided ON decided.id = bt.decided_account_id
        WHERE bt.company_id = ? ORDER BY bt.transaction_date DESC, bt.created_at DESC, bt.id DESC LIMIT 5000");
    $stmt->execute([$companyId]);
    $transactionRows = $stmt->fetchAll();
    $bankTransactions = [];
    foreach ($transactionRows as $row) {
        $bankTransactions[] = [
            'id' => (string)$row['id'], 'bankAccountId' => (string)$row['bank_account_id'],
            'transactionDate' => (string)$row['transaction_date'], 'description' => (string)$row['description'], 'reference' => $row['reference'] !== null ? (string)$row['reference'] : null,
            'transactionNumber' => $row['transaction_number'] !== null ? (string)$row['transaction_number'] : null,
            'normalizedMerchant' => $row['normalized_merchant'] !== null ? (string)$row['normalized_merchant'] : null,
            'amountCents' => (int)$row['amount_cents'],
            'currency' => (string)$row['currency'], 'foreignAmountCents' => (int)$row['foreign_amount_cents'],
            'exchangeRateMicros' => (int)$row['exchange_rate_micros'],
            'suggestedAccountId' => $row['suggested_account_id'] !== null ? (string)$row['suggested_account_id'] : null,
            'suggestedAccountName' => $row['suggested_account_name'] !== null ? (string)$row['suggested_account_name'] : null,
            'decidedAccountId' => $row['decided_account_id'] !== null ? (string)$row['decided_account_id'] : null,
            'decidedAccountName' => $row['decided_account_name'] !== null ? (string)$row['decided_account_name'] : null,
            'taxCode' => (string)$row['tax_code'], 'confidence' => (int)$row['confidence'],
            'suggestionSource' => (string)$row['suggestion_source'],
            'aiExplanation' => $row['ai_explanation'] !== null ? (string)$row['ai_explanation'] : null,
            'status' => (string)$row['status'],
            'journalEntryId' => $row['journal_entry_id'] !== null ? (string)$row['journal_entry_id'] : null,
            'matchedPaymentId' => $row['party_payment_id'] !== null ? (string)$row['party_payment_id'] : null,
            'canReassignToDocument' => (string)$row['status'] === 'posted' && $row['journal_entry_id'] !== null
                && $row['party_payment_id'] === null && !(bool)($row['decided_account_is_control'] ?? false),
        ];
        if ($row['status'] === 'posted' && (int)$row['amount_cents'] < 0 && $row['decided_account_type'] === 'expense' && $row['journal_entry_id'] !== null && !isset($expenseEntries[(string)$row['journal_entry_id']])) {
            $total = abs((int)$row['amount_cents']);
            $taxCode = (string)$row['tax_code'];
            $gstRequested = str_contains($taxCode, 'GST_HST') || $taxCode === 'HST13';
            $pstRequested = str_contains($taxCode, 'PST');
            $parts = calculate_tax_components(
                $total,
                ($gstRequested || $pstRequested) ? 'inclusive' : 'none',
                $gstRequested ? (int)$company['tax_rate_bps'] : 0,
                $pstRequested ? company_pst_rate_mpct($company) : 0
            );
            $expenses[] = [
                'id' => 'bank:' . $row['id'], 'vendor' => (string)$row['description'], 'expenseDate' => (string)$row['transaction_date'],
                'categoryAccountId' => (string)$row['decided_account_id'], 'categoryName' => (string)$row['decided_account_name'],
                'paidFromAccountId' => (string)$row['ledger_account_id'], 'paidFromName' => (string)$row['bank_account_name'],
                'subtotalCents' => (int)$parts['netCents'], 'gstHstCents' => (int)$parts['gstHstCents'],
                'pstCents' => (int)$parts['pstCents'], 'taxCents' => (int)$parts['taxCents'], 'taxEntryMode' => (string)$parts['mode'],
                'totalCents' => $total, 'taxCode' => $taxCode, 'hasReceipt' => false, 'status' => 'posted',
                'journalEntryId' => (string)$row['journal_entry_id'],
                'sourceType' => 'bank_transaction', 'sourceId' => (string)$row['id'],
            ];
        }
    }
    usort($expenses, static fn(array $a, array $b): int => strcmp($b['expenseDate'], $a['expenseDate']));

    // Legacy workspace consumers receive a bounded preview, never an implied
    // complete register. Counts are independent of that preview's 5,000 rows.
    $bankCountStmt=db()->prepare("SELECT COUNT(*) total_count,COALESCE(SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END),0) pending_count FROM bank_transactions WHERE company_id=?");
    $bankCountStmt->execute([$companyId]);$bankCounts=$bankCountStmt->fetch();
    $bankTransactionsMeta=['scope'=>'Newest company bank transactions','returned'=>count($bankTransactions),'total'=>(int)$bankCounts['total_count'],'pendingTotal'=>(int)$bankCounts['pending_count'],'limit'=>5000,'complete'=>(int)$bankCounts['total_count']<=count($bankTransactions),'completeRegisterRoute'=>'bank-transactions','completeRegisterEndpoint'=>'bank-transactions/list'];

    $stmt = db()->prepare("SELECT ib.*,
        COALESCE(stats.transaction_count, 0) AS transaction_count,
        COALESCE(stats.pending_count, 0) AS pending_count,
        COALESCE(stats.excluded_count, 0) AS excluded_count,
        COALESCE(stats.posted_count, 0) AS posted_count
        FROM import_batches ib
        LEFT JOIN (
            SELECT import_batch_id, COUNT(*) AS transaction_count,
                SUM(status = 'pending') AS pending_count,
                SUM(status = 'excluded') AS excluded_count,
                SUM(status = 'posted') AS posted_count
            FROM bank_transactions WHERE company_id = ? AND import_batch_id IS NOT NULL
            GROUP BY import_batch_id
        ) stats ON stats.import_batch_id = ib.id
        WHERE ib.company_id = ? ORDER BY ib.created_at DESC LIMIT 30");
    $stmt->execute([$companyId, $companyId]);
    $importBatches = array_map(static fn(array $row): array => [
        'id' => (string)$row['id'], 'filename' => (string)$row['filename'], 'fileType' => (string)$row['file_type'],
        'status' => (string)$row['status'], 'rowCount' => (int)$row['row_count'],
        'duplicateCount' => (int)$row['duplicate_count'], 'createdAt' => (string)$row['created_at'],
        'currency' => (string)$row['currency'], 'exchangeRateMicros' => (int)$row['exchange_rate_micros'],
        'transactionCount' => (int)$row['transaction_count'], 'pendingCount' => (int)$row['pending_count'],
        'excludedCount' => (int)$row['excluded_count'], 'postedCount' => (int)$row['posted_count'],
        'deletable' => (int)$row['posted_count'] === 0,
    ], $stmt->fetchAll());

    $stmt = db()->prepare('SELECT * FROM reconciliations WHERE company_id = ? ORDER BY period_end DESC LIMIT 24');
    $stmt->execute([$companyId]);
    $reconciliations = array_map(static fn(array $row): array => [
        'id' => (string)$row['id'], 'bankAccountId' => (string)$row['bank_account_id'], 'periodEnd' => (string)$row['period_end'],
        'statementBalanceCents' => (int)$row['statement_balance_cents'], 'bookBalanceCents' => (int)$row['book_balance_cents'],
        'differenceCents' => (int)$row['difference_cents'], 'status' => (string)$row['status'],
        'completedAt' => $row['completed_at'] !== null ? (string)$row['completed_at'] : null,
    ], $stmt->fetchAll());

    $stmt = db()->prepare('SELECT id, actor_email AS actor, action, entity_type, entity_id, created_at FROM audit_log WHERE company_id = ? ORDER BY created_at DESC LIMIT 50');
    $stmt->execute([$companyId]);
    $auditEvents = array_map(static fn(array $row): array => [
        'id' => (string)$row['id'], 'actor' => (string)$row['actor'], 'action' => (string)$row['action'],
        'entityType' => (string)$row['entity_type'], 'entityId' => (string)$row['entity_id'], 'createdAt' => (string)$row['created_at'],
    ], $stmt->fetchAll());

    $stmt = db()->prepare("SELECT jl.id, je.id AS entry_id, je.entry_date, je.memo, je.source_type, je.source_id,
        a.id AS account_id, a.code AS account_code, a.name AS account_name, jl.debit_cents, jl.credit_cents,
        v.voucher_number AS transaction_number
        FROM (SELECT id, company_id, entry_date, created_at, memo, source_type, source_id FROM journal_entries
              WHERE company_id = ? AND status = 'posted' ORDER BY entry_date DESC, created_at DESC, id LIMIT 250) je
        JOIN journal_lines jl ON jl.journal_entry_id = je.id JOIN accounts a ON a.id = jl.account_id
        LEFT JOIN vouchers v ON v.company_id = je.company_id AND v.source_type = je.source_type AND v.source_id = je.source_id
        ORDER BY je.entry_date DESC, je.created_at DESC, jl.id LIMIT 250"); // R215: pick the 250 newest entries first, then their lines (was a sort of every line)
    $stmt->execute([$companyId]);
    $ledgerLines = array_map(static fn(array $row): array => [
        'id' => (string)$row['id'], 'entryId' => (string)$row['entry_id'], 'date' => (string)$row['entry_date'],
        'memo' => (string)$row['memo'], 'sourceType' => (string)$row['source_type'], 'sourceId' => (string)$row['source_id'],
        'transactionNumber' => $row['transaction_number'] !== null ? (string)$row['transaction_number'] : null, 'accountId' => (string)$row['account_id'],
        'accountCode' => (string)$row['account_code'], 'accountName' => (string)$row['account_name'],
        'debitCents' => (int)$row['debit_cents'], 'creditCents' => (int)$row['credit_cents'],
    ], $stmt->fetchAll());

    $stmt = db()->prepare("SELECT je.id, je.source_id, je.entry_date, je.memo, je.status, je.created_at,
        v.voucher_number AS transaction_number, COALESCE(SUM(jl.debit_cents), 0) AS total_debits
        FROM journal_entries je
        LEFT JOIN journal_lines jl ON jl.journal_entry_id = je.id
        LEFT JOIN vouchers v ON v.company_id = je.company_id AND v.source_type = je.source_type AND v.source_id = je.source_id
        WHERE je.company_id = ? AND je.source_type = 'manual_journal'
        GROUP BY je.id, je.source_id, je.entry_date, je.memo, je.status, je.created_at, v.voucher_number
        ORDER BY je.entry_date DESC, je.created_at DESC LIMIT 500");
    $stmt->execute([$companyId]);
    $manualJournals = array_map(static fn(array $row): array => [
        'id' => (string)$row['id'], 'sourceId' => (string)$row['source_id'],
        'entryDate' => (string)$row['entry_date'], 'memo' => (string)$row['memo'],
        'status' => (string)$row['status'], 'transactionNumber' => $row['transaction_number'] !== null ? (string)$row['transaction_number'] : null, 'totalDebitsCents' => (int)$row['total_debits'],
        'sourceType' => 'manual_journal',
    ], $stmt->fetchAll());

    $ledgerTotals = ['debits' => $ledgerDebits, 'credits' => $ledgerCredits]; // V-89: from the balance scan above

    $bankBalance = array_reduce(array_filter($bankAccounts, static fn(array $a): bool => $a['accountType'] === 'bank'), static fn(int $sum, array $a): int => $sum + $a['bookBalanceCents'], 0);
    $statementBalance = array_reduce(array_filter($bankAccounts, static fn(array $a): bool => $a['accountType'] === 'bank'), static fn(int $sum, array $a): int => $sum + $a['statementBalanceCents'], 0);
    $unpaid = array_reduce(array_filter($invoices, static fn(array $i): bool => $i['status'] === 'sent'), static fn(int $sum, array $i): int => $sum + $i['balanceCents'], 0);
    $overdue = array_reduce(array_filter($invoices, static fn(array $i): bool => $i['displayStatus'] === 'Overdue'), static fn(int $sum, array $i): int => $sum + $i['balanceCents'], 0);
    $customerOpeningTotal=0;$customerOpeningRows=[];
    if(schema_table_exists('party_opening_balances')){
        $pob=db()->prepare("SELECT party_id,effective_date,amount_cents FROM party_opening_balances WHERE company_id=? AND party_type='customer'");$pob->execute([$companyId]);$customerOpeningRows=$pob->fetchAll();
        foreach($customerOpeningRows as $row)$customerOpeningTotal+=(int)$row['amount_cents'];
    }
    $unpaid += $customerOpeningTotal;
    $income = array_reduce(array_filter($accounts, static fn(array $a): bool => $a['type'] === 'income'), static fn(int $sum, array $a): int => $sum + $a['periodBalanceCents'], 0);
    $expenseTotal = array_reduce(array_filter($accounts, static fn(array $a): bool => $a['type'] === 'expense'), static fn(int $sum, array $a): int => $sum + $a['periodBalanceCents'], 0);
    $openingStatusStmt = db()->prepare("SELECT COUNT(*) AS import_count, MAX(created_at) AS last_posted_at FROM opening_balance_imports WHERE company_id = ?");
    $openingStatusStmt->execute([$companyId]);
    $openingStatusRow = $openingStatusStmt->fetch() ?: ['import_count'=>0,'last_posted_at'=>null];
    $openingDraftStmt = db()->prepare("SELECT COUNT(*) FROM opening_balance_drafts WHERE company_id = ? AND amount_cents <> 0");
    $openingDraftStmt->execute([$companyId]);
    $openingBalanceStatus = ['posted'=>(int)$openingStatusRow['import_count'] > 0,'importCount'=>(int)$openingStatusRow['import_count'],'draftCount'=>(int)$openingDraftStmt->fetchColumn(),'lastPostedAt'=>$openingStatusRow['last_posted_at']];

    $receivable = (int)($accountByCode['1200']['balanceCents'] ?? 0);
    $debits = (int)$ledgerTotals['debits'];
    $credits = (int)$ledgerTotals['credits'];
    $books = books_workspace_data($company);
    $payableSubledger = array_reduce(array_filter($books['bills'], static fn(array $bill): bool => $bill['status'] === 'open'),
        static fn(int $sum, array $bill): int => $sum + $bill['balanceCents'], 0) + (int)($books['vendorOpeningTotalCents'] ?? 0);
    $payableControl = (int)($accountByCode['2050']['balanceCents'] ?? 0);
    $accrualBasis = (string)$company['accounting_basis'] === 'accrual';
    $receivableAging = ['current' => 0, 'days1To30' => 0, 'days31To60' => 0, 'days61To90' => 0, 'daysOver90' => 0];
    foreach ($invoices as $invoice) {
        if ($invoice['status'] === 'sent' && $invoice['balanceCents'] > 0) {
            $receivableAging[aging_bucket($invoice['dueDate'], $today)] += $invoice['balanceCents'];
        }
    }
    foreach($customerOpeningRows as $opening){
        $amount=(int)$opening['amount_cents'];
        if($amount>0)$receivableAging[aging_bucket((string)$opening['effective_date'],$today)]+=$amount;
        elseif($amount<0)$receivableAging['current']+=$amount;
    }

    $systemAccounts = [];
    try {
        $systemStmt = db()->prepare('SELECT system_key,configured_code,account_id,status,conflict_message FROM company_system_accounts WHERE company_id=?');
        $systemStmt->execute([$companyId]);
        foreach ($systemStmt->fetchAll() as $systemRow) {
            $systemAccounts[(string)$systemRow['system_key']] = [
                'code'=>(string)$systemRow['configured_code'],
                'accountId'=>$systemRow['account_id']!==null?(string)$systemRow['account_id']:null,
                'status'=>(string)$systemRow['status'],
                'message'=>$systemRow['conflict_message']!==null?(string)$systemRow['conflict_message']:null,
            ];
        }
    } catch (Throwable $ignored) {}

    // R193: each invoice keeps the template snapshot it was issued with. Sending a full copy with every invoice made the
    // workspace grow with the invoice count (6,000 invoices: 3.4 MB of identical copies, and a template logo would be
    // copied into every one), so a large company's workspace could exhaust the PHP memory limit. Each distinct snapshot
    // is now sent once in invoiceTemplateSnapshots and the invoice names it in templateSnapshotRef; the browser puts the
    // snapshot back on each invoice as soon as the response is read, so screens see the same data as before.
    $invoiceTemplateSnapshots = [];
    foreach ($invoices as &$workspaceInvoice) {
        if (!isset($workspaceInvoice['templateSnapshot']) || !is_array($workspaceInvoice['templateSnapshot'])) continue;
        $snapshotRef = substr(hash('sha256', json_encode($workspaceInvoice['templateSnapshot'], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)), 0, 24);
        $invoiceTemplateSnapshots[$snapshotRef] ??= $workspaceInvoice['templateSnapshot'];
        $workspaceInvoice['templateSnapshotRef'] = $snapshotRef;
        unset($workspaceInvoice['templateSnapshot']);
    }
    unset($workspaceInvoice);

    return [
        'invoiceTemplateSnapshots' => (object)$invoiceTemplateSnapshots,
        'mode' => 'persistent',
        'organization' => [
            'id' => $companyId, 'name' => (string)$company['name'], 'legalName' => (string)$company['legal_name'],
            ...(function_exists('r153_profile_public') ? r153_profile_public($company) : []),
            'businessType' => (string)$company['business_type'], 'province' => (string)$company['province'], 'country' => (string)($company['country'] ?? 'Canada'), 'currency' => (string)$company['currency'],
            'accountingBasis' => (string)$company['accounting_basis'],
            'payrollPostingMode' => (string)$company['payroll_posting_mode'],
            'reportingFramework' => (string)($company['reporting_framework'] ?? 'not_set'),
            'fiscalYearEnd' => (string)$company['fiscal_year_end'],
            'fiscalYearEndDate' => $company['fiscal_year_end_date'] !== null ? (string)$company['fiscal_year_end_date'] : null,
            'booksStartDate' => $company['books_start_date'] !== null ? (string)$company['books_start_date'] : null,
            'taxRegistered' => (bool)$company['tax_registered'],
            'taxNumber' => $company['tax_number'] !== null ? (string)$company['tax_number'] : null,
            'taxRateBps' => (int)$company['tax_rate_bps'], 'pstRegistered'=>(bool)($company['pst_registered']??false), 'pstRateBps'=>(int)round(company_pst_rate_mpct($company)/10), 'pstRateMpct'=>company_pst_rate_mpct($company), 'pstRecoverable'=>(bool)($company['pst_recoverable']??false), 'taxSetupMode'=>function_exists('tax_setup_mode')?tax_setup_mode($company):'legacy', 'onboardingComplete' => true,
            'isTestMode' => (bool)($company['test_mode'] ?? false),
            'testExpiresAt' => $company['test_expires_at'] !== null ? (string)$company['test_expires_at'] . 'Z' : null,
            ...(function_exists('tegh_r181_workspace_fields') ? tegh_r181_workspace_fields($company) : []),
        ],
        'taxCodes' => function_exists('tax_codes_list') ? tax_codes_list((string)$company['id']) : [],
        'accounts' => $accounts, 'systemAccounts'=>$systemAccounts, 'customers' => $customers, 'productsServices' => $productsServices, 'invoices' => $invoices, 'invoiceTemplates' => $invoiceTemplates, 'expenses' => $expenses,
        'vendors' => $books['vendors'], 'bills' => $books['bills'], 'companyCurrencies' => $books['companyCurrencies'],
        'accountingControls' => $books['accountingControls'], 'receivableAging' => $receivableAging, 'payableAging' => $books['payableAging'],
        'bankAccounts' => $bankAccounts, 'bankTransactions' => $bankTransactions, 'bankTransactionsMeta'=>$bankTransactionsMeta, 'importBatches' => $importBatches,
        'reconciliations' => $reconciliations, 'auditEvents' => $auditEvents, 'ledgerLines' => $ledgerLines,
        'manualJournals' => $manualJournals, 'openingBalanceStatus' => $openingBalanceStatus,
        'summary' => [
            'periodStart' => $periodStart, 'periodEnd' => $today, 'bankBalanceCents' => $bankBalance,
            'statementBalanceCents' => $statementBalance, 'unpaidInvoicesCents' => $unpaid, 'overdueInvoicesCents' => $overdue,
            'receivableControlCents' => $receivable, 'receivableSubledgerCents' => $unpaid,
            'receivableDifferenceCents' => $accrualBasis ? $receivable - $unpaid : 0,
            'receivableControlApplicable' => $accrualBasis,
            'payableControlCents' => $payableControl, 'payableSubledgerCents' => $payableSubledger,
            'payableDifferenceCents' => $accrualBasis ? $payableControl - $payableSubledger : 0,
            'payableControlApplicable' => $accrualBasis,
            'taxPayableCents' => max(0, (int)($accountByCode['2100']['balanceCents'] ?? 0) - (int)($accountByCode['1100']['balanceCents'] ?? 0)),
            'transactionsToReview' => (int)$bankCounts['pending_count'],
            'incomeYtdCents' => $income, 'expensesYtdCents' => $expenseTotal, 'netIncomeYtdCents' => $income - $expenseTotal,
            'ledgerDebitsCents' => $debits, 'ledgerCreditsCents' => $credits, 'ledgerDifferenceCents' => $debits - $credits,
        ],
    ];
}

function handle_workspace(): never
{
    require_method('GET');
    // A slow reporting query must return control to the startup gate instead
    // of leaving the browser behind a permanent full-screen loader.
    @set_time_limit(45);
    // R193: the workspace of a large company (thousands of invoices) is built and encoded in one response; on the 128 MB
    // default it could run out of memory. Raise the limit for this request only, where the host allows it, and never lower it.
    $memoryLimit = (string)ini_get('memory_limit');
    $memoryBytes = (static function (string $v): int { $v = trim($v); if ($v === '-1') return -1; $n = (int)$v; return match (strtolower(substr($v, -1))) { 'g' => $n * 1073741824, 'm' => $n * 1048576, 'k' => $n * 1024, default => $n }; })($memoryLimit);
    if ($memoryBytes !== -1 && $memoryBytes < 268435456) @ini_set('memory_limit', '256M');
    try { db()->exec('SET SESSION MAX_EXECUTION_TIME = 30000'); } catch (Throwable $ignored) {}
    try { db()->exec('SET SESSION max_statement_time = 30'); } catch (Throwable $ignored) {}
    $user = require_user();
    $company = require_company($user);
    json_response(tegh_r221_scope_workspace(workspace_data($user, $company), $company)); // R221 F-05
}
