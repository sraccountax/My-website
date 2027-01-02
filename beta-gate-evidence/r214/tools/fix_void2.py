import sys
d = sys.argv[1]

def sub(f, a, b, n=1):
    p = d + '/' + f
    s = open(p).read()
    assert s.count(a) == n, (f, a[:70], s.count(a))
    open(p, 'w').write(s.replace(a, b))

# Restore: a dated void is undone by issuing a new document, not by restoring.
s = open(d + '/api/voids.php').read()
i = s.index('function void_restore(')
j = s.index("    $entityId = clean_text($input['entityId'] ?? '', 'Transaction', 64);\n", i)
k = j + len("    $entityId = clean_text($input['entityId'] ?? '', 'Transaction', 64);\n")
s = s[:k] + ("    if (schema_table_exists('document_void_reversals')) { $dv = db()->prepare('SELECT void_date FROM document_void_reversals WHERE company_id=? AND document_id=? LIMIT 1'); $dv->execute([(string)$company['id'], $entityId]);\n"
             "        if ($dv->fetchColumn() !== false) fail('This document was voided with a dated reversing entry. Restoring it would rewrite that reversal; issue a new document instead.', 409, 'void_restore_dated_reversal'); } // R214\n") + s[k:]
open(d + '/api/voids.php', 'w').write(s)

# Subledger: a document voided with a dated reversal stays in history until its void date.
f = 'api/report_subledgers_v5980.php'
sub(f, "    $debitVoid=$hasDebitNotes?\" OR dn.status='void'\":'';\n",
    "    $debitVoid=$hasDebitNotes?\" OR dn.status='void'\":'';\n"
    "    // R214: documents voided with a dated reversing entry.\n"
    "    $datedVoid=schema_table_exists('document_void_reversals');\n"
    "    $dvColumns=$datedVoid?'dv.void_date datedVoidDate,dvj.id datedVoidJournalId,dvj.status datedVoidStatus':'NULL datedVoidDate,NULL datedVoidJournalId,NULL datedVoidStatus';\n"
    "    $dvJoin=$datedVoid?\"LEFT JOIN document_void_reversals dv ON dv.company_id=d.company_id AND dv.document_type='$documentType' AND dv.document_id=d.id LEFT JOIN journal_entries dvj ON dvj.id=dv.journal_entry_id AND dvj.company_id=d.company_id\":'';\n"
    "    $dvWhere=$datedVoid?' OR dv.id IS NOT NULL':'';\n")
sub(f, "            $debitColumns,\n", "            $debitColumns,$dvColumns,\n")
sub(f, "         $debitJoin\n", "         $debitJoin $dvJoin\n")
sub(f, "(d.status='void' AND (d.is_opening_document=1$debitVoid)))", "(d.status='void' AND (d.is_opening_document=1$debitVoid$dvWhere)))")
sub(f, "        } elseif (!$opening && ($d['status']??'')==='void') {\n",
    "        } elseif (!$opening && ($d['status']??'')==='void' && ($d['datedVoidDate']??null)!==null) {\n"
    "            if(($d['datedVoidStatus']??null)!=='posted')fail('A document voided on a date has no active reversing entry.',409,'report_dated_void_evidence_missing',false);\n"
    "            $add($key,tegh_subledger_date_5980($d['datedVoidDate'],$id),-$amount,'Void (reversed on date)',(string)$d['number'],$d['datedVoidJournalId']??null,40);\n"
    "        } elseif (!$opening && ($d['status']??'')==='void') {\n")
print('ok')
