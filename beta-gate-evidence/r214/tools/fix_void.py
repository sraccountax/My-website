import sys
d = sys.argv[1]

def sub(f, a, b, n=1):
    p = d + '/' + f
    s = open(p).read()
    assert s.count(a) == n, (f, a[:70], s.count(a))
    open(p, 'w').write(s.replace(a, b))

# Server: mode reverse_on_date.
sub('api/voids.php',
"    $voidDate=safe_date($input['voidDate']??canadian_today(),'Void date');assert_not_future_date($voidDate,'Void date');\n",
"    $voidDate=safe_date($input['voidDate']??canadian_today(),'Void date');assert_not_future_date($voidDate,'Void date');\n"
"    // R214: 'reverse_on_date' keeps the original entry and posts a reversing entry on the void date, so reports for\n"
"    // earlier periods stay as they were. 'remove' (the default) takes the entry out of every report, for mistakes.\n"
"    $voidMode=(string)($input['mode']??'remove');if(!in_array($voidMode,['remove','reverse_on_date'],true))fail('Choose how to void: remove or reverse on a date.',422,'void_mode_invalid');\n"
"    if($voidMode==='reverse_on_date'&&!in_array($entityType,['invoice','bill'],true))fail('Reversing on a date is available for invoices and vendor invoices.',422,'void_mode_unsupported');\n")
sub('api/voids.php',
"    $result = db_transaction_retry(static function () use ($user, $companyId, $entityType, $entityId, $reason, $approvalId,$voidDate): array {",
"    if($voidMode==='reverse_on_date')tegh_r214_void_table();\n"
"    $result = db_transaction_retry(static function () use ($user, $companyId, $entityType, $entityId, $reason, $approvalId,$voidDate,$voidMode): array {")
sub('api/voids.php',
"        $voidedEntryIds = [];\n        foreach ($live as $entry) {\n            transaction_assert_status_transition('journal',(string)$entry['status'],'reversed');",
"        $voidedEntryIds = [];$datedReversalIds=[];\n"
"        if($voidMode==='reverse_on_date'){\n"
"            if($openingDocument)fail('An opening document is voided with its own dated adjustment. Use the standard void.',422,'void_mode_unsupported');\n"
"            if($live===[])fail('This document has no posted entry to reverse.',409,'void_nothing_to_reverse');\n"
"            foreach($live as $entry){\n"
"                $date=(string)($entry['entry_date']??'');if($date!==''&&$voidDate<$date)fail('The reversal date must be on or after the original date ('.$date.').',422,'void_date_before_original');\n"
"                $q=db()->prepare('SELECT account_id,debit_cents,credit_cents,memo FROM journal_lines WHERE journal_entry_id=? ORDER BY id');$q->execute([$entry['id']]);\n"
"                $lines=array_map(static fn(array $l):array=>['accountId'=>(string)$l['account_id'],'debitCents'=>(int)$l['credit_cents'],'creditCents'=>(int)$l['debit_cents'],'memo'=>mb_substr('Void: '.(string)($l['memo']??''),0,250)],$q->fetchAll());\n"
"                $src=(string)($entry['source_type']??$entityType);$label=$entityType==='invoice'?'invoice':'vendor invoice';\n"
"                $datedReversalIds[]=add_journal_entry($user,$companyId,$voidDate,$src,$entityId,'Void of '.$label.' '.(string)($row['number']??'').' on '.$voidDate.': '.$reason,$lines,(string)$entry['id']);\n"
"            }\n"
"            db()->prepare('INSERT INTO document_void_reversals (id,company_id,document_type,document_id,void_date,journal_entry_id,original_journal_entry_id,created_by) VALUES (?,?,?,?,?,?,?,?)')\n"
"                ->execute([new_id('dvoid'),$companyId,$entityType,$entityId,$voidDate,$datedReversalIds[0],(string)$live[0]['id'],$user['id']]);\n"
"            $live=[];\n"
"        }\n"
"        foreach ($live as $entry) {\n            transaction_assert_status_transition('journal',(string)$entry['status'],'reversed');")
sub('api/voids.php',
"            'removedFromFinancialReports' => true,",
"            'removedFromFinancialReports' => $voidMode==='remove','mode'=>$voidMode,'reversalEntryIds'=>$datedReversalIds,'reversalDate'=>$voidMode==='reverse_on_date'?$voidDate:null,")
sub('api/voids.php',
"        return ['pendingApproval'=>false,'voidedEntryIds' => $voidedEntryIds,",
"        return ['pendingApproval'=>false,'mode'=>$voidMode,'reversalEntryIds'=>$datedReversalIds,'voidedEntryIds' => $voidedEntryIds,")
sub('api/voids.php',
"        'message' => $result['label'] . ' has been voided. It no longer appears in any financial report. The record is kept in the Day Book and the audit history.',",
"        'mode' => $result['mode'] ?? 'remove',\n"
"        'message' => ($result['mode'] ?? 'remove') === 'reverse_on_date'\n"
"            ? $result['label'] . ' has been voided with a reversing entry on ' . $voidDate . '. Reports for earlier dates are unchanged.'\n"
"            : $result['label'] . ' has been voided. It no longer appears in any financial report. The record is kept in the Day Book and the audit history.',")

# Helper: table on first use, and restore refuses dated voids.
sub('api/voids.php',
"/** POST - void the transaction. */\nfunction void_apply(array $user, array $company): never\n{",
"/** R214: dated void reversals (created on first use, outside a transaction). */\n"
"function tegh_r214_void_table(): void\n{\n"
"    if (schema_table_exists('document_void_reversals')) return;\n"
"    db()->exec(\"CREATE TABLE IF NOT EXISTS document_void_reversals (\n"
" id VARCHAR(64) NOT NULL PRIMARY KEY,\n company_id VARCHAR(64) NOT NULL,\n document_type VARCHAR(20) NOT NULL,\n document_id VARCHAR(64) NOT NULL,\n"
" void_date DATE NOT NULL,\n journal_entry_id VARCHAR(64) NOT NULL,\n original_journal_entry_id VARCHAR(64) NOT NULL,\n created_by VARCHAR(64) NOT NULL,\n"
" created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,\n UNIQUE KEY document_void_reversals_doc_uq (company_id,document_type,document_id),\n"
" CONSTRAINT document_void_reversals_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci\");\n"
"}\n\n"
"/** POST - void the transaction. */\nfunction void_apply(array $user, array $company): never\n{")
print('ok')
