import sys,re
f='work/api/report_loaders_v5980.php'
s=open(f).read().split('\n')
# lines are 1-indexed: 153..182 function
i0=152
assert s[i0].startswith('function tegh_report_documents_5980')
body=s[i0:177]
assert body[-1]=='}' , body[-1]
setup=body[2:8]     # lines 155-160 (setup..query)
assert setup[0].lstrip().startswith('$ar=') and 'tegh_report_query_5980' in setup[-1]
norm=body[9:15]     # 162-167
assert norm[0].lstrip().startswith('foreach($rows as &$r)')
norm[0]=norm[0].replace("foreach($totals as $key=>$unused){$totals[$key]+=$r[$key];if(in_array($r['status'],$ar?['sent','paid']:['open','paid'],true))$active[$key]+=$r[$key];}","")
assert 'totals' not in norm[0]
merge=body[15:17]   # 168-169
assert 'R119' in merge[0] and 'with_notes_r119' in merge[1]
tot=body[17:20]     # 170-172
assert tot[0].lstrip().startswith('$totals=') and 'overdueOnly' in tot[2]
r212=body[20]
assert 'R212' in r212
rest=body[21:]
assert rest[0].lstrip().startswith('$m=tegh_report_model_5980')
side=['/* R213: one document service. Returns the register rows for one side',
'   (sale: invoices, customer credit and debit notes; purchase: bills,',
'   supplier credit and debit notes). Every register, the combined document',
'   register and the documents API read through this function. */',
'function tegh_r213_side_rows(array $company,string $direction,array $p): array',
'{',
'    $d=[\'key\'=>$direction===\'sale\'?\'invoice-register\':\'bill-register\'];']+setup+norm+merge+[r212,
"    foreach($rows as &$r213){$r213['direction']=$direction;$r213['kind']=$r213['noteKind']??($direction==='sale'?'invoice':'bill');if(!empty($r213['noteId'])&&($r213['documentDefinition']??'')!=='accounting-note')$r213['kind']='customer_debit_document';}unset($r213);",
'    return $rows;','}']
new=[body[0],body[1],
"    if($d['key']==='document-register')return tegh_r213_register_model($company,$d,$p); // R213",
"    $ar=$d['key']==='invoice-register';$overdueOnly=$ar&&$p['status']==='overdue';",
"    $rows=tegh_r213_side_rows($company,$ar?'sale':'purchase',$p); // R213: one document service"]+tot+rest
s[i0:177]=new+side
open(f,'w').write('\n'.join(s))
print('ok')
