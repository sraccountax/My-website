  // Payroll keeps its runs and employees under payroll; combine them for every selected company.
  async function payrollWorkspaceAll(){
    if(!isConsolidated())return api('payroll/workspace');
    const ids=selectedCompanyIds(),results=await Promise.all(ids.map(id=>api('payroll/workspace',{companyId:id}))),first=results[0]||{};
    const tag=(list,index)=>(list||[]).map(item=>({...item,companyId:ids[index],companyShort:coLabel(ids[index]).short,companyName:coLabel(ids[index]).name}));
    return {...first,payroll:{...(first.payroll||{}),enabled:results.some(result=>result?.payroll?.enabled),runs:results.flatMap((result,index)=>tag(result?.payroll?.runs,index)).sort((a,b)=>String(b.payDate||'').localeCompare(String(a.payDate||''))),employees:results.flatMap((result,index)=>tag(result?.payroll?.employees,index))}};
  }
