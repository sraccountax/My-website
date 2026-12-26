  // IN-1: Company details in the India edition: the Indian registration details recorded at creation (read-only in IN-1;
  // editing them comes with the India onboarding in IN-2). The Canadian form below is unchanged.
  function openIndiaCompanyDetails(targetCompanyId=companyId(),editMode=false){showPage('company-details','Company details','The business, registrations, address and books of this India company.',async body=>{
    const a=await auth(true),ref=a.indiaReference||{},d=await api('india/company',{noCache:true}),F=window.TeghIndiaCompanyForm;
    if(editMode&&d.canEdit&&F){
      body.innerHTML=`<section class="srp-card in7-company">${F.markup(ref,{...d,state:d.state},'edit')}</section>`;
      const form=$('[data-in7-company-form]',body);$('[data-in7-cancel]',form).onclick=()=>openIndiaCompanyDetails(targetCompanyId,false);
      F.bind(form,ref,async data=>{try{await api('india/company',{method:'POST',json:data})}catch(error){throw Error(userFacingError(error))}authCache=null;toast('Saved','The company details were saved.','success');openIndiaCompanyDetails(targetCompanyId,false)});return}
    const st=(ref.states||[]).find(x=>x.code===String(d.state||'').toUpperCase()),ad=d.address||{},rg=d.registrations||{};
    const msme={micro:'Micro',small:'Small',medium:'Medium'}[rg.msmeCategory]||'';
    const rows=[['Company name',d.name],['Legal name',d.legalName],['Trade name',d.tradeName],['Constitution',d.constitutionLabel],['Nature of business',rg.businessActivity],
      ['PAN',d.pan],['GSTIN',d.gstin],['TAN',d.tan],['CIN / LLPIN',d.cin],['Udyam registration',rg.udyamNumber?`${rg.udyamNumber}${msme?` (${msme})`:''}`:''],['IEC',rg.iec],['EPF establishment code',rg.epfEstablishmentCode],['ESIC employer code',rg.esicEmployerCode],
      ['Professional Tax registration (PTRC)',rg.ptRegistration],['Professional Tax enrolment (PTEC)',rg.ptEnrolment],['Shops and Establishment',rg.shopsEstablishment],['Labour Welfare Fund',rg.lwfRegistration],['LEI',rg.lei],['FSSAI',rg.fssai],
      ['Address',[ad.building,ad.street,ad.locality,ad.landmark?`Near ${ad.landmark}`:'',ad.city,ad.district].filter(Boolean).join(', ')],['State or union territory',st?`${st.name} (GST state code ${st.gstCode})`:d.state],['PIN code',d.pin],['Country','India'],
      ['Currency','INR (Indian rupee)'],['Time zone',String(d.timezone||'').replace(/_/g,' ')],['Financial year',`${date(d.financialYearStart)} to ${date(d.financialYearEnd)}`],['Start of books',d.booksStartDate?date(d.booksStartDate):''],['Accounting basis',titleCasePhrase(d.accountingBasis||'accrual')]];
    body.innerHTML=`<section class="srp-card in1-company-details"><dl class="srp-detail-list">${rows.filter(([,v])=>v!==undefined).map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v||'—')}</dd></div>`).join('')}</dl>
      ${d.canEdit?'<div class="srp-actions"><button class="srp-btn" type="button" data-in7-edit>Edit company details</button></div>':'<p class="srp-note">Only the Company Owner or an Admin changes these details.</p>'}
      <p class="srp-note">GST registrations in other states, and the history of every registration, are kept in Settings › Company details › India Masters.</p></section>`;
    const edit=$('[data-in7-edit]',body);if(edit)edit.onclick=()=>openIndiaCompanyDetails(targetCompanyId,true);
  },{module:'My account'})}
