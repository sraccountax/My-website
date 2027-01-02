<?php
declare(strict_types=1);

// Stage B: Assistant request parsing (bank filters, reports, parties, navigation) and waiting tasks. Moved unchanged from ai_actions_v5600.php, which loads this file.

function tegh_month_range(int $year,int $month): array
{
    $start=sprintf('%04d-%02d-01',$year,$month);$end=(new DateTimeImmutable($start))->modify('last day of this month')->format('Y-m-d');return [$start,$end];
}

/** Parse only fields Tegh actually stores. This parser creates structured criteria; SQL remains parameterized. */
function tegh_parse_bank_filters(string $text,array $base=[]): array
{
    $q=trim($text);$l=tegh_normalize_action_text($q);$f=$base;
    $year=(int)date('Y');
    $months=['january'=>1,'february'=>2,'march'=>3,'april'=>4,'may'=>5,'june'=>6,'july'=>7,'august'=>8,'september'=>9,'october'=>10,'november'=>11,'december'=>12,'jan'=>1,'feb'=>2,'mar'=>3,'apr'=>4,'jun'=>6,'jul'=>7,'aug'=>8,'sep'=>9,'sept'=>9,'oct'=>10,'nov'=>11,'dec'=>12];
    if(preg_match('/\b(20\d{2})\b/',$l,$m))$year=(int)$m[1];
    if(str_contains($l,'last quarter')||str_contains($l,'previous quarter')){$now=new DateTimeImmutable('today');$m=(int)$now->format('n');$qStartMonth=(int)(floor(($m-1)/3)*3+1);$thisQuarter=new DateTimeImmutable($now->format('Y').'-'.str_pad((string)$qStartMonth,2,'0',STR_PAD_LEFT).'-01');$start=$thisQuarter->modify('-3 months');$f['dateFrom']=$start->format('Y-m-d');$f['dateTo']=$thisQuarter->modify('-1 day')->format('Y-m-d');}
    elseif(str_contains($l,'this quarter')){$now=new DateTimeImmutable('today');$m=(int)$now->format('n');$qStartMonth=(int)(floor(($m-1)/3)*3+1);$start=new DateTimeImmutable($now->format('Y').'-'.str_pad((string)$qStartMonth,2,'0',STR_PAD_LEFT).'-01');$f['dateFrom']=$start->format('Y-m-d');$f['dateTo']=$start->modify('+3 months -1 day')->format('Y-m-d');}
    elseif(str_contains($l,'last month')){$d=(new DateTimeImmutable('first day of last month'));$f['dateFrom']=$d->format('Y-m-d');$f['dateTo']=$d->modify('last day of this month')->format('Y-m-d');}
    elseif(str_contains($l,'this month')){$d=new DateTimeImmutable('first day of this month');$f['dateFrom']=$d->format('Y-m-d');$f['dateTo']=$d->modify('last day of this month')->format('Y-m-d');}
    else foreach($months as $name=>$month) if(preg_match('/\b'.preg_quote($name,'/').'\b/',$l)){[$f['dateFrom'],$f['dateTo']]=tegh_month_range($year,$month);break;}

    if(preg_match('/\bdebits?\b/',$l))$f['direction']='debit';elseif(preg_match('/\bcredits?\b/',$l))$f['direction']='credit';elseif(preg_match('/\ball\b/',$l)&&str_contains($l,'transaction'))unset($f['direction']);
    if(preg_match('/\b(?:unposted|pending|not\s+posted)\b/',$l))$f['status']='pending';elseif(preg_match('/\bposted\b/',$l))$f['status']='posted';elseif(preg_match('/\bexcluded\b/',$l))$f['status']='excluded';
    if(preg_match('/possible duplicates?|duplicates?/',$l))$f['status']='duplicate';
    if(preg_match('/\buncategorized\b/',$l))$f['uncategorized']=true;
    if(preg_match('/\breconciled\b/',$l) && !str_contains($l,'unreconciled'))$f['reconciled']=true;
    if(preg_match('/\bunreconciled\b/',$l))$f['reconciled']=false;
    if(str_contains($l,'latest statement')||str_contains($l,'latest imported'))$f['latestBatch']=true;

    if(preg_match('/\bbetween\s*\$?([0-9,]+(?:\.\d{1,2})?)\s*(?:and|to|-)\s*\$?([0-9,]+(?:\.\d{1,2})?)/i',$q,$m)){$f['amountMinCents']=(int)round((float)str_replace(',','',$m[1])*100);$f['amountMaxCents']=(int)round((float)str_replace(',','',$m[2])*100);}
    else {
        if(preg_match('/\b(?:over|greater than|above)\s*\$?([0-9,]+(?:\.\d{1,2})?)/i',$q,$m))$f['amountMinCents']=(int)round((float)str_replace(',','',$m[1])*100)+1;
        if(preg_match('/\b(?:under|less than|below)\s*\$?([0-9,]+(?:\.\d{1,2})?)/i',$q,$m))$f['amountMaxCents']=(int)round((float)str_replace(',','',$m[1])*100)-1;
        if(preg_match('/\b(?:equals?|exactly)\s*\$?([0-9,]+(?:\.\d{1,2})?)/i',$q,$m))$f['amountEqualsCents']=(int)round((float)str_replace(',','',$m[1])*100);
    }

    $desc=null;
    if(preg_match('/(?:description\s+)?(?:containing|contains)\s+["“]?(.+?)["”]?(?=\s+(?:from|in|that|which|under|over|between|not|and\s+apply|and\s+then|transactions?\b)|[.!?]?$)/i',$q,$m))$desc=trim($m[1]," \t\n\r\0\x0B\"“”");
    elseif(preg_match('/description\s+(?:equals|is)\s+["“]?(.+?)["”]?(?:[.!?]|$)/i',$q,$m)){$f['descriptionEquals']=trim($m[1]," \"“”");}
    elseif(preg_match('/description\s+(?:starts with|beginning with)\s+["“]?(.+?)["”]?(?:[.!?]|$)/i',$q,$m)){$f['descriptionStarts']=trim($m[1]," \"“”");}
    else {
        // Handles required phrases such as "August Tim Hortons transactions" and "unposted SERVICE CHARGE transactions".
        $clean=preg_replace('/\b(show|find|list|post|categorize|categorise|me|all|only|the|august|january|february|march|april|may|june|july|september|october|november|december|20\d{2}|unposted|pending|posted|debits?|credits?|under|over|below|above|from|last month|this month)\b/i',' ',$q);
        $clean=preg_replace('/\$?[0-9,]+(?:\.\d{1,2})?/',' ',$clean);
        if(preg_match('/(.+?)\s+transactions?\b/i',(string)$clean,$m)){$candidate=trim(preg_replace('/\s+/',' ',$m[1]));if($candidate!=='' && !preg_match('/^(possible duplicates?|uncategorized)$/i',$candidate))$desc=$candidate;}
    }
    if($desc===null && preg_match('/\btransactions?\s+from\s+["“]?(.+?)["”]?(?:[.!?]|$)/i',$q,$m)){
        $candidate=trim($m[1]," \"“”");
        if(!preg_match('/^(?:the\s+)?latest(?:\s+imported)?(?:\s+bank)?\s+statement$/i',$candidate) && !preg_match('/(?:bank\s+)?account$/i',$candidate))$desc=$candidate;
    }
    if($desc===null && preg_match('/\bshow(?:\s+me)?\s+(?:all\s+)?(.+?)\s+(?:debits?|credits?)\b/i',$q,$m)){
        $candidate=preg_replace('/\b(?:january|february|march|april|may|june|july|august|september|october|november|december|20\d{2}|unposted|pending|posted|not posted)\b/i',' ',trim($m[1]));
        $candidate=trim(preg_replace('/\s+/',' ',(string)$candidate));if($candidate!==''&&!preg_match('/^(?:all|transactions?)$/i',$candidate))$desc=$candidate;
    }
    if($desc===null && preg_match('/\b(?:debits?|credits?)\s+from\s+["“]?(.+?)["”]?(?=\s+to\s+|\s+and\s+then|[.!?]|$)/i',$q,$m)){
        $candidate=trim($m[1]," \"“”");
        if(!preg_match('/^(?:last|this)\s+month$/i',$candidate))$desc=$candidate;
    }
    if($desc!==null && mb_strlen($desc)<=200)$f['descriptionContains']=$desc;
    if(preg_match('/\b(?:bank account|account)\s+(?:named\s+)?["“]?([A-Za-z0-9 &._-]{2,80})["”]?/i',$q,$m) && !str_contains(mb_strtolower($m[1]),'ledger'))$f['bankAccountName']=trim($m[1]);
    elseif(preg_match('/\bfrom\s+(?:the\s+)?["“]?(.+?)["”]?\s+(?:bank\s+)?account\b/i',$q,$m))$f['bankAccountName']=trim($m[1]," \"“”");
    if(preg_match('/categor(?:ized|ised) to\s+["“]?(.+?)["”]?(?:[.!?]|$)/i',$q,$m))$f['categoryName']=trim($m[1]," \"“”");
    if(preg_match('/(?:reference|ref)\s+(?:containing|contains|equals|is)\s+["“]?(.+?)["”]?(?:[.!?]|$)/i',$q,$m)){$f['referenceContains']=trim($m[1]," \"“”");if(!preg_match('/\bdescription\b/i',$q))unset($f['descriptionContains']);}
    if(preg_match('/\b(?:tax|tax treatment)\s+(?:is|equals)?\s*(GST_HST|HST13|GST\/HST|PST|NO_TAX|no tax)\b/i',$q,$m)){$tax=strtoupper(str_replace(['/',' '],['_','_'],trim($m[1])));$f['taxCode']=$tax==='NO_TAX'?$tax:($tax==='GST_HST'?$tax:(str_contains($tax,'PST')?'PST':$tax));}
    return $f;
}

