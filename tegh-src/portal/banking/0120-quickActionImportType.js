  function quickActionImportType(actionId){return ({
    'nav.import_customers':'customers','nav.import_vendors':'vendors','nav.import_products':'products_services',
    'nav.import_customer_invoices':'customer_invoices','nav.import_vendor_invoices':'vendor_invoices',
    'nav.import_chart_of_accounts':'chart_of_accounts','nav.import_opening_balances':'opening_balances',
    'nav.import_coa_opening_balances':'coa_opening_balances','nav.import_opening_customer_invoices':'customer_invoices',
    'nav.import_opening_vendor_bills':'vendor_invoices'
  })[actionId]||''}
