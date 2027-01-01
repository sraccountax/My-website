#!/bin/bash
# V-89 proof on gate2 only: copy the Limits L1 customers once and its invoices, invoice lines and invoice journal entries
# K times into the synthetic company NEW (new ids, invoice numbers suffixed -k). Load proof only; payments are not copied.
# usage: v89-clone.sh <new company id> <K>
set -euo pipefail; N=$1; K=$2; DB=tegh_gate2
L=$(mysql -N $DB -e "SELECT id FROM companies WHERE name='Limits L1'")
nid(){ echo "CONCAT(SUBSTRING_INDEX($1,'_',1),'_',MD5(CONCAT($1,'|v89|',$2)))"; }
mysql $DB -e "INSERT INTO customers (id,company_id,name,contact_name,email,phone,billing_address,address_line1,address_line2,city,province,postal_code,country,default_terms_days,notes,status,active,created_at,updated_at)
  SELECT $(nid id 0),'$N',name,contact_name,email,phone,billing_address,address_line1,address_line2,city,province,postal_code,country,default_terms_days,notes,'active',1,created_at,updated_at FROM customers WHERE company_id='$L'"
for k in $(seq 1 $K); do
mysql $DB <<SQL
SET FOREIGN_KEY_CHECKS=1;
INSERT INTO journal_entries (id,company_id,entry_date,source_type,source_id,memo,status,reversal_of_id,content_hash,voided_at,voided_by,created_by,created_at)
  SELECT $(nid id $k),'$N',entry_date,source_type,$(nid source_id $k),memo,status,NULL,content_hash,voided_at,voided_by,created_by,created_at FROM journal_entries WHERE company_id='$L' AND source_type='invoice';
INSERT INTO journal_lines (id,journal_entry_id,account_id,debit_cents,credit_cents,memo,fx_rounding_cents,txn_currency,txn_rate_micros,txn_debit_cents,txn_credit_cents)
  SELECT $(nid jl.id $k),$(nid jl.journal_entry_id $k),b.id,jl.debit_cents,jl.credit_cents,jl.memo,jl.fx_rounding_cents,jl.txn_currency,jl.txn_rate_micros,jl.txn_debit_cents,jl.txn_credit_cents
  FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id JOIN accounts a ON a.id=jl.account_id JOIN accounts b ON b.company_id='$N' AND b.code=a.code
  WHERE je.company_id='$L' AND je.source_type='invoice';
INSERT INTO invoices (id,company_id,customer_id,number,issue_date,due_date,status,subtotal_cents,gst_hst_cents,pst_cents,tax_cents,tax_entry_mode,total_cents,balance_cents,message,currency,exchange_rate_micros,foreign_subtotal_cents,foreign_tax_cents,foreign_total_cents,foreign_balance_cents,purchase_order,import_reference,template_id,template_snapshot_json,customer_snapshot_json,issued_journal_entry_id,is_recurring,is_opening_document,opening_import_id,original_paid_cents,created_at,updated_at)
  SELECT $(nid id $k),'$N',$(nid customer_id 0),CONCAT(number,'-',$k),issue_date,due_date,status,subtotal_cents,gst_hst_cents,pst_cents,tax_cents,tax_entry_mode,total_cents,balance_cents,message,currency,exchange_rate_micros,foreign_subtotal_cents,foreign_tax_cents,foreign_total_cents,foreign_balance_cents,purchase_order,NULL,NULL,template_snapshot_json,customer_snapshot_json,IF(issued_journal_entry_id IS NULL,NULL,$(nid issued_journal_entry_id $k)),is_recurring,0,NULL,original_paid_cents,created_at,updated_at
  FROM invoices WHERE company_id='$L' AND is_opening_document=0;
INSERT INTO invoice_lines (id,invoice_id,product_service_id,income_account_id,description,quantity_milli,unit_price_cents,tax_rate_bps,amount_cents,tax_cents,foreign_unit_price_cents,foreign_amount_cents,foreign_tax_cents,sort_order,tax_code_id)
  SELECT $(nid il.id $k),$(nid il.invoice_id $k),NULL,(SELECT b.id FROM accounts a JOIN accounts b ON b.company_id='$N' AND b.code=a.code WHERE a.id=il.income_account_id),il.description,il.quantity_milli,il.unit_price_cents,il.tax_rate_bps,il.amount_cents,il.tax_cents,il.foreign_unit_price_cents,il.foreign_amount_cents,il.foreign_tax_cents,il.sort_order,
    (SELECT u.id FROM tax_codes t JOIN tax_codes u ON u.company_id='$N' AND u.code=t.code AND u.status='active' WHERE t.id=il.tax_code_id LIMIT 1)
  FROM invoice_lines il JOIN invoices i ON i.id=il.invoice_id WHERE i.company_id='$L' AND i.is_opening_document=0;
SQL
done
mysql -N $DB -e "SELECT COUNT(*) invoices,(SELECT COUNT(*) FROM invoice_lines il JOIN invoices i ON i.id=il.invoice_id WHERE i.company_id='$N') invoice_lines,(SELECT SUM(jl.debit_cents)-SUM(jl.credit_cents) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id='$N') dr_minus_cr FROM invoices WHERE company_id='$N'"