function tegh_bank_query_rows(array $company,array $filters,int $limit=300): array
{
    require_company_permission($company,'banking.view');$companyId=(string)$company['id'];$where=['bt.company_id=?'];$params=[$companyId];
    if(isset($filters['descriptionContains'])){$where[]='bt.description LIKE ?';$params[]='%'.str_replace(['%','_'],['\\%','\\_'],(string)$filters['descriptionContains']).'%';}
    if(isset($filters['descriptionEquals'])){$where[]='bt.description=?';$params[]=(string)$filters['descriptionEquals'];}
    if(isset($filters['descriptionStarts'])){$where[]='bt.description LIKE ?';$params[]=str_replace(['%','_'],['\\%','\\_'],(string)$filters['descriptionStarts']).'%';}
    if(isset($filters['merchant'])){$where[]='bt.normalized_merchant LIKE ?';$params[]='%'.(string)$filters['merchant'].'%';}
    if(($filters['direction']??'')==='debit')$where[]='bt.amount_cents<0';elseif(($filters['direction']??'')==='credit')$where[]='bt.amount_cents>0';
    if(isset($filters['amountEqualsCents'])){$where[]='ABS(bt.amount_cents)=?';$params[]=(int)$filters['amountEqualsCents'];}
    if(isset($filters['amountMinCents'])){$where[]='ABS(bt.amount_cents)>=?';$params[]=(int)$filters['amountMinCents'];}
    if(isset($filters['amountMaxCents'])){$where[]='ABS(bt.amount_cents)<=?';$params[]=(int)$filters['amountMaxCents'];}
    if(isset($filters['dateFrom'])){$where[]='bt.transaction_date>=?';$params[]=(string)$filters['dateFrom'];}
    if(isset($filters['dateTo'])){$where[]='bt.transaction_date<=?';$params[]=(string)$filters['dateTo'];}
    if(isset($filters['status'])){$where[]='bt.status=?';$params[]=(string)$filters['status'];}
    if(!empty($filters['uncategorized']))$where[]='bt.decided_account_id IS NULL';
    if(isset($filters['bankAccountName'])){$where[]='ba.name LIKE ?';$params[]='%'.(string)$filters['bankAccountName'].'%';}
    if(isset($filters['categoryName'])){$where[]='ac.name LIKE ?';$params[]='%'.(string)$filters['categoryName'].'%';}
    if(isset($filters['referenceContains'])){$where[]='bt.reference LIKE ?';$params[]='%'.str_replace(['%','_'],['\\%','\\_'],(string)$filters['referenceContains']).'%';}
    if(isset($filters['taxCode'])){$where[]='bt.tax_code=?';$params[]=(string)$filters['taxCode'];}
    if(!empty($filters['latestBatch']))$where[]='bt.import_batch_id=(SELECT ib.id FROM import_batches ib WHERE ib.company_id=bt.company_id ORDER BY ib.created_at DESC LIMIT 1)';
    if(array_key_exists('reconciled',$filters)){
        $exists="EXISTS(SELECT 1 FROM reconciliation_items ri JOIN reconciliations r ON r.id=ri.reconciliation_id WHERE ri.bank_transaction_id=bt.id AND r.company_id=bt.company_id AND r.status='complete')";
        $where[]=($filters['reconciled']?$exists:'NOT '.$exists);
    }
    $limit=max(1,min(500,$limit));
    $sql="SELECT bt.id,bt.transaction_date,bt.description,bt.reference,bt.normalized_merchant,bt.amount_cents,bt.currency,bt.status,bt.tax_code,bt.bank_account_id,bt.import_batch_id,bt.decided_account_id,bt.source_hash,bt.updated_at,ba.name bank_account_name,ac.code account_code,ac.name account_name,CASE WHEN EXISTS(SELECT 1 FROM reconciliation_items ri JOIN reconciliations r ON r.id=ri.reconciliation_id WHERE ri.bank_transaction_id=bt.id AND r.company_id=bt.company_id AND r.status='complete') THEN 1 ELSE 0 END reconciled FROM bank_transactions bt JOIN bank_accounts ba ON ba.id=bt.bank_account_id LEFT JOIN accounts ac ON ac.id=bt.decided_account_id WHERE ".implode(' AND ',$where)." ORDER BY bt.transaction_date DESC,bt.created_at DESC LIMIT $limit";
    $stmt=db()->prepare($sql);$stmt->execute($params);return $stmt->fetchAll();
}

