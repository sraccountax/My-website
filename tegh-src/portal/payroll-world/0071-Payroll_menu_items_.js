  /* @area payroll-world: Payroll menu items (P1 registry) */
  teghMenuRegistry.add("Payroll",[
    ['Payroll Set-up',()=>openWorldPayroll('people')],
    ['Salary Structures',()=>openWorldPayroll('components')],
    ['Pay Runs',()=>openWorldPayroll('runs')],
    ['Payroll Registers',()=>openWorldPayroll('register')],
    ['Payroll & Tax Center',()=>openPayrollTaxCenter()],
    ['Quick Calculation',()=>openPayrollQuickCalculator()],
    ['Employees',()=>openPayrollManager('employees')],
    ['Pay Run Register',()=>openPayrollManager('runs')],
    ['Payroll Verification',()=>openPayrollVerification()],
    ['CRA Remittance',()=>openPayrollRemittance()],
    ['Payroll History',()=>openPayrollHistory()]
  ]);
