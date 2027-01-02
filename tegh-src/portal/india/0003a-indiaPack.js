  // P2a: the India edition pack. Each value is what the India branch of a shared screen returned before P2a.
  teghCountryPacks.register({id:'IN',matches:()=>indiaEdition(),
    items:new Set(['Tax Set-up','India Masters','India Home','India Help','TDS and TCS','GST Summary','GST Returns']),
    edition:'IN',defaultCountry:'India',provinceLabel:'State',salesTaxName:'GST',yearWord:'financial year',YearWord:'Financial year',
    ownTaxScreens:true,blocksScreen:title=>caOnly(title),guidedBlocked:true,guidedBlockedWhere:'India companies',indiaReports:true,salesTaxTile:false,expensePstColumn:false,
    expenseIntro:'Record an expense manually or book a pending imported withdrawal.',expenseTaxHeading:'GST',
    expenseTaxNote:'GST on an expense is recorded through a vendor invoice with its GST code; an expense here carries no input tax credit.',
    billTaxCodeHint:'Choose the GST code on this bill: CGST and SGST from a supplier in your state, IGST from another state.',
    taxSummaryDesc:'Your GST position',inventoryStandard:'Under Ind AS 2 (and AS 2)',
    setupLead_company:'Name, address, financial year, GST registration and time zone. This step is complete once the company exists.',setupLead_tax:'GST codes (CGST + SGST or IGST) made from the GST rate rules you approve in India Masters, each linked to its GL accounts.',setupLead_banks:'The current, savings, cash credit and credit card accounts you will import statements for. Each one is linked to its own GL account.',
    bankSubtypes:()=>[['current','Current account'],['savings','Savings account'],['fixed_deposit','Fixed deposit'],['cash_credit','Cash credit'],['overdraft','Overdraft'],['credit_card','Credit card'],['other_bank','Other deposit account'],['other_credit','Other borrowing']],
    hidesMenuItem:(module,name)=>INDIA_HIDDEN_ITEMS.has(name)||(module==='Payroll'&&!INDIA_PAYROLL_ITEMS.has(name)),
    hidesReport:item=>INDIA_HIDDEN_ITEMS.has(item.name)||item.group==='Payroll'||item.group==='Tax Reports',
    shortDate:value=>{const raw=String(value??'').trim().slice(0,10);if(/^\d{4}-\d{2}-\d{2}$/.test(raw))return `${raw.slice(8,10)}-${raw.slice(5,7)}-${raw.slice(0,4)}`;return undefined},
    periodDate:v=>`${v.slice(8,10)}-${v.slice(5,7)}-${v.slice(0,4)}`,
    beforePageShown:()=>{if(!showPage.inSwept){showPage.inSwept=true;queueMicrotask(()=>inRewrite(document.body))}},
    noteTaxContext:()=>api('india/gst/context',{noCache:true}).catch(()=>null),
    openPayrollRegister:()=>openIndiaPayroll('registers'),
    openCompanyDetails:targetCompanyId=>openIndiaCompanyDetails(targetCompanyId),
    renderCompanySetup:body=>{
      const cards=[['details','Company Details','Registrations (PAN, GSTIN, TAN, Udyam and others), address, time zone and financial year.'],['india-masters','India Masters','GST codes, statutory rules, GST registrations of parties, item HSN/SAC, employees and pay components.'],['coa','Chart of Accounts & Opening Balances','Create and maintain accounts and manual opening balances. Use Data Import for files.'],['india-home','India Home','The set-up checklist, with a link to each step.'],['currency','Currency Exchange Rates','Approved rates for foreign-currency documents; the books stay in INR.'],['dashboard','Dashboard Figures','Choose which GL accounts feed each dashboard number.'],['period','Period Locking','Review locked periods and, where permitted, close or reopen accounting periods.']];
      body.innerHTML=`<section class="srp-card"><div class="srp-section-title"><div><small>Settings → Accounting</small><h2>Company Setup</h2><p>Set up this India company. Tax rates, sections and slabs are entered by you as statutory rules; Tegh supplies none.</p></div></div><div class="srp-option-grid srp-sites-workspace-options">${cards.map(([k,t,d])=>`<button type="button" data-company-setup="${k}"><span>${esc(t)}</span><small>${esc(d)}</small><b>→</b></button>`).join('')}</div></section>`;
      $$('[data-company-setup]',body).forEach(button=>button.onclick=()=>({details:()=>openCompanyDetails(),'india-masters':()=>openIndiaMasters(),'india-home':()=>openIndiaHome(),dashboard:()=>openDashboardFigures(),coa:openOpeningBalances,currency:openCurrencies,period:openPeriodLocks}[button.dataset.companySetup]?.()));
      return true;
    }
  });