function tegh_bank_summary(array $rows): array
{
    $debits=0;$credits=0;foreach($rows as $r){$a=(int)$r['amount_cents'];if($a<0)$debits+=abs($a);else$credits+=$a;}
    return ['count'=>count($rows),'totalDebitsCents'=>$debits,'totalCreditsCents'=>$credits];
}

function tegh_resolve_account(array $company,string $needle,?string $direction=null): array
{
    $needle=trim($needle);if($needle==='')return ['status'=>'missing','candidates'=>[]];$companyId=(string)$company['id'];
    $stmt=db()->prepare("SELECT id,code,name,account_type,is_control FROM accounts WHERE company_id=? AND active=1 AND (LOWER(name)=LOWER(?) OR code=?) ORDER BY is_control,name LIMIT 10");$stmt->execute([$companyId,$needle,$needle]);$exact=$stmt->fetchAll();
    $valid=static function(array $r)use($direction):bool{if((bool)$r['is_control'])return false;if($direction==='debit')return in_array((string)$r['account_type'],['expense','asset','equity','liability'],true);if($direction==='credit')return in_array((string)$r['account_type'],['income','asset','equity','liability'],true);return true;};
    $exact=array_values(array_filter($exact,$valid));if(count($exact)===1)return ['status'=>'resolved','account'=>$exact[0],'candidates'=>$exact];if(count($exact)>1)return ['status'=>'ambiguous','candidates'=>$exact];
    $stmt=db()->prepare("SELECT id,code,name,account_type,is_control FROM accounts WHERE company_id=? AND active=1 AND (name LIKE ? OR code LIKE ?) ORDER BY is_control,name LIMIT 8");$stmt->execute([$companyId,'%'.$needle.'%','%'.$needle.'%']);$rows=array_values(array_filter($stmt->fetchAll(),$valid));
    if(count($rows)===1)return ['status'=>'resolved','account'=>$rows[0],'candidates'=>$rows];return ['status'=>$rows?'ambiguous':'missing','candidates'=>$rows];
}

