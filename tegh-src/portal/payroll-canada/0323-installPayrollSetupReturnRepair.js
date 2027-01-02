  function installPayrollSetupReturnRepair(){
    if(document.documentElement.dataset.teghPayrollReturnRepair)return;document.documentElement.dataset.teghPayrollReturnRepair='1';
    document.addEventListener('submit',event=>{const form=event.target;if(form instanceof HTMLFormElement&&(form.matches('.payroll-enable')||/create payroll controls/i.test(form.textContent||''))){try{sessionStorage.setItem('tegh.payroll.setup.return','employees')}catch{}}},true);
  }
  async function repairPayrollSetupReturn(){
    let pending='';try{pending=sessionStorage.getItem('tegh.payroll.setup.return')||''}catch{}if(pending!=='employees'||document.documentElement.dataset.teghPayrollReturnChecking==='1'||$('.payroll-enable'))return;document.documentElement.dataset.teghPayrollReturnChecking='1';
    try{const result=await api('payroll/workspace');if(result.payroll?.enabled){try{sessionStorage.removeItem('tegh.payroll.setup.return')}catch{}toast('Payroll Setup Completed','Payroll Employees is ready. Add your first employee or import employees from Data Import.','success');openPayrollManager('employees')}}catch{}finally{delete document.documentElement.dataset.teghPayrollReturnChecking}
  }
