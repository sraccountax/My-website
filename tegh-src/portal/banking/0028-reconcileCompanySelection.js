  function reconcileCompanySelection(auth){
    const companies=Array.isArray(auth?.companies)?auth.companies.filter(company=>company&&typeof company.id==='string'&&company.id):[],allowed=new Set(companies.map(company=>company.id));
    let selected=selectedCompanyIds().filter(id=>allowed.has(id));
    if(!selected.length&&companies.length===1&&companies[0]?.id)selected=[companies[0].id];
    try{
      if(selected.length){localStorage.setItem('sr-accountax-company',selected[0]);localStorage.setItem('sr-accountax-companies',JSON.stringify(selected));}
      else{localStorage.removeItem('sr-accountax-company');localStorage.removeItem('sr-accountax-companies');}
    }catch{}
    return auth;
  }