function tegh_parse_report(string $q): ?array
{
    $l=tegh_normalize_action_text($q);$id=null;
    if(preg_match('/\b(p\s*&\s*l|p\s+and\s+l|profit\s*(?:&|and)?\s*loss|income statement)\b/i',$q))$id='report.profit_loss';
    elseif(str_contains($l,'balance sheet'))$id='report.balance_sheet';
    elseif(str_contains($l,'cash flow'))$id='report.cash_flow';
    elseif(str_contains($l,'trial balance'))$id='report.trial_balance';
    elseif(preg_match('/\b(ar|accounts receivable)\s+aging\b|outstanding\s+(?:customer|receivable)\s+balances?|money\s+customers?\s+owe|customers?\s+owe\s+(?:me|us)|receivables?\s+outstanding/i',$q))$id='report.ar_aging';
    elseif(preg_match('/\b(ap|accounts payable)\s+aging\b|outstanding\s+(?:vendor|supplier|payable)\s+balances?|money\s+(?:i|we)\s+owe\s+(?:vendors?|suppliers?)|payables?\s+outstanding/i',$q))$id='report.ap_aging';
    elseif(str_contains($l,'account ledger'))$id='report.account_ledger';
    if(!$id)return null;
    $filters=tegh_parse_bank_filters($q,[]);$period=[];
    if(isset($filters['dateFrom'])){$period['from']=$filters['dateFrom'];$period['to']=$filters['dateTo'];}
    if($id==='report.balance_sheet'||$id==='report.ar_aging'||$id==='report.ap_aging')$period=['asOf'=>$period['to']??date('Y-m-d')];
    if(preg_match('/as (?:of|at)\s+([A-Za-z]+)\s+(\d{1,2})(?:,?\s*(20\d{2}))?/i',$q,$m)){$dt=DateTimeImmutable::createFromFormat('!F j Y',$m[1].' '.$m[2].' '.($m[3]??date('Y')));if($dt)$period=['asOf'=>$dt->format('Y-m-d')];}
    if(str_contains($l,'this year') && !isset($period['from']))$period=['from'=>date('Y').'-01-01','to'=>date('Y-m-d')];
    $out=['actionId'=>$id,'period'=>$period];
    if($id==='report.account_ledger' && preg_match('/account ledger\s+(?:for\s+)?(.+?)(?:\s+from\s+|\s+for\s+|[.!?]|$)/i',$q,$m))$out['accountName']=trim($m[1]);
    return $out;
}

function tegh_party_lookup(array $company,string $kind,string $query='',bool $includeBalance=false): array
{
    if(!in_array($kind,['customer','vendor'],true))fail('Party lookup type is invalid.');
    require_company_permission($company,$kind==='customer'?'customers.view':'vendors.view');$companyId=(string)$company['id'];$q=trim($query);$params=[$companyId];$where='p.company_id=? AND p.active=1';
    if($q!==''){$where.=' AND p.name LIKE ?';$params[]='%'.str_replace(['%','_'],['\\%','\\_'],$q).'%';}
    if($kind==='customer'){
        $balance=$includeBalance?",COALESCE(SUM(CASE WHEN d.status IN ('sent','paid') THEN d.balance_cents ELSE 0 END),0) balance_cents":",0 balance_cents";
        $sql="SELECT p.id,p.name,p.email,p.phone,p.province $balance FROM customers p LEFT JOIN invoices d ON d.company_id=p.company_id AND d.customer_id=p.id WHERE $where GROUP BY p.id,p.name,p.email,p.phone,p.province ORDER BY p.name LIMIT 20";
    }else{
        $balance=$includeBalance?",COALESCE(SUM(CASE WHEN d.status IN ('open','paid') THEN d.balance_cents ELSE 0 END),0) balance_cents":",0 balance_cents";
        $sql="SELECT p.id,p.name,p.email,NULL phone,NULL province $balance FROM vendors p LEFT JOIN bills d ON d.company_id=p.company_id AND d.vendor_id=p.id WHERE $where GROUP BY p.id,p.name,p.email ORDER BY p.name LIMIT 20";
    }
    $stmt=db()->prepare($sql);$stmt->execute($params);return $stmt->fetchAll();
}

