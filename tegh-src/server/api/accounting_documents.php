<?php
declare(strict_types=1);

// Stage B: Customers, invoices, expenses and attachments. Moved unchanged from accounting.php, which loads this file.

/** @return array<string,mixed> */
function customer_record_values(array $company, array $input): array
{
    if (function_exists('tegh_india_party_input')) $input = tegh_india_party_input($company, $input); // IN-7a
    $name = clean_text($input['name'] ?? '', 'Customer name', 160);
    $contactName = optional_text($input['contactName'] ?? null, 160);
    $emailRaw = trim((string)($input['email'] ?? ''));
    $email = $emailRaw !== '' ? safe_email($emailRaw) : null;
    $phone = optional_text($input['phone'] ?? null, 60);
    // R141: country plus province/state. Canadian customers need a province or
    // territory (it decides the GST/HST rate); elsewhere the state is optional.
    $address = tegh_structured_address($input, 'billingAddress');
    tegh_regions_ready();
    $location = tegh_location($input['country'] ?? 'Canada', $input['province'] ?? '', true, 'Customer province or state');
    $province = $location['province'];
    $address['country'] = $location['country'];
    $termsDays = tegh_terms_days($input['paymentTerms'] ?? ($input['defaultTermsDays'] ?? 30), $input['customTermsDays'] ?? null, 30);
    $notes = optional_text($input['notes'] ?? null, 2000);
    $status = tegh_party_status($input['status'] ?? 'active', 'Customer status');
    $holdRemarks = optional_text($input['holdRemarks'] ?? null, 1000);
    if ($status === 'on_hold' && $holdRemarks === null) fail('Enter Hold Remarks before placing the customer on hold.',422,'hold_remarks_required');
    $openingBalanceCents = tegh_signed_opening_balance_cents($input['openingBalanceCents'] ?? 0);
    $openingBalanceDate = trim((string)($input['openingBalanceDate'] ?? ''));
    if ($openingBalanceCents !== 0) {
        if ($openingBalanceDate === '') fail('Enter an Opening Balance Date for a non-zero customer opening balance.');
        $openingBalanceDate = safe_date($openingBalanceDate,'Opening balance date');
    } else $openingBalanceDate = null;
    return [
        'name'=>$name,'contactName'=>$contactName,'email'=>$email,'phone'=>$phone,'province'=>$province,
        'billingAddress'=>$address['displayAddress'],'addressLine1'=>$address['addressLine1'],'addressLine2'=>$address['addressLine2'],
        'city'=>$address['city'],'postalCode'=>$address['postalCode'],'country'=>$address['country'],
        'termsDays'=>$termsDays,'notes'=>$notes,'status'=>$status,'holdRemarks'=>$holdRemarks,
        'openingBalanceCents'=>$openingBalanceCents,'openingBalanceDate'=>$openingBalanceDate,
    ];
}

