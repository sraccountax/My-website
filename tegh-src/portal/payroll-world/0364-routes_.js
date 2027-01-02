  /* @area payroll-world: routes (P1 registry) */
  teghRouteRegistry.add({
    'payroll-quick-calculator':()=>openWorldPayroll('runs'),
    'payroll-employees':()=>openWorldPayroll('people'),
    'payroll-runs':()=>openWorldPayroll('runs'),
    'payroll-run-edit':()=>openWorldPayroll('runs')
  });