function tegh_navigation_intent(string $q): ?array
{
    $l=tegh_normalize_action_text($q);$explicit=preg_match('/\b(go to|open|take me to|navigate to|show me)\b/',$l)
        || preg_match('/\bwhere\s+(?:do|can|should)\s+i\s+(?:enter|record|find|open)\b/',$l)
        || preg_match('/\b(?:payroll setup|payroll verification|payroll employees?|cra (?:payroll )?remittance(?: screen| page)?|payroll remittance(?: screen| page)?)\b/',$l);
    $map=[
        'nav.bank_review'=>['bank review'],'nav.bank_import'=>['import bank statement','import statement','bank import'],'nav.reconciliation'=>['bank reconciliation','reconcile'],
        'nav.banking'=>['banking'],'nav.receivables'=>['receivable'],'nav.customers'=>['customers'],
        // More-specific vendor register terms must resolve before the generic "invoice register" alias.
        'nav.vendor_invoices'=>['vendor invoice register','bill register'],'nav.customer_invoices'=>['customer invoice register','invoice register'],
        'nav.customer_payments'=>['customer payments'],'nav.payables'=>['payable'],'nav.vendors'=>['vendors'],
        'nav.vendor_payments'=>['vendor payments'],'nav.day_book'=>['day book'],'nav.trial_balance'=>['trial balance'],'nav.account_ledger'=>['account ledger'],'nav.gl'=>['general ledger',' gl'],
        'nav.import_customer_invoices'=>['import customer invoice','import sales invoice'],'nav.import_vendor_invoices'=>['import vendor invoice','import supplier invoice','import purchase invoice','import bills'],
        'nav.import_coa_opening_balances'=>['import chart of accounts and opening balances','import coa and opening balances'],'nav.import_opening_balances'=>['import opening balances'],'nav.import_chart_of_accounts'=>['import chart of accounts','import coa'],
        'nav.import_products'=>['import products','import product and services','import products and services','import services'],'nav.import_customers'=>['import customers'],'nav.import_vendors'=>['import vendors','import suppliers'],'nav.data_import'=>['data import','import centre','import center'],
        'nav.payroll'=>['payroll setup','payroll verification','payroll employees','cra payroll remittance','cra remittance','payroll remittance','payroll'],'nav.reports'=>['reports'],'nav.tax_settings'=>['tax settings'],'nav.settings'=>['settings'],'nav.guided_home'=>['guided home'],
    ];
    if(!$explicit && !preg_match('/^(banking|receivables?|payables?|payroll|reports?|settings)$/i',trim($q)))return null;
    foreach($map as $id=>$terms)foreach($terms as $term)if(str_contains(' '.$l,$term))return ['actionId'=>$id];return null;
}

function tegh_extract_create_name(string $q,string $kind): ?string
{
    $subject=$kind==='customer'?'customer':'(?:vendor|supplier)';
    $pat='/\b(?:create|add|new)\s+(?:a\s+)?'.$subject.'(?:\s+(?:named|called))?\s+["“]?(.+?)["”]?(?=\s+(?:and\s+then|then|and|with)\b|[.!?]|$)/iu';
    $source=$q;
    if(!preg_match($pat,$source,$m)){
        $source=tegh_normalize_action_text($q);
        if(!preg_match($pat,$source,$m))return null;
    }
    $name=trim($m[1]," \t\n\r\0\x0B\"“”'.,!?");
    return $name!==''&&!tegh_reserved_entity_candidate($name)?$name:null;
}

function tegh_resolve_party_reference(array $company,string $kind,string $query): array
{
    $query=trim($query," \t\n\r\0\x0B\"“”'.,!?");
    if($query==='')return ['status'=>'missing','party'=>null,'candidates'=>[]];
    $rows=tegh_party_lookup($company,$kind,$query,false);
    $exact=array_values(array_filter($rows,static fn(array $row):bool=>mb_strtolower(trim((string)$row['name']))===mb_strtolower($query)));
    if(count($exact)===1)return ['status'=>'resolved','party'=>['id'=>(string)$exact[0]['id'],'name'=>(string)$exact[0]['name']],'candidates'=>$rows];
    if(count($rows)===1)return ['status'=>'resolved','party'=>['id'=>(string)$rows[0]['id'],'name'=>(string)$rows[0]['name']],'candidates'=>$rows];
    return ['status'=>$rows?'ambiguous':'missing','party'=>null,'candidates'=>$rows];
}

