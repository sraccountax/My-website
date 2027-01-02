  /* @area payroll-canada: routes (P1 registry) */
  teghRouteRegistry.add({
    'payroll-history':()=>openPayrollHistory(),
    'payroll-verification':()=>openPayrollVerification(),
    'payroll-remittance':()=>openPayrollRemittance(),
    'payroll-tax-center':()=>openPayrollTaxCenter()
  });
