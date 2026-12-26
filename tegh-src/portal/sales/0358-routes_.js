  /* @area sales: routes (P1 registry) */
  teghRouteRegistry.add({
    customers:()=>openCustomers(),
    'customer-invoice':()=>openCustomerInvoice(),
    invoices:()=>openInvoices(),
    'report-invoice-register':()=>openInvoices({returnModule:'Reports',route:'report-invoice-register'}),
    'sales-purchase-defaults':()=>openSalesPurchaseDefaults(),
    'sales-tax-rates':()=>openSalesTaxRates(),
    'invoice-templates':()=>openInvoiceTemplates()
  });
