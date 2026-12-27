  // P2b: the Canada pack. Each value is what the Canadian branch of a shared screen returned before P2b; the shared
  // fallback is the worldwide wording. It matches as canadaCompany() did (no company, or a company in Canada).
  teghCountryPacks.register({id:'CA',matches:()=>canadaCompany(),
    items:new Set(['GIFI Report','GIFI Mapping','CRA Remittance','GST/HST/PST Summary']),
    reports:new Set(['GIFI Report','GST/HST/PST Summary']),
    salesTaxName:'GST/HST',salesTaxTileWord:'GST/HST',inventoryStandard:'Under ASPE Section 3031 and IFRS (IAS 2)',
    reviewBooksCopy:'Review the Posted Day Book, Trial Balance, financial statements, tax reports and GIFI before period-end.',
    setupDetailsCopy:'Fiscal dates, province, GST/HST, PST, accounting basis and payroll posting defaults.',
    taxCodeIntro:'It can hold one tax (GST 5%) or several (GST 5% + QST 9.975%). Each tax has its own rate and posts to the GL account you choose, so GST and QST, or GST and PST, stay separate.',
    openPayrollSource:()=>openPayrollHistory(),
    // rules for a form or address whose country is Canada (countryRule)
    countryCode:'CA',provincialTax:true,aspe:true,
    provinceFieldHtml:(province,required,disabled)=>`Province or Territory<select name="province" ${required?'required':''} ${disabled?'disabled':''}><option value="">Select province or territory</option>${CA_PROVINCE_CODES.map(c=>`<option value="${c}" ${c===String(province||'').toUpperCase()?'selected':''}>${c}</option>`).join('')}</select>`
  });
