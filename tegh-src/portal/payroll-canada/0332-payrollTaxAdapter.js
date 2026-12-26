  function payrollTaxAdapter(){
    return {$,$$,api,esc,toast,userFacingError,showPage,moduleDashboard,auth,companyAccess,titleCasePhrase,formatDateTime,nativeAgentRun,openAgentCenter,openNativeAgentSettings,navigateRegisteredAction};
  }
  function payrollTaxModule(){
    if(window.TeghPayrollTax)return Promise.resolve(window.TeghPayrollTax);
    if(payrollTaxModulePromise)return payrollTaxModulePromise;
    if(window.TeghLoadFeature){payrollTaxModulePromise=window.TeghLoadFeature('payroll-tax').then(()=>{if(!window.TeghPayrollTax)throw new Error('The Payroll & Tax Center did not initialize.');return window.TeghPayrollTax}).catch(error=>{payrollTaxModulePromise=null;throw error});return payrollTaxModulePromise}
    payrollTaxModulePromise=new Promise((resolve,reject)=>{
      const source='/assets/tegh-payroll-tax-v5100.js',existing=document.querySelector(`script[src^="${source}"]`);
      const ready=()=>window.TeghPayrollTax?resolve(window.TeghPayrollTax):reject(new Error('The Payroll & Tax Center did not initialize.'));
      if(existing){existing.addEventListener('load',ready,{once:true});existing.addEventListener('error',()=>reject(new Error('The Payroll & Tax Center could not be loaded.')),{once:true});setTimeout(()=>window.TeghPayrollTax&&resolve(window.TeghPayrollTax),0);return}
      const script=document.createElement('script');script.src=source;script.async=true;script.onload=ready;script.onerror=()=>reject(new Error('The Payroll & Tax Center could not be loaded.'));document.head.append(script);
    }).catch(error=>{payrollTaxModulePromise=null;throw error});
    return payrollTaxModulePromise;
  }
  async function openPayrollTaxCenter(options={}){if(caOnly('Payroll Center'))return;
    try{return (await payrollTaxModule()).openPayrollTaxCenter(payrollTaxAdapter(),options)}
    catch(error){toast('Payroll & Tax Center unavailable',userFacingError(error),'error')}
  }

