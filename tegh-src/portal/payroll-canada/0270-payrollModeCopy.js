  function payrollModeCopy(mode){
    if(mode==='none')return {title:'Payroll Records Only',detail:'Completed pay runs remain in Payroll for year-end reference and do not create GL entries.',action:'Record Pay Run Only (No GL)'};
    if(mode==='automatic')return {title:'Automatic GL Posting',detail:'Completing a pay run records one bulk GL entry for every employee in the run.',action:'Record and Post Entire Pay Run'};
    return {title:'Verified Before GL Posting',detail:'Completing a pay run verifies it and makes Post to GL available as a separate controlled accounting action.',action:'Verify Pay Run'};
  }
  async function deletePayrollRun(run,onDone){
    if(!run)return;
    const posted=['posted','paid'].includes(run.status),warning=posted
      ? 'This permanently removes the payroll run after creating dated reversing GL entries. Any related posted payroll remittance must be reversed first.'
      : run.status==='reversed'?'This permanently removes the reversed payroll run. Existing reversing GL entries remain in the audit trail.':'This permanently removes the draft payroll run and all of its calculations.';
    if(!confirm(`${warning}\n\nContinue to the typed confirmation?`))return;
    const confirmation=prompt('Type DELETE PAYROLL exactly to confirm:','');if(confirmation===null)return;
    const deletionDate=prompt('Enter deletion date (YYYY-MM-DD):',todayIso());if(!deletionDate)return;
    try{await api('payroll/delete',{method:'POST',json:{runId:run.id,confirmation,deletionDate}});toast('Payroll Run Deleted',posted?'The run was removed and the required reversing GL entries were recorded.':'The payroll run was permanently removed.','success');onDone?.()}catch(error){toast('Payroll Run Not Deleted',error.message,'error')}
  }
  function payrollEmployeePayload(form){
    const data=Object.fromEntries(new FormData(form)),payType=data.payType;
    data.annualSalaryCents=payType==='salary'?centsFromInput(data.annualSalary||0):0;
    data.hourlyRateCents=payType==='hourly'?centsFromInput(data.hourlyRate||0):0;
    data.standardHours=Number(data.standardHours||0);data.vacationRateBps=Math.round(Number(data.vacationRate||4)*100);
    data.vacationPaidEachPay=$('[name="vacationPaidEachPay"]',form).checked;data.active=$('[name="active"]',form)?.checked!==false;
    delete data.annualSalary;delete data.hourlyRate;delete data.vacationRate;return data;
  }