/** Shared customer-create service used by the manual UI, imports and Ask Tegh. */
function create_customer_record(array $user, array $company, array $input, string $source = 'manual'): array
{
    require_company_permission($company, 'customers.write');
    $companyId = (string)$company['id'];
    if (function_exists('tegh_india_party_input')) $input = tegh_india_party_input($company, $input); // IN-7a (before the transaction: first-use table)
    $values = customer_record_values($company, $input);
    $dupe=db()->prepare('SELECT id FROM customers WHERE company_id=? AND name=? LIMIT 1');$dupe->execute([$companyId,$values['name']]);
    if($dupe->fetchColumn()!==false)fail('A customer with that name already exists in this company.',409,'duplicate_customer');
    $id = new_id('customer');
    $ownsTransaction=!db()->inTransaction();if($ownsTransaction)db()->beginTransaction();
    try {
        $active=$values['status']==='inactive'?0:1;
        db()->prepare('INSERT INTO customers (id,company_id,name,contact_name,email,phone,billing_address,address_line1,address_line2,city,province,postal_code,country,default_terms_days,notes,status,hold_remarks,hold_at,hold_by,active) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
            ->execute([$id,$companyId,$values['name'],$values['contactName'],$values['email'],$values['phone'],$values['billingAddress'],$values['addressLine1'],$values['addressLine2'],$values['city'],$values['province'],$values['postalCode'],$values['country'],$values['termsDays'],$values['notes'],$values['status'],$values['holdRemarks'],$values['status']==='on_hold'?gmdate('Y-m-d H:i:s'):null,$values['status']==='on_hold'?$user['id']:null,$active]);
        $opening=null;
        if($values['openingBalanceCents']!==0)$opening=post_party_opening_balance($user,$company,'customer',$id,$values['name'],$values['openingBalanceCents'],(string)$values['openingBalanceDate'],$source);
        audit_event($user,$companyId,'customer.created','customer',$id,[
            'name'=>$values['name'],'contactName'=>$values['contactName'],'status'=>$values['status'],'defaultTermsDays'=>$values['termsDays'],
            'openingBalanceCents'=>$values['openingBalanceCents'],'initiatedVia'=>$source==='ask_tegh'?'Ask Tegh':($source==='import'?'Data Import':'Manual UI'),
        ]);
        if (function_exists('tegh_india_party_address_save')) tegh_india_party_address_save($companyId, 'customer', $id, $input); // IN-7a
        if($values['status']==='on_hold')audit_event($user,$companyId,'customer.hold_placed','customer',$id,['previousStatus'=>'new','remarks'=>$values['holdRemarks']]);
        if($ownsTransaction)db()->commit();
    } catch(Throwable $e) { if($ownsTransaction&&db()->inTransaction())db()->rollBack(); throw $e; }
    return ['id'=>$id,'name'=>$values['name'],'province'=>$values['province'],'status'=>$values['status'],'defaultTermsDays'=>$values['termsDays'],'openingBalance'=>$opening];
}

function handle_customers(): never
{
    // R224 V-22: a light customer list (the ledger picker needed the whole workspace, 6 MB on a large company).
    // Same visibility as the workspace list: without customers.view only id and name.
    if (request_method() === 'GET') {
        $user = require_user(); $company = require_company($user); $full = company_role_can((string)($company['role'] ?? ''), 'customers.view');
        $stmt = db()->prepare("SELECT id,name,email,status FROM customers WHERE company_id=? ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'on_hold' THEN 1 ELSE 2 END,name");
        $stmt->execute([(string)$company['id']]);
        json_response(['customers' => array_map(static fn(array $r): array => $full ? ['id' => (string)$r['id'], 'name' => (string)$r['name'], 'email' => $r['email'] !== null ? (string)$r['email'] : null, 'status' => (string)$r['status']] : ['id' => (string)$r['id'], 'name' => (string)$r['name']], $stmt->fetchAll())]);
    }
    require_method('POST', 'PUT', 'DELETE');
    require_csrf();
    $user = require_user();
    $company = require_company($user);
    require_company_permission($company,'customers.write');
    $companyId = (string)$company['id'];
    $input = request_json();
    if (request_method() === 'DELETE') {
        $id = clean_text($input['customerId'] ?? '', 'Customer', 64);
        $stmt = db()->prepare('SELECT name FROM customers WHERE id = ? AND company_id = ?');
        $stmt->execute([$id, $companyId]);$customer=$stmt->fetch();
        if (!$customer) fail('Customer not found.',404,'customer_not_found');
        $used=db()->prepare('SELECT (SELECT COUNT(*) FROM invoices WHERE customer_id=? AND company_id=?)+(SELECT COUNT(*) FROM party_opening_balances WHERE party_type=\'customer\' AND party_id=? AND company_id=?)');
        $used->execute([$id,$companyId,$id,$companyId]);
        if((int)$used->fetchColumn()>0){
            db()->prepare("UPDATE customers SET active=0,status='inactive' WHERE id=? AND company_id=?")->execute([$id,$companyId]);$result='archived';
        }else{db()->prepare('DELETE FROM customers WHERE id=? AND company_id=?')->execute([$id,$companyId]);$result='deleted';}
        audit_event($user,$companyId,'customer.'.$result,'customer',$id,['name'=>(string)$customer['name']]);
        json_response(['customer'=>['id'=>$id,'status'=>$result]]);
    }
    if(request_method()==='POST'){
        $customer=create_customer_record($user,$company,$input);
        json_response(['customer'=>$customer],201);
    }
    if (function_exists('tegh_india_party_input')) $input = tegh_india_party_input($company, $input); // IN-7a
    $values=customer_record_values($company,$input);
    $id=clean_text($input['customerId']??'','Customer',64);
    $existingStmt=db()->prepare('SELECT * FROM customers WHERE id=? AND company_id=? LIMIT 1');$existingStmt->execute([$id,$companyId]);$existing=$existingStmt->fetch();
    if(!$existing)fail('Customer not found.',404,'customer_not_found');
    $used=db()->prepare('SELECT COUNT(*) FROM invoices WHERE customer_id=? AND company_id=?');$used->execute([$id,$companyId]);$locked=(int)$used->fetchColumn()>0;
    if($locked && ((string)$existing['name']!==$values['name'] || strtoupper((string)$existing['province'])!==(string)$values['province'])){
        fail('Customer name and province are locked after invoice use. Contact details, terms, notes and hold status can still be updated.',409,'customer_legal_fields_locked');
    }
    if($values['openingBalanceCents']!==0 && !party_opening_balance_row($companyId,'customer',$id)){
        fail('Opening balance can only be recorded when the customer is first created or through Data Import. Use an adjusting entry for later corrections.',409,'opening_balance_edit_blocked');
    }
    db()->beginTransaction();
    try{
        $active=$values['status']==='inactive'?0:1;
        db()->prepare('UPDATE customers SET name=?,contact_name=?,email=?,phone=?,billing_address=?,address_line1=?,address_line2=?,city=?,province=?,postal_code=?,country=?,default_terms_days=?,notes=?,active=? WHERE id=? AND company_id=?')
          ->execute([$locked?(string)$existing['name']:$values['name'],$values['contactName'],$values['email'],$values['phone'],$values['billingAddress'],$values['addressLine1'],$values['addressLine2'],$values['city'],$locked?(string)$existing['province']:$values['province'],$values['postalCode'],$values['country'],$values['termsDays'],$values['notes'],$active,$id,$companyId]);
        $oldStatus=(string)($existing['status']??'active');
        if($values['status']==='on_hold'){
            if($oldStatus!=='on_hold'||trim((string)$existing['hold_remarks'])!==trim((string)$values['holdRemarks']))tegh_customer_hold_state($user,$company,$id,'on_hold',$values['holdRemarks']);
        }elseif($values['status']==='active'){
            if($oldStatus==='on_hold')tegh_customer_hold_state($user,$company,$id,'active',null,$input['releaseRemarks']??null);
            else db()->prepare("UPDATE customers SET status='active',active=1 WHERE id=? AND company_id=?")->execute([$id,$companyId]);
        }else tegh_customer_hold_state($user,$company,$id,'inactive',null);
        if (function_exists('tegh_india_party_address_save')) tegh_india_party_address_save($companyId, 'customer', $id, $input); // IN-7a
        audit_event($user,$companyId,'customer.updated','customer',$id,['name'=>$locked?(string)$existing['name']:$values['name'],'status'=>$values['status'],'defaultTermsDays'=>$values['termsDays']]);
        db()->commit();
    }catch(Throwable $e){if(db()->inTransaction())db()->rollBack();throw $e;}
    json_response(['customer'=>['id'=>$id,'status'=>$values['status']]],200);
}

function invoice_record_tax_split(string $companyId, string $invoiceId, int $tax, int $pst = 0): void
{
    if (!schema_column_exists('invoices', 'gst_hst_cents') || !schema_column_exists('invoices', 'pst_cents') || !schema_column_exists('invoices', 'tax_entry_mode')) return;
    $tax = max(0, $tax); $pst = max(0, min($pst, $tax));
    db()->prepare("UPDATE invoices SET gst_hst_cents=?, pst_cents=?, tax_entry_mode=? WHERE company_id=? AND id=?")
        ->execute([$tax - $pst, $pst, $tax > 0 ? 'exclusive' : 'none', $companyId, $invoiceId]);
}

/** R137: tax component rows saved with an invoice, or null for invoices made under the legacy rules. */
function invoice_saved_tax_rows(string $companyId, string $invoiceId): ?array
{
    if (!function_exists('document_tax_rows_get')) return null;
    $rows = document_tax_rows_get($companyId, 'invoice', $invoiceId);
    return $rows ?: null;
}

/** Journal lines recognising a portion of an invoice's tax (cash basis / partial receipts). */
function invoice_tax_recognition_lines(string $companyId, array $invoice, int $taxPortion): array
{
    if ($taxPortion <= 0) return [];
    $rows = invoice_saved_tax_rows($companyId, (string)$invoice['id']);
    if ($rows) return tax_rows_sales_lines($companyId, tax_rows_portion($rows, $taxPortion));
    [$gst, $pst] = invoice_tax_parts($invoice, $taxPortion);
    return invoice_tax_credit_lines($companyId, $gst, $pst);
}

/** Split a tax amount taken from an invoice in the invoice's own GST/HST : PST proportion. */
function invoice_tax_parts(array $invoice, int $taxPortion): array
{
    $tax = (int)($invoice['tax_cents'] ?? 0); $pst = (int)($invoice['pst_cents'] ?? 0);
    if ($taxPortion <= 0 || $tax <= 0 || $pst <= 0) return [max(0, $taxPortion), 0];
    $pstPart = (int)round($taxPortion * min($pst, $tax) / $tax);
    return [$taxPortion - $pstPart, $pstPart];
}

/** Credit lines for sales tax collected: GST/HST to 2100, PST to 2110. */
function invoice_tax_credit_lines(string $companyId, int $gstHst, int $pst): array
{
    $lines = [];
    if ($gstHst > 0) $lines[] = ['accountId' => account_by_code($companyId, '2100'), 'debitCents' => 0, 'creditCents' => $gstHst, 'memo' => 'GST/HST collected'];
    if ($pst > 0) $lines[] = ['accountId' => account_by_code($companyId, '2110'), 'debitCents' => 0, 'creditCents' => $pst, 'memo' => 'PST collected'];
    return $lines;
}

function invoice_posting_lines(string $companyId, int $subtotal, int $tax, int $total, ?array $calculatedLines = null, ?string $invoiceId = null, int $pst = 0, ?array $taxRows = null): array
{
    $revenue=[];
    if($calculatedLines!==null){
        foreach($calculatedLines as $line){$account=(string)($line['incomeAccountId']??'');if($account==='')$account=account_by_code($companyId,'4000');$revenue[$account]=($revenue[$account]??0)+(int)$line['amountCents'];}
    }elseif($invoiceId!==null&&schema_column_exists('invoice_lines','income_account_id')){
        $q=db()->prepare('SELECT COALESCE(il.income_account_id,?) AS account_id,SUM(il.amount_cents) amount_cents FROM invoice_lines il WHERE il.invoice_id=? GROUP BY COALESCE(il.income_account_id,?)');$default=account_by_code($companyId,'4000');$q->execute([$default,$invoiceId,$default]);foreach($q->fetchAll() as $r)$revenue[(string)$r['account_id']]=(int)$r['amount_cents'];
    }
    if(!$revenue)$revenue=[account_by_code($companyId,'4000')=>$subtotal];
    $lines=[['accountId'=>account_by_code($companyId,'1200'),'debitCents'=>$total,'creditCents'=>0]];
    foreach($revenue as $account=>$amount)if($amount>0)$lines[]=['accountId'=>$account,'debitCents'=>0,'creditCents'=>$amount];
    if($taxRows!==null&&function_exists('tax_rows_sales_lines')){
        // R137: each tax component posts to its own GL account.
        if(array_sum(array_map(static fn(array $r):int=>(int)$r['taxCents'],$taxRows))!==$tax)throw new RuntimeException('Invoice tax components do not add up to the invoice tax.');
        foreach(tax_rows_sales_lines($companyId,$taxRows) as $line)$lines[]=$line;
        return $lines;
    }
    $pst=max(0,min($pst,$tax));
    foreach(invoice_tax_credit_lines($companyId,$tax-$pst,$pst) as $line)$lines[]=$line;
    return $lines;
}

/** @param array<int,string> $lineDescriptions */
function invoice_posting_description(string $customerName, string $number, string $issueDate, array $lineDescriptions): string
{
    $summary = implode(', ', array_slice(array_values(array_filter(array_map('trim', $lineDescriptions))), 0, 3));
    if ($summary === '') $summary = 'Products or services';
    return mb_substr('Customer ' . $customerName . ' · Invoice ' . $number . ' · ' . $issueDate . ' · ' . $summary, 0, 500);
}

function prepare_invoice_record_r20(array $user,array $company,array $input,?string $excludeInvoiceId=null): array
{
    require_company_permission($company,'invoices.write');
    $companyId=(string)$company['id'];
$customerId = clean_text($input['customerId'] ?? '', 'Customer', 64);
$stmt = db()->prepare('SELECT id, name, email, phone, billing_address, province, country FROM customers WHERE id = ? AND company_id = ? AND active = 1');
$stmt->execute([$customerId, $companyId]);
$customer = $stmt->fetch();
if (!$customer) fail('Choose a valid customer.');
$issueDate = safe_date($input['issueDate'] ?? '', 'Invoice date'); if (function_exists('tegh_tax_set_as_of')) tegh_tax_set_as_of($issueDate); // Stage 5: tax rates of the document date
assert_customer_invoice_on_or_after_books_start($company,$issueDate);
$dueDate = safe_date($input['dueDate'] ?? '', 'Due date');
if ($dueDate < $issueDate) fail('Due date cannot be before the invoice date.');
$issue = !empty($input['issue']);
if ($issue) {
    assert_customer_may_issue_invoice($companyId,$customerId);
    assert_not_future_date($issueDate, 'Invoice date');
}
$currency = safe_currency_code($input['currency'] ?? $company['currency'], 'Invoice currency');
$currencyRow = company_currency($companyId, $currency);
if (!$currencyRow) fail('Add that currency to the company before using it on an invoice.');
$exchangeRateMicros = tegh_r181_document_rate($company, $currency, $issueDate, $input['exchangeRateMicros'] ?? null, $currencyRow, $input, 'invoice');
$supplyProvince = (string)($customer['province'] ?: $company['province']);
// R135: PST/QST is charged on taxable lines when the company is registered for
// it and the sale is in the company's own province. A line may switch it off
// (for example a PST-exempt service) or on explicitly.
$pstRateCompany = (bool)($company['pst_registered'] ?? false) ? company_pst_rate_mpct($company) : 0;
$pstDefault = $pstRateCompany > 0 && strtoupper($supplyProvince) === strtoupper((string)$company['province']);
$sourceLines = $input['lines'] ?? [[
    'description' => $input['description'] ?? '',
    'quantity' => $input['quantity'] ?? 0,
    'unitPriceCents' => $input['unitPriceCents'] ?? 0,
    'taxable' => !empty($input['taxable']),
]];
if (!is_array($sourceLines) || count($sourceLines) < 1 || count($sourceLines) > 100) {
    fail('An invoice must contain between 1 and 100 lines.');
}
$calculatedLines = [];
$taxOverrides = [];
$taxRows = [];
$codesMode = function_exists('tax_setup_mode') && tax_setup_mode($company) === 'codes';
$regionCode = $codesMode ? tax_code_auto_region($company, $companyId, $supplyProvince, $customer) : null;
$indiaGst = $codesMode && function_exists('in3_sales_context') ? in3_sales_context($company, $input, $customer, $issueDate, $excludeInvoiceId) : null; // IN-3
$foreignSubtotal = 0;
$foreignTax = 0;
$foreignPst = 0;
$subtotal = 0;
$tax = 0;
$pst = 0;
foreach (array_values($sourceLines) as $index => $line) {
    if (!is_array($line)) fail('An invoice line is invalid.');
    $description = clean_text($line['description'] ?? '', 'Line description', 500);
    $productServiceId=trim((string)($line['productServiceId']??''));
    $incomeAccountId=trim((string)($line['incomeAccountId']??''));if($incomeAccountId==='')$incomeAccountId=null;
    if($incomeAccountId!==null){
        $incomeAccount=company_account($companyId,$incomeAccountId);
        if(!$incomeAccount||(string)$incomeAccount['account_type']!=='income'||(bool)$incomeAccount['is_control'])fail('Choose a valid active non-control income GL account.');
    }
    if($productServiceId!==''){
        $itemStmt=db()->prepare("SELECT id,description,name,unit_price_cents,taxable,income_account_id FROM products_services WHERE id=? AND company_id=? AND active=1 LIMIT 1");$itemStmt->execute([$productServiceId,$companyId]);$item=$itemStmt->fetch();if(!$item)fail('A selected product or service is unavailable.');
        if(trim((string)($line['description']??''))==='')$description=(string)($item['description']?:$item['name']);
        if($incomeAccountId===null)$incomeAccountId=$item['income_account_id']!==null?(string)$item['income_account_id']:account_by_code($companyId,'4000');
        if(!isset($line['unitPriceCents']))$line['unitPriceCents']=(int)$item['unit_price_cents'];
        if(!array_key_exists('taxable',$line))$line['taxable']=(bool)$item['taxable'];
    }
    $quantityRaw = $line['quantity'] ?? 0;
    if (!is_numeric($quantityRaw)) fail('Line quantity must be numeric.');
    $quantity = (float)$quantityRaw;
    if (!is_finite($quantity)) fail('Line quantity is invalid.');
    $quantityMilli = (int)round($quantity * 1000);
    $foreignUnitPrice = safe_cents($line['unitPriceCents'] ?? 0, 'Line rate');
    if ($quantityMilli <= 0 || $quantityMilli > 1_000_000 || $foreignUnitPrice <= 0) fail('A line quantity or rate is invalid.');
    $foreignAmount = (int)round(($quantityMilli * $foreignUnitPrice) / 1000);
    if ($foreignAmount <= 0) fail('Each invoice line must have a positive amount.');
    if ($codesMode) {
        // R137: the line's tax code decides every tax and where it posts.
        $lineCode = null;
        if (array_key_exists('taxCodeId', $line) && $line['taxCodeId'] !== null) {
            $wanted = trim((string)$line['taxCodeId']);
            if ($wanted !== '') { $lineCode = tax_code_get($companyId, $wanted); if (!$lineCode) fail('A selected tax code is no longer active. Choose another under Tax code.', 422, 'tax_code_unavailable'); }
        } elseif (!empty($line['taxable'])) $lineCode = $regionCode;
        if ($indiaGst !== null) $lineCode = in3_line_code($company, $indiaGst, $lineCode, ($line['taxCodeId'] ?? null) !== null, $productServiceId); // IN-3
        if ($lineCode) foreach ($lineCode['components'] as $comp) if ((int)$comp['rateMpct'] > 0 && empty($comp['salesAccountId'])) fail('Tax code ' . $lineCode['code'] . ' has no sales GL account for ' . $comp['name'] . '. Set it under Settings → Tax Codes.', 409, 'tax_code_sales_account_missing');
        $calc = $lineCode ? tax_code_compute($lineCode, $foreignAmount, 'exclusive') : ['tax' => 0, 'parts' => []];
        $foreignLineTax = (int)$calc['tax'];
        $baseAmount = convert_to_base_cents($foreignAmount, $exchangeRateMicros);
        $baseLineTax = convert_to_base_cents($foreignAmount + $foreignLineTax, $exchangeRateMicros) - $baseAmount;
        $baseParts = $lineCode ? tax_allocate($baseLineTax, $calc['parts']) : [];
        if ($lineCode) tax_rows_add($taxRows, $lineCode, $calc['parts'], $baseParts, $baseAmount, 'sales');
        $calculatedLines[] = [
            'description' => $description, 'quantityMilli' => $quantityMilli,
            'foreignUnitPriceCents' => $foreignUnitPrice, 'foreignAmountCents' => $foreignAmount,
            'foreignTaxCents' => $foreignLineTax, 'unitPriceCents' => convert_to_base_cents($foreignUnitPrice, $exchangeRateMicros),
            'amountCents' => $baseAmount, 'taxCents' => $baseLineTax, 'taxRateBps' => $lineCode ? (int)round($lineCode['totalRateMpct'] / 10) : 0,
            'taxCodeId' => $lineCode['id'] ?? null, 'taxCode' => $lineCode['code'] ?? null,
            'sortOrder' => $index, 'productServiceId' => $productServiceId !== '' ? $productServiceId : null,
            'incomeAccountId' => $incomeAccountId,
        ];
        $foreignSubtotal += $foreignAmount; $foreignTax += $foreignLineTax; $subtotal += $baseAmount; $tax += $baseLineTax;
        continue;
    }
    $taxRate = 0;
    if (!empty($line['taxable']) && (bool)$company['tax_registered']) {
        $provinceRate = province_rate_bps($supplyProvince);
        $taxRate = $provinceRate;
        if (array_key_exists('taxRateBps', $line) && $line['taxRateBps'] !== null && $line['taxRateBps'] !== '') {
            $override = filter_var($line['taxRateBps'], FILTER_VALIDATE_INT);
            if ($override === false || $override < 0 || $override > 3000) fail('Line sales tax rate must be between 0% and 30%.');
            $taxRate = (int)$override;
            if($taxRate!==$provinceRate){
                $overrideReason=trim((string)($line['taxOverrideReason']??$input['taxOverrideReason']??''));
                if(mb_strlen($overrideReason)<12)fail('A sales-tax rate that differs from the province of supply requires an override reason of at least 12 characters.',422,'invoice_tax_override_reason_required');
                $taxOverrides[]=['line'=>$index,'provinceOfSupply'=>$supplyProvince,'expectedRateBps'=>$provinceRate,'appliedRateBps'=>$taxRate,'reason'=>mb_substr($overrideReason,0,500)];
            }
        }
    }
    $pstRate = 0;
    if (!empty($line['taxable'])) {
        $pstRequested = array_key_exists('pst', $line) && $line['pst'] !== null && $line['pst'] !== '' ? filter_var($line['pst'], FILTER_VALIDATE_BOOL, FILTER_NULL_ON_FAILURE) : $pstDefault;
        if ($pstRequested === null) fail('Line PST choice is invalid.', 422, 'invoice_pst_invalid');
        if ($pstRequested && $pstRateCompany <= 0) fail('PST is not enabled in this company tax setup. Turn it on under Company Details first.', 409, 'pst_not_configured');
        $pstRate = $pstRequested ? $pstRateCompany : 0;
    }
    $foreignLineGst = (int)round(($foreignAmount * $taxRate) / 10000);
    $foreignLinePst = (int)round(($foreignAmount * $pstRate) / 100000); // $pstRate in thousandths of a percent
    $foreignLineTax = $foreignLineGst + $foreignLinePst;
    $baseAmount = convert_to_base_cents($foreignAmount, $exchangeRateMicros);
    $baseLineTotal = convert_to_base_cents($foreignAmount + $foreignLineTax, $exchangeRateMicros);
    $baseLineTax = $baseLineTotal - $baseAmount;
    $baseLinePst = min($baseLineTax, convert_to_base_cents($foreignLinePst, $exchangeRateMicros));
    $calculatedLines[] = [
        'description' => $description, 'quantityMilli' => $quantityMilli,
        'foreignUnitPriceCents' => $foreignUnitPrice, 'foreignAmountCents' => $foreignAmount,
        'foreignTaxCents' => $foreignLineTax, 'unitPriceCents' => convert_to_base_cents($foreignUnitPrice, $exchangeRateMicros),
        'amountCents' => $baseAmount, 'taxCents' => $baseLineTax, 'taxRateBps' => $taxRate + (int)round($pstRate / 10),
        'gstHstRateBps' => $taxRate, 'pstRateMpct' => $pstRate, 'gstHstCents' => $baseLineTax - $baseLinePst, 'pstCents' => $baseLinePst,
        'foreignGstHstCents' => $foreignLineGst, 'foreignPstCents' => $foreignLinePst,
        'sortOrder' => $index, 'productServiceId' => $productServiceId !== '' ? $productServiceId : null,
        'incomeAccountId' => $incomeAccountId,
    ];
    $foreignSubtotal += $foreignAmount;
    $foreignTax += $foreignLineTax;
    $foreignPst += $foreignLinePst;
    $subtotal += $baseAmount;
    $tax += $baseLineTax;
    $pst += $baseLinePst;
}
if ($codesMode) { $taxRows = array_values($taxRows); [, $pst] = tax_rows_buckets($companyId, $taxRows); $foreignPst = 0; }
$foreignTotal = $foreignSubtotal + $foreignTax;
if (function_exists('tegh_r219_require_whole_units')) tegh_r219_require_whole_units($currency, array_merge([$foreignSubtotal, $foreignTax, $foreignTotal], array_column($calculatedLines, 'foreignAmountCents'), array_column($calculatedLines, 'foreignUnitPriceCents')), 'this invoice');
$total = $subtotal + $tax;
if ($foreignTotal <= 0 || $foreignTotal > 100_000_000_000 || $total > 100_000_000_000) {
    fail('Invoice total is outside the supported range.');
}
$templateId = optional_text($input['templateId'] ?? null, 64);
$template = invoice_template_row($companyId, $templateId);
$templateSnapshot = invoice_template_snapshot($template, $company);
$customerSnapshot = invoice_customer_snapshot($customer);
$purchaseOrder = optional_text($input['purchaseOrder'] ?? null, 80);
$importReference = optional_text($input['importReference'] ?? null, 120);
if($importReference!==null){
    $dup=db()->prepare('SELECT 1 FROM invoices WHERE company_id=? AND import_reference=? AND id<>? LIMIT 1');$dup->execute([$companyId,$importReference,$excludeInvoiceId??'']);
    if($dup->fetchColumn())fail('That customer invoice import reference has already been used.',409,'duplicate_invoice_import_reference');
}
return compact('companyId','customerId','customer','issueDate','indiaGst','dueDate','issue','currency','exchangeRateMicros','calculatedLines','taxOverrides','taxRows','codesMode','foreignSubtotal','foreignTax','foreignPst','subtotal','tax','pst','foreignTotal','total','templateId','template','templateSnapshot','customerSnapshot','purchaseOrder','importReference');
}

function create_invoice_record(array $user,array $company,array $input,string $source='manual'): array
{
    // Shared, fixed-key validation preserves creation and edit calculations.
    extract(prepare_invoice_record_r20($user,$company,$input),EXTR_SKIP);
$id = new_id('invoice');
$status = $issue ? 'sent' : 'draft';
$isRecurring = !empty($input['isRecurring']);
if ($issue) assert_period_open($companyId, $issueDate);

// A validated import preserves the supplied external invoice number. Manual
// invoices continue to use Tegh's protected sequence allocator.
$importNumber=$source==='import'?optional_text($input['number']??null,60):null;
if($importNumber!==null){$number=$importNumber;$dupNumber=db()->prepare('SELECT 1 FROM invoices WHERE company_id=? AND number=? LIMIT 1');$dupNumber->execute([$companyId,$number]);if($dupNumber->fetchColumn())fail('That customer invoice number already exists.',409,'duplicate_invoice_number');}
else $number = reserve_invoice_number($companyId);

db_transaction_retry(function () use (
    $user, $companyId, $company, $issue, $issueDate, $id, $number,
    $subtotal, $tax, $total, $customerId, $dueDate, $status, $input,
    $currency, $exchangeRateMicros, $foreignSubtotal, $foreignTax,
    $foreignTotal, $purchaseOrder, $template, $templateSnapshot,
    $customerSnapshot, $calculatedLines, $customer, $isRecurring, $importReference, $source, $taxOverrides, $pst, $taxRows, $codesMode, $indiaGst
): void {
    if(function_exists('voucher_register_saved'))voucher_register_saved($user,$companyId,'CI','AR','invoice',$id,$issueDate,'Customer invoice '.$number,$total,null,false);
    $lineDescriptions = array_map(static fn(array $line): string => (string)$line['description'], $calculatedLines);
    $entryId = $issue && (string)$company['accounting_basis'] === 'accrual'
        ? add_journal_entry($user, $companyId, $issueDate, 'invoice', $id,
            invoice_posting_description((string)$customer['name'], $number, $issueDate, $lineDescriptions),
            invoice_posting_lines($companyId,$subtotal,$tax,$total,$calculatedLines,null,$pst,$codesMode?$taxRows:null))
        : null;
    db()->prepare('INSERT INTO invoices (id, company_id, customer_id, number, issue_date, due_date, status,
        subtotal_cents, tax_cents, total_cents, balance_cents, message, currency, exchange_rate_micros,
        foreign_subtotal_cents, foreign_tax_cents, foreign_total_cents, foreign_balance_cents,
        purchase_order, import_reference, template_id, template_snapshot_json, customer_snapshot_json, issued_journal_entry_id, is_recurring)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        ->execute([$id, $companyId, $customerId, $number, $issueDate, $dueDate, $status,
            $subtotal, $tax, $total, $total, mb_substr(trim((string)($input['message'] ?? '')), 0, 1000),
            $currency, $exchangeRateMicros, $foreignSubtotal, $foreignTax, $foreignTotal, $foreignTotal,
            $purchaseOrder, $importReference, $template['id'],
            json_encode($templateSnapshot, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
            json_encode($customerSnapshot, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
            $entryId, $isRecurring ? 1 : 0]);
    invoice_record_tax_split($companyId, $id, $tax, $pst);
    $lineStmt = db()->prepare('INSERT INTO invoice_lines
        (id,invoice_id,product_service_id,income_account_id,description,quantity_milli,unit_price_cents,tax_rate_bps,amount_cents,tax_cents,
         foreign_unit_price_cents,foreign_amount_cents,foreign_tax_cents,sort_order)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
    foreach ($calculatedLines as $line) {
        $lineStmt->execute([
            new_id('iline'),$id,$line['productServiceId'],$line['incomeAccountId'],$line['description'],$line['quantityMilli'],$line['unitPriceCents'],
            $line['taxRateBps'],$line['amountCents'],$line['taxCents'],$line['foreignUnitPriceCents'],
            $line['foreignAmountCents'],$line['foreignTaxCents'],$line['sortOrder'],
        ]);
    }
    if ($codesMode) {
        document_tax_rows_save($companyId, 'invoice', $id, $taxRows);
        if (function_exists('in3_document_save')) in3_document_save($companyId, 'invoice', $id, $indiaGst ?? null); // IN-3
        $codeStmt = db()->prepare('UPDATE invoice_lines SET tax_code_id=? WHERE invoice_id=? AND sort_order=?');
        foreach ($calculatedLines as $line) if (!empty($line['taxCodeId'])) $codeStmt->execute([$line['taxCodeId'], $id, $line['sortOrder']]);
    }
    if ($issue && function_exists('voucher_mark_posted')) voucher_mark_posted($user, $companyId, 'invoice', $id, $entryId);
    audit_event($user, $companyId, $issue ? 'invoice.issued' : 'invoice.draft_created', 'invoice', $id, [
        'number' => $number, 'totalCents' => $total, 'currency' => $currency,
        'foreignTotalCents' => $foreignTotal, 'lineCount' => count($calculatedLines),
        'templateId' => (string)$template['id'], 'accountingBasis' => (string)$company['accounting_basis'],
        'isRecurring' => $isRecurring, 'initiatedVia' => $source, 'taxRateOverrides' => $taxOverrides,
    ]);
}, 5);
return [
    'id' => $id, 'number' => $number, 'status' => $status, 'totalCents' => $total,
    'currency' => $currency, 'foreignTotalCents' => $foreignTotal, 'isRecurring' => $isRecurring,
    'importReference' => $importReference,
];
}

/** V-89: the lines of some invoices of one company, keyed by invoice id (the workspace no longer carries them). */
function invoice_lines_by_invoice(string $companyId, array $invoiceIds): array
{
    $invoiceIds = array_values(array_unique(array_filter(array_map('strval', $invoiceIds), static fn(string $id): bool => $id !== '')));
    $out = [];
    foreach ($invoiceIds as $id) $out[$id] = [];
    if (!$invoiceIds) return $out;
    $marks = implode(',', array_fill(0, count($invoiceIds), '?'));
    $stmt = db()->prepare("SELECT il.* FROM invoice_lines il
        JOIN invoices i ON i.id = il.invoice_id WHERE i.company_id = ? AND il.invoice_id IN ($marks)
        ORDER BY il.invoice_id, il.sort_order, il.id");
    $stmt->execute(array_merge([$companyId], $invoiceIds));
    foreach ($stmt->fetchAll() as $row) {
        $out[(string)$row['invoice_id']][] = [
            'id' => (string)$row['id'],
            'description' => (string)$row['description'],
            'quantityMilli' => (int)$row['quantity_milli'],
            'unitPriceCents' => (int)$row['unit_price_cents'],
            'taxRateBps' => (int)$row['tax_rate_bps'],
            'amountCents' => (int)$row['amount_cents'],
            'taxCents' => (int)$row['tax_cents'],
            'foreignUnitPriceCents' => (int)$row['foreign_unit_price_cents'],
            'foreignAmountCents' => (int)$row['foreign_amount_cents'],
            'foreignTaxCents' => (int)$row['foreign_tax_cents'],
            'sortOrder' => (int)$row['sort_order'],
            'productServiceId' => $row['product_service_id'] ?? null,
            'incomeAccountId' => $row['income_account_id'] ?? null,
        ];
    }
    return $out;
}

/** V-89: GET invoices/lines?ids=a,b,c (at most 200 ids): the lines of those invoices of the current company. */
function handle_invoice_lines(): never
{
    require_method('GET');
    $user = require_user();
    $company = require_company($user);
    if (!company_role_can((string)($company['role'] ?? ''), 'invoices.view')) fail('Your role cannot view invoices.', 403, 'forbidden');
    $ids = array_values(array_filter(array_map('trim', explode(',', (string)($_GET['ids'] ?? ''))), static fn(string $id): bool => $id !== ''));
    if (!$ids) fail('Choose at least one invoice.', 422, 'invoice_ids_required');
    if (count($ids) > 200) fail('Ask for at most 200 invoices at a time.', 422, 'invoice_ids_too_many');
    foreach ($ids as $id) if (strlen($id) > 64 || !preg_match('/^[A-Za-z0-9_-]+$/', $id)) fail('Invoice id is invalid.', 422, 'invoice_id_invalid');
    json_response(['lines' => invoice_lines_by_invoice((string)$company['id'], $ids)]);
}

function handle_invoices(): never
{
    require_method('POST', 'PATCH');
    require_csrf();
    $user = require_user();
    $company = require_company($user);
    require_company_role($company, 'owner', 'bookkeeper');
    $companyId = (string)$company['id'];
    $input = request_json();
    if (request_method() === 'PATCH') {
        $action = (string)($input['action'] ?? '');
        if (!in_array($action, ['issue', 'void'], true)) fail('Invoice action is invalid.');
        $invoiceId = clean_text($input['invoiceId'] ?? '', 'Invoice', 64);
        db()->beginTransaction();
        try {
            $stmt = db()->prepare('SELECT i.*, c.name AS customer_name FROM invoices i JOIN customers c ON c.id = i.customer_id WHERE i.id = ? AND i.company_id = ? FOR UPDATE');
            $stmt->execute([$invoiceId, $companyId]);
            $invoice = $stmt->fetch();
            if (!$invoice) fail('Choose an available invoice.', 409, 'invoice_unavailable');
            if(function_exists('note_assert_invoice_action_allowed'))note_assert_invoice_action_allowed($companyId,$invoiceId,$action);
            if(function_exists('tegh_invoice_assert_not_sending_r20'))tegh_invoice_assert_not_sending_r20($companyId,$invoiceId);
            if ($action === 'issue') {
                if ((string)$invoice['status'] !== 'draft') fail('Choose an available draft invoice.', 409, 'invoice_unavailable');
                assert_customer_may_issue_invoice($companyId,(string)$invoice['customer_id']);
                assert_not_future_date((string)$invoice['issue_date'], 'Invoice date');
                assert_customer_invoice_on_or_after_books_start($company,(string)$invoice['issue_date']);
                assert_period_open($companyId, (string)$invoice['issue_date']);
                $entryId = null;
                if (!empty($invoice['is_opening_document']) || (string)$company['accounting_basis'] === 'accrual') {
                    $lineStmt = db()->prepare('SELECT description FROM invoice_lines WHERE invoice_id = ? ORDER BY sort_order, id LIMIT 3');
                    $lineStmt->execute([$invoiceId]);
                    $lineDescriptions = array_map('strval', $lineStmt->fetchAll(PDO::FETCH_COLUMN));
                    $entryId = add_journal_entry($user, $companyId, (string)$invoice['issue_date'], 'invoice', $invoiceId,
                        invoice_posting_description((string)$invoice['customer_name'], (string)$invoice['number'], (string)$invoice['issue_date'], $lineDescriptions),
                        invoice_posting_lines($companyId,(int)$invoice['subtotal_cents'],(int)$invoice['tax_cents'],(int)$invoice['total_cents'],null,$invoiceId,(int)($invoice['pst_cents']??0),invoice_saved_tax_rows($companyId,$invoiceId)));
                }
                db()->prepare("UPDATE invoices SET status = 'sent', issued_journal_entry_id = ? WHERE id = ? AND status = 'draft'")->execute([$entryId, $invoiceId]);
                if ($entryId === null && function_exists('tegh_r216_process_doc')) tegh_r216_process_doc($user, $companyId, 'invoice', $invoiceId); // cash-basis drafts have no journal hook
                if (function_exists('voucher_mark_posted')) voucher_mark_posted($user, $companyId, 'invoice', $invoiceId, $entryId);
                audit_event($user, $companyId, 'invoice.issued', 'invoice', $invoiceId, [
                    'number' => $invoice['number'], 'totalCents' => (int)$invoice['total_cents'],
                    'accountingBasis' => (string)$company['accounting_basis'],
                ]);
                $responseStatus = 'sent';
            } else {
                if (!in_array((string)$invoice['status'], ['draft', 'sent'], true)) {
                    fail('Only an unpaid draft or issued invoice can be voided.', 409, 'invoice_void_unavailable');
                }
                if(function_exists('void_assert_cycle_limit'))void_assert_cycle_limit($companyId,'invoice',$invoiceId);
                if((int)$invoice['total_cents']>company_materiality_threshold_cents($companyId)){
                    fail('This material invoice requires a second Company Owner. Use the Transaction Void review to submit and approve it.',409,'material_void_requires_dual_control');
                }
                if ((int)$invoice['balance_cents'] !== (int)$invoice['total_cents']
                    || (int)$invoice['foreign_balance_cents'] !== (int)$invoice['foreign_total_cents']) {
                    fail('An invoice with a payment cannot be voided. Reverse or reallocate the payment first.', 409, 'invoice_has_payments');
                }
                $reversalEntryId = null;
                if ((string)$invoice['status'] === 'sent' && function_exists('tegh_r217_linked') && tegh_r217_linked($companyId, 'invoice', $invoiceId)) fail('Use Transaction Void for an issued invoice linked to an order so its stock and order clearings are also reversed.', 409, 'order_void_route_required');
                if ((string)$invoice['status'] === 'draft' && function_exists('tegh_r216_on_void')) tegh_r216_on_void($user, $companyId, 'invoice', $invoiceId, 'remove', canadian_today());
                if ((string)$invoice['status'] === 'sent') {
                    require_company_role($company, 'owner');
                    $voidDate = safe_date($input['voidDate'] ?? canadian_today(), 'Void date');
                    assert_not_future_date($voidDate, 'Void date');
                    if ($voidDate < (string)$invoice['issue_date']) fail('Void date cannot precede the invoice date.');
                    if (!empty($invoice['is_opening_document'])) {
                        $reversalEntryId=$invoice['issued_journal_entry_id']!==null
                            ?add_reversing_journal_entry($user,$companyId,(string)$invoice['issued_journal_entry_id'],$voidDate,'invoice_void',$invoiceId,'Void invoice '.(string)$invoice['number'])
                            :add_opening_document_void_journal($user,$companyId,'invoice',$invoice,$voidDate);
                    } elseif ((string)$company['accounting_basis'] === 'accrual') {
                        if ($invoice['issued_journal_entry_id'] === null) throw new RuntimeException('The issued invoice journal is missing.');
                        $reversalEntryId=add_reversing_journal_entry($user,$companyId,(string)$invoice['issued_journal_entry_id'],$voidDate,'invoice_void',$invoiceId,'Void invoice '.(string)$invoice['number']);
                    }
                }
                db()->prepare("UPDATE invoices SET status = 'void', balance_cents = 0, foreign_balance_cents = 0 WHERE id = ? AND status IN ('draft','sent')")
                    ->execute([$invoiceId]);
                if (function_exists('voucher_mark_void')) voucher_mark_void($user, $companyId, 'invoice', $invoiceId);
                audit_event($user, $companyId, 'invoice.voided', 'invoice', $invoiceId, [
                    'number' => (string)$invoice['number'], 'previousStatus' => (string)$invoice['status'],
                    'reversalJournalEntryId' => $reversalEntryId,
                ]);
                $responseStatus = 'void';
            }
            db()->commit();
        } catch (Throwable $error) {
            if (db()->inTransaction()) db()->rollBack();
            throw $error;
        }
        json_response(['invoice' => ['id' => $invoiceId, 'status' => $responseStatus]]);
    }

    $invoice=create_invoice_record($user,$company,$input,'manual');
    json_response(['invoice'=>$invoice],201);
}

function handle_expenses(): never
{
    require_method('POST');
    require_csrf();
    $user = require_user();
    $company = require_company($user);
    require_company_role($company, 'owner', 'bookkeeper');
    $companyId = (string)$company['id'];
    $input = request_json();
    $vendor = clean_text($input['vendor'] ?? '', 'Vendor', 200);
    $date = safe_date($input['expenseDate'] ?? '', 'Expense date'); if (function_exists('tegh_tax_set_as_of')) tegh_tax_set_as_of($date); // Stage 5: tax rates of the document date
    assert_not_future_date($date, 'Expense date');
    $category = company_account($companyId, clean_text($input['categoryAccountId'] ?? '', 'Category', 64));
    if (!$category || $category['account_type'] !== 'expense' || (bool)$category['is_control']) fail('Choose a valid expense category.');
    $paid = company_account($companyId, clean_text($input['paidFromAccountId'] ?? '', 'Paid from', 64));
    if (!$paid) fail('Choose a valid payment account.');
    $bankStmt = db()->prepare('SELECT id, last_reconciled_date, currency FROM bank_accounts WHERE company_id = ? AND ledger_account_id = ? AND active = 1');
    $bankStmt->execute([$companyId, $paid['id']]);
    $bank = $bankStmt->fetch();
    if (!$bank) fail('Paid from must be an active bank or credit-card account.');

    $baseCurrency = strtoupper((string)$company['currency']);
    $currency = safe_currency_code($input['currency'] ?? $bank['currency'] ?? $baseCurrency, 'Expense currency');
    if (strtoupper((string)$bank['currency']) !== $currency) {
        fail('The payment account currency must match the Expense Voucher currency. Choose a matching currency account or record the foreign purchase as a Vendor Invoice.', 422, 'expense_payment_currency_mismatch');
    }
    $rate = 1000000;
    if ($currency !== $baseCurrency) {
        $configured = company_currency($companyId, $currency);
        if (!$configured) fail('Set an exchange rate for '.$currency.' under Settings → Currency Exchange Rates before posting this expense.', 422, 'exchange_rate_required');
        $rate = tegh_r181_document_rate($company, $currency, $date, null, $configured, $input, 'expense');
    }

    $mode = (string)($input['taxEntryMode'] ?? (!empty($input['taxable']) ? 'exclusive' : 'none'));
    if (!in_array($mode, ['none','exclusive','inclusive'], true)) fail('Choose a valid tax entry mode.');
    $foreignAmount = safe_cents($input['amountCents'] ?? $input['subtotalCents'] ?? 0, 'Amount');
    if ($foreignAmount <= 0) fail('Amount must be positive.');
    $applyGstHst = (array_key_exists('applyGstHst', $input) ? !empty($input['applyGstHst']) : !empty($input['taxable'])) && (bool)$company['tax_registered'];
    $applyPst = !empty($input['applyPst']) && (bool)($company['pst_registered'] ?? false);
    if ($mode === 'none') { $applyGstHst = false; $applyPst = false; }
    $parts = calculate_tax_components($foreignAmount,$mode,$applyGstHst ? (int)$company['tax_rate_bps'] : 0,$applyPst ? company_pst_rate_mpct($company) : 0);
    $mode = (string)$parts['mode'];
    $foreignSubtotal = (int)$parts['netCents'];
    $foreignGstHst = (int)$parts['gstHstCents'];
    $foreignPst = (int)$parts['pstCents'];
    $foreignTax = (int)$parts['taxCents'];
    $foreignTotal = (int)$parts['grossCents'];
    $subtotal = convert_to_base_cents($foreignSubtotal,$rate);
    $gstHst = convert_to_base_cents($foreignGstHst,$rate);
    $pst = convert_to_base_cents($foreignPst,$rate);
    $tax = $gstHst + $pst;
    $total = $subtotal + $tax;
    $pstRecoverable = (bool)($company['pst_recoverable'] ?? false);
    // R137: in tax-code mode the chosen code replaces the GST/HST + PST switches.
    $expenseTaxRows = null; $expenseTaxCodeId = null;
    if (function_exists('tax_setup_mode') && tax_setup_mode($company) === 'codes') {
        $code = null;
        if (array_key_exists('taxCodeId', $input) && $input['taxCodeId'] !== null) { $wanted = trim((string)$input['taxCodeId']); if ($wanted !== '') { $code = tax_code_get($companyId, $wanted); if (!$code) fail('The selected tax code is no longer active.', 422, 'tax_code_unavailable'); } }
        elseif ($applyGstHst || $applyPst) $code = tax_code_home($company);
        if (function_exists('in3_refuse_code_here')) in3_refuse_code_here($company, $code, 'expense'); // IN-3
        $emode = in_array((string)($input['taxEntryMode'] ?? 'inclusive'), ['exclusive', 'inclusive'], true) ? (string)($input['taxEntryMode'] ?? 'inclusive') : 'inclusive';
        $calc = $code ? tax_code_compute($code, $foreignAmount, $emode) : ['net' => $foreignAmount, 'gross' => $foreignAmount, 'tax' => 0, 'parts' => []];
        $mode = $code ? $emode : 'none';
        $foreignSubtotal = (int)$calc['net']; $foreignTotal = (int)$calc['gross']; $foreignTax = (int)$calc['tax'];
        $subtotal = convert_to_base_cents($foreignSubtotal, $rate); $total = convert_to_base_cents($foreignTotal, $rate); $tax = $total - $subtotal;
        $code = tax_code_for_purchases($company, $code);
        $expenseTaxRows = []; if ($code) tax_rows_add($expenseTaxRows, $code, $calc['parts'], tax_allocate($tax, $calc['parts']), $subtotal, 'purchase');
        $expenseTaxRows = array_values($expenseTaxRows); [$gstHst, $pst] = tax_rows_buckets($companyId, $expenseTaxRows); $foreignGstHst = 0; $foreignPst = 0; $expenseTaxCodeId = $code['id'] ?? null;
    }

    $receiptPath = optional_text($input['receiptKey'] ?? null, 500);
    if ($receiptPath !== null && !valid_private_storage_reference($companyId, $receiptPath, 'receipts')) fail('The uploaded receipt reference is invalid.');
    $id = trim((string)($input['draftSourceId'] ?? ''));
    if ($id !== '') {
        $id = clean_text($id, 'Draft', 64);
        $draftStmt = db()->prepare("SELECT id FROM voucher_draft_payloads WHERE company_id=? AND source_type='expense' AND source_id=?");
        $draftStmt->execute([$companyId,$id]);
        if (!$draftStmt->fetch()) fail('The expense draft is no longer available.',409,'voucher_draft_unavailable');
    } else $id = new_id('expense');
    db()->beginTransaction();
    try {
        if(function_exists('voucher_register_saved'))voucher_register_saved($user,$companyId,'EX','EX','expense',$id,$date,'Expense · '.$vendor,$total,null,false);
        if ($expenseTaxRows !== null) {
            $purchase = tax_rows_purchase_lines($companyId, $expenseTaxRows);
            $lines = array_merge([['accountId'=>(string)$category['id'],'debitCents'=>$subtotal + $purchase['costCents'],'creditCents'=>0,'memo'=>$purchase['costCents'] > 0 ? 'Expense net + non-recoverable tax' : 'Expense net']], $purchase['lines']);
        } else {
        $categoryDebit = $subtotal + ($pstRecoverable ? 0 : $pst);
        $lines = [['accountId'=>(string)$category['id'],'debitCents'=>$categoryDebit,'creditCents'=>0,'memo'=>$pst > 0 && !$pstRecoverable ? 'Expense net + non-recoverable PST' : 'Expense net']];
        if ($gstHst > 0) $lines[]=['accountId'=>account_by_code($companyId,'1100'),'debitCents'=>$gstHst,'creditCents'=>0,'memo'=>'GST/HST recoverable'];
        if ($pst > 0 && $pstRecoverable) $lines[]=['accountId'=>account_by_code($companyId,'1110'),'debitCents'=>$pst,'creditCents'=>0,'memo'=>'PST recoverable'];
        }
        $lines[]=['accountId'=>(string)$paid['id'],'debitCents'=>0,'creditCents'=>$total,'memo'=>'Payment account'];
        $entryId=add_journal_entry($user,$companyId,$date,'expense',$id,'Vendor '.$vendor.' · Expense '.$date.' · '.(string)$category['name'].' · '.$currency.' @ '.number_format($rate/1000000,6),$lines);
        if(function_exists('voucher_mark_posted'))voucher_mark_posted($user,$companyId,'expense',$id,$entryId);
        db()->prepare("DELETE FROM voucher_draft_payloads WHERE company_id=? AND source_type='expense' AND source_id=?")->execute([$companyId,$id]);
        $taxCode=$gstHst > 0 && $pst > 0 ? 'GST_HST_PST' : ($gstHst > 0 ? 'GST_HST' : ($pst > 0 ? 'PST' : 'NO_TAX'));
        db()->prepare('INSERT INTO expenses (id,company_id,vendor,expense_date,category_account_id,paid_from_account_id,currency,exchange_rate_micros,foreign_subtotal_cents,foreign_gst_hst_cents,foreign_pst_cents,foreign_tax_cents,foreign_total_cents,subtotal_cents,gst_hst_cents,pst_cents,tax_cents,tax_entry_mode,total_cents,tax_code,receipt_path,journal_entry_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
            ->execute([$id,$companyId,$vendor,$date,$category['id'],$paid['id'],$currency,$rate,$foreignSubtotal,$foreignGstHst,$foreignPst,$foreignTax,$foreignTotal,$subtotal,$gstHst,$pst,$tax,$mode,$total,$taxCode,$receiptPath,$entryId]);
        if ($expenseTaxRows !== null) { document_tax_rows_save($companyId, 'expense', $id, $expenseTaxRows); db()->prepare('UPDATE expenses SET tax_code_id=? WHERE id=? AND company_id=?')->execute([$expenseTaxCodeId, $id, $companyId]); }
        audit_event($user,$companyId,'expense.posted','expense',$id,['vendor'=>$vendor,'currency'=>$currency,'exchangeRateMicros'=>$rate,'foreignTotalCents'=>$foreignTotal,'totalCents'=>$total,'taxEntryMode'=>$mode]);
        db()->commit();
    } catch (Throwable $error) { if (db()->inTransaction()) db()->rollBack(); throw $error; }
    json_response(['expense'=>['id'=>$id,'currency'=>$currency,'exchangeRateMicros'=>$rate,'foreignSubtotalCents'=>$foreignSubtotal,'foreignGstHstCents'=>$foreignGstHst,'foreignPstCents'=>$foreignPst,'foreignTaxCents'=>$foreignTax,'foreignTotalCents'=>$foreignTotal,'subtotalCents'=>$subtotal,'gstHstCents'=>$gstHst,'pstCents'=>$pst,'taxCents'=>$tax,'totalCents'=>$total,'taxEntryMode'=>$mode]],201);
}

function handle_attachments(): never
{
    $user = require_user();
    $company = require_company($user);
    $companyId = (string)$company['id'];
    if (request_method() === 'GET') {
        $expenseId = clean_text($_GET['expenseId'] ?? '', 'Expense', 70);
        $stmt = db()->prepare("SELECT receipt_path FROM expenses WHERE id = ? AND company_id = ? AND status = 'posted'");
        $stmt->execute([$expenseId, $companyId]);
        $path = $stmt->fetchColumn();
        if ($path === false || $path === null) fail('A receipt is not attached to this expense.', 404, 'receipt_not_found');
        // R164: role check and stored-path ownership check (defence in depth; the query is already company-scoped).
        require_company_permission($company, 'attachments.view');
        if (!str_starts_with((string)$path, $companyId . '/')) fail('A receipt is not attached to this expense.', 404, 'receipt_not_found');
        stream_private_file((string)$path, 'receipt-' . $expenseId);
    }
    require_method('POST', 'DELETE');
    require_csrf();
    require_company_role($company, 'owner', 'bookkeeper');
    if (request_method() === 'POST') {
        $upload = save_private_upload($companyId, 'receipts', ['pdf','jpg','jpeg','png','webp'], [
            'application/pdf','image/jpeg','image/png','image/webp',
        ]);
        json_response(['key' => $upload['relativePath']], 201);
    }
    $input = request_json();
    $key = clean_text($input['key'] ?? '', 'Receipt reference', 500);
    if (!valid_private_storage_reference($companyId, $key, 'receipts')) fail('Receipt reference is invalid.');
    $stmt = db()->prepare('SELECT COUNT(*) FROM expenses WHERE company_id = ? AND receipt_path = ?');
    $stmt->execute([$companyId, $key]);
    if ((int)$stmt->fetchColumn() > 0) fail('A linked receipt cannot be deleted.');
    delete_private_file($key);
    json_response(['deleted' => true]);
}