function tegh_start_invoice_task(array $user,array $company,string $q): array
{
    $query=tegh_extract_invoice_party_query($q,'customer');$resolved=null;
    if($query!==null)$resolved=tegh_resolve_party_reference($company,'customer',$query);
    $customer=$resolved&&$resolved['status']==='resolved'?$resolved['party']:null;
    if(!$customer)$customer=tegh_recent_created_party($user,$company,'customer');
    $collected=$customer?['customer'=>$customer]:[];$missing=$customer?['invoiceDetails']:['customer','invoiceDetails'];
    $task=tegh_agent_task($user,$company,'invoice.create',$q,'collecting_invoice',$collected,$missing);
    if(!$customer){
        $out=tegh_needs_input_response($task,'invoice.create','Which customer should the invoice be for?');
        if($resolved&&$resolved['status']==='ambiguous')$out['candidates']=$resolved['candidates'];
        elseif($resolved&&$resolved['status']==='missing'&&$query!==null)$out['message']='I could not find that active customer. Which customer should the invoice be for?';
        return $out;
    }
    return tegh_needs_input_response($task,'invoice.create',"I’ll create an invoice for {$customer['name']}. What should I invoice them for? Include the service or item and amount.",'customer-invoice',['customerId'=>$customer['id'],'customerName'=>$customer['name']]);
}

function tegh_start_bill_task(array $user,array $company,string $q): array
{
    $query=tegh_extract_invoice_party_query($q,'vendor');$resolved=null;
    if($query!==null)$resolved=tegh_resolve_party_reference($company,'vendor',$query);
    $vendor=$resolved&&$resolved['status']==='resolved'?$resolved['party']:null;
    if(!$vendor)$vendor=tegh_recent_created_party($user,$company,'vendor');
    $details=tegh_invoice_detail_from_text($q);$collected=$vendor?['vendor'=>$vendor]:[];
    if($details['amountCents']!==null)$collected['billDetails']=$details;
    $missing=[];if(!$vendor)$missing[]='vendor';if(empty($collected['billDetails']))$missing[]='billDetails';
    $task=tegh_agent_task($user,$company,'bill.create',$q,'collecting_bill',$collected,$missing);
    if(!$vendor){
        $out=tegh_needs_input_response($task,'bill.create','Which vendor should this vendor invoice be for?');
        if($resolved&&$resolved['status']==='ambiguous')$out['candidates']=$resolved['candidates'];
        return $out;
    }
    if(empty($collected['billDetails']))return tegh_needs_input_response($task,'bill.create',"I’ll prepare the vendor invoice for {$vendor['name']}. What is the amount and what was purchased?",'bills',['mode'=>'new','vendorId'=>$vendor['id'],'vendorName'=>$vendor['name']]);
    tegh_agent_task_update((string)$task['id'],$user,$company,['workflow_state'=>'existing_workflow','missing_json'=>'[]','status'=>'active']);
    $task['status']='active';$task['workflowState']='existing_workflow';
    return ['recognized'=>true,'kind'=>'workflow','actionId'=>'bill.create','navigation'=>'bills','task'=>$task,'workflowContext'=>['mode'=>'new','vendorId'=>$vendor['id'],'vendorName'=>$vendor['name'],'amountCents'=>$details['amountCents'],'memo'=>$details['description']],'message'=>'The existing Vendor Invoice workflow is open with the known details prepared. Review the remaining required fields before saving or posting.'];
}

function tegh_agent_read_help_intent(string $q): bool
{
    $n=strtolower(trim(preg_replace('/\s+/', ' ', $q)??$q));
    if($n==='')return false;
    return (bool)(
        preg_match('/^(what can i do|what should i do next)(?: on| with)? (?:this|the|current) (?:screen|page)[?.!]*$/i',$n) ||
        preg_match('/^(help(?: me)?|explain)(?: with| on)? (?:this|the|current) (?:screen|page)[?.!]*$/i',$n) ||
        preg_match('/^(what is|what does) (?:this|the|current) (?:screen|page)(?: do| show| mean)?[?.!]*$/i',$n) ||
        preg_match('/^find (?:me )?a related report[?.!]*$/i',$n) ||
        preg_match('/^which report should i use(?: for (?:this|the|current) (?:screen|page|work))?[?.!]*$/i',$n) ||
        preg_match('/^what should i do next[?.!]*$/i',$n)
    );
}

function tegh_waiting_task_message_is_relevant(array $active,string $q,?array $explicit): bool
{
    $actionId=(string)($active['action_id']??'');
    if($explicit)return (string)($explicit['actionId']??'')===$actionId;
    $n=tegh_normalize_action_text($q);
    if($n==='' || preg_match('/^(hi|hello|hey|thanks|thank you|ok|okay)$/i',$n))return false;
    if(preg_match('/^(what|how|why|where|when|help|explain|show|find|open|go|take|navigate|tell|list|report|dashboard|settings|banking|receivables|payables|payroll)\b/i',$n))return false;
    $missing=tegh_task_payload($active,'missing_json');
    if(in_array($actionId,['invoice.create','bill.create'],true) && (in_array('invoiceDetails',$missing,true)||in_array('billDetails',$missing,true))){
        $details=tegh_invoice_detail_from_text($q);
        return $details['amountCents']!==null && trim((string)$details['description'])!=='';
    }
    if(($actionId==='invoice.create'&&in_array('customer',$missing,true))||($actionId==='bill.create'&&in_array('vendor',$missing,true))){
        return mb_strlen(trim($q))<=100 && !str_contains($q,'?');
    }
    if(in_array($actionId,['customer.create','vendor.create'],true)){
        return mb_strlen(trim($q))<=100 && !str_contains($q,'?');
    }
    return true;
}

