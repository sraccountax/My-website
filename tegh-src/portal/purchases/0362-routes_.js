  /* @area purchases: routes (P1 registry) */
  teghRouteRegistry.add({
    vendors:()=>openVendors(),
    bills:()=>openBills(),
    'expense-register':()=>openExpenseVouchers(),
    'expense-vouchers':()=>openExpenseVouchers(),
    'report-bill-register':()=>openBills('','',{returnModule:'Reports',route:'report-bill-register'})
  });
