  // IN-1: the India edition's "Add company" form. INR books, April-March year, Indian states, PAN/GSTIN/TAN/CIN,
  // PIN code and the Indian starter chart of accounts (or a blank chart). The server checks every identifier again.
  function openCreateIndiaCompany(){
    showPage('company-create','Add company','Create a separate set of books for an Indian business. Tax codes, payroll and reports are set up after the company exists.',async body=>{
      const a=await auth(true),ref=a.indiaReference||{states:[],constitutions:[]},F=window.TeghIndiaCompanyForm;
      body.innerHTML=`<section class="srp-card in1-company">${F.markup(ref,{},'create')}</section>`;
      F.bind($('[data-in7-company-form]',body),ref,async data=>{let r;try{r=await api('companies',{method:'POST',json:{...data,country:'India'}})}catch(error){throw Error(userFacingError(error))}
        const id=r.company?.id;if(!id)throw Error('The company was not returned.');toast('Company created',`${data.name} is ready. Next: work down the set-up checklist in India Home.`,'success');
        authCache=null;try{localStorage.setItem('sr-accountax-company',id);localStorage.setItem('sr-accountax-companies',JSON.stringify([id]))}catch{}(window.teghPlainReload||(()=>location.reload()))()});
    },{module:'My account'});
  }
  /* R210: the country chosen for a new company decides its version. Choosing India opens the India set-up when it is available. */
  document.addEventListener('change',event=>{const t=event.target;if(!(t instanceof HTMLSelectElement)||!t.matches('[data-create-company] [data-location-country]'))return;if(/^(india|in)$/i.test(t.value)&&authCache?.indiaPack&&typeof openCreateIndiaCompany==='function')openCreateIndiaCompany()});