function tegh_continue_waiting_task(array $user,array $company,array $active,string $q,?array $explicit): ?array
{
    if((string)$active['status']!=='waiting_input')return null;
    // Router clarifications own their strict choice continuation. They must not
    // be mistaken for invoice, journal or other slot-collection tasks.
    if((string)($active['workflow_state']??'')==='router_clarification')return null;
    $actionId=(string)$active['action_id'];$normalized=tegh_normalize_action_text($q);
    if($explicit&&($explicit['actionId']??'')!==$actionId)return null;
    if(!tegh_waiting_task_message_is_relevant($active,$q,$explicit))return null;
    $collected=tegh_task_payload($active,'collected_json');$missing=tegh_task_payload($active,'missing_json');

    if($actionId==='customer.create'){
        if($explicit&&$explicit['actionId']==='customer.create'&&tegh_extract_create_name($q,'customer')===null)return tegh_needs_input_response(['id'=>(string)$active['id'],'actionId'=>$actionId,'status'=>'waiting_input'],'customer.create','What is the customer name?');
        $name=tegh_extract_create_name($q,'customer')??trim($q," \t\n\r\0\x0B\"“”'.,!?");
        if(tegh_reserved_entity_candidate($name))return tegh_needs_input_response(['id'=>(string)$active['id'],'actionId'=>$actionId,'status'=>'waiting_input'],'customer.create','What is the customer name?');
        $province=(string)$company['province'];$payload=['customer'=>['name'=>$name,'province'=>$province]];$preview=['title'=>'Create Customer','name'=>$name,'province'=>$province,'financialCommit'=>false];
        return tegh_prepare_confirmation($user,$company,'customer.create',$q,$payload,$preview);
    }
    if($actionId==='vendor.create'){
        if($explicit&&$explicit['actionId']==='vendor.create'&&tegh_extract_create_name($q,'vendor')===null)return tegh_needs_input_response(['id'=>(string)$active['id'],'actionId'=>$actionId,'status'=>'waiting_input'],'vendor.create','What is the vendor name?');
        $name=tegh_extract_create_name($q,'vendor')??trim($q," \t\n\r\0\x0B\"“”'.,!?");
        if(tegh_reserved_entity_candidate($name))return tegh_needs_input_response(['id'=>(string)$active['id'],'actionId'=>$actionId,'status'=>'waiting_input'],'vendor.create','What is the vendor name?');
        $payload=['vendor'=>['name'=>$name,'currency'=>(string)$company['currency'],'defaultTermsDays'=>30]];$preview=['title'=>'Create Vendor','name'=>$name,'currency'=>(string)$company['currency'],'defaultTermsDays'=>30,'financialCommit'=>false];
        return tegh_prepare_confirmation($user,$company,'vendor.create',$q,$payload,$preview);
    }
    if($actionId==='invoice.create'){
        $customer=$collected['customer']??null;
        if(in_array('customer',$missing,true)){
            if($explicit&&($explicit['actionId']??'')==='invoice.create')return tegh_needs_input_response(['id'=>(string)$active['id'],'actionId'=>$actionId,'status'=>'waiting_input'],'invoice.create','Which customer should the invoice be for?');
            $resolved=tegh_resolve_party_reference($company,'customer',$q);
            if($resolved['status']!=='resolved'){
                $out=tegh_needs_input_response(['id'=>(string)$active['id'],'actionId'=>$actionId,'status'=>'waiting_input'],'invoice.create',$resolved['status']==='ambiguous'?'More than one customer matches. Which customer should I use?':'I could not find that active customer. Which customer should the invoice be for?');
                if($resolved['candidates'])$out['candidates']=$resolved['candidates'];return $out;
            }
            $customer=$resolved['party'];$collected['customer']=$customer;$missing=array_values(array_diff($missing,['customer']));
            tegh_agent_task_update((string)$active['id'],$user,$company,['collected_json'=>tegh_json($collected),'missing_json'=>tegh_json($missing),'workflow_state'=>'collecting_invoice']);
            return tegh_needs_input_response(['id'=>(string)$active['id'],'actionId'=>$actionId,'status'=>'waiting_input'],'invoice.create',"I’ll create an invoice for {$customer['name']}. What should I invoice them for? Include the service or item and amount.",'customer-invoice',['customerId'=>$customer['id'],'customerName'=>$customer['name']]);
        }
        if($normalized==='invoice'||$normalized==='customer invoice'||($explicit&&($explicit['actionId']??'')==='invoice.create'&&!preg_match('/[0-9$]/',$q))){
            return tegh_needs_input_response(['id'=>(string)$active['id'],'actionId'=>$actionId,'status'=>'waiting_input'],'invoice.create',"What should I invoice {$customer['name']} for? Include the service or item and amount.",'customer-invoice',['customerId'=>$customer['id'],'customerName'=>$customer['name']]);
        }
        $details=tegh_invoice_detail_from_text($q);
        if($details['description']===''||$details['amountCents']===null)return tegh_needs_input_response(['id'=>(string)$active['id'],'actionId'=>$actionId,'status'=>'waiting_input'],'invoice.create',"Please give me both the invoice item/service and amount for {$customer['name']}, for example: Consulting services $500.",'customer-invoice',['customerId'=>$customer['id'],'customerName'=>$customer['name']]);
        $collected['invoiceDetails']=$details;$missing=array_values(array_diff($missing,['invoiceDetails']));
        tegh_agent_task_update((string)$active['id'],$user,$company,['collected_json'=>tegh_json($collected),'missing_json'=>tegh_json($missing),'workflow_state'=>'existing_workflow','status'=>'active']);
        return ['recognized'=>true,'kind'=>'workflow','actionId'=>'invoice.create','navigation'=>'customer-invoice','task'=>['id'=>(string)$active['id'],'actionId'=>'invoice.create','status'=>'active'],'workflowContext'=>['customerId'=>$customer['id'],'customerName'=>$customer['name'],'line'=>['description'=>$details['description'],'quantity'=>1,'unitPriceCents'=>$details['amountCents']]],'message'=>'The existing Customer Invoice workflow is open with the known details prepared. Review dates, tax and any remaining fields before saving or issuing.'];
    }
    if($actionId==='bill.create'){
        $vendor=$collected['vendor']??null;
        if(in_array('vendor',$missing,true)){
            if($explicit&&($explicit['actionId']??'')==='bill.create')return tegh_needs_input_response(['id'=>(string)$active['id'],'actionId'=>$actionId,'status'=>'waiting_input'],'bill.create','Which vendor should this vendor invoice be for?');
            $resolved=tegh_resolve_party_reference($company,'vendor',$q);
            if($resolved['status']!=='resolved'){
                $out=tegh_needs_input_response(['id'=>(string)$active['id'],'actionId'=>$actionId,'status'=>'waiting_input'],'bill.create',$resolved['status']==='ambiguous'?'More than one vendor matches. Which vendor should I use?':'I could not find that active vendor. Which vendor should this invoice be for?');
                if($resolved['candidates'])$out['candidates']=$resolved['candidates'];return $out;
            }
            $vendor=$resolved['party'];$collected['vendor']=$vendor;$missing=array_values(array_diff($missing,['vendor']));
            tegh_agent_task_update((string)$active['id'],$user,$company,['collected_json'=>tegh_json($collected),'missing_json'=>tegh_json($missing),'workflow_state'=>'collecting_bill']);
            return tegh_needs_input_response(['id'=>(string)$active['id'],'actionId'=>$actionId,'status'=>'waiting_input'],'bill.create',"I’ll prepare the vendor invoice for {$vendor['name']}. What is the amount and what was purchased?",'bills',['mode'=>'new','vendorId'=>$vendor['id'],'vendorName'=>$vendor['name']]);
        }
        $details=tegh_invoice_detail_from_text($q);$existingDetails=is_array($collected['billDetails']??null)?$collected['billDetails']:[];
        if($details['amountCents']===null && array_key_exists('amountCents',$existingDetails))$details['amountCents']=$existingDetails['amountCents'];
        if($details['description']==='' && !empty($existingDetails['description']))$details['description']=$existingDetails['description'];
        if($details['amountCents']===null)return tegh_needs_input_response(['id'=>(string)$active['id'],'actionId'=>$actionId,'status'=>'waiting_input'],'bill.create',"What is the vendor invoice amount for {$vendor['name']}?",'bills',['mode'=>'new','vendorId'=>$vendor['id'],'vendorName'=>$vendor['name']]);
        if($details['description']==='')return tegh_needs_input_response(['id'=>(string)$active['id'],'actionId'=>$actionId,'status'=>'waiting_input'],'bill.create',"What was purchased from {$vendor['name']}?",'bills',['mode'=>'new','vendorId'=>$vendor['id'],'vendorName'=>$vendor['name'],'amountCents'=>$details['amountCents']]);
        $collected['billDetails']=$details;$missing=array_values(array_diff($missing,['billDetails']));
        tegh_agent_task_update((string)$active['id'],$user,$company,['collected_json'=>tegh_json($collected),'missing_json'=>tegh_json($missing),'workflow_state'=>'existing_workflow','status'=>'active']);
        return ['recognized'=>true,'kind'=>'workflow','actionId'=>'bill.create','navigation'=>'bills','task'=>['id'=>(string)$active['id'],'actionId'=>'bill.create','status'=>'active'],'workflowContext'=>['mode'=>'new','vendorId'=>$vendor['id'],'vendorName'=>$vendor['name'],'amountCents'=>$details['amountCents'],'memo'=>$details['description']],'message'=>'The existing Vendor Invoice workflow is open with the known details prepared. Review invoice number, date, account and tax before saving or posting.'];
    }
    return null;
}
