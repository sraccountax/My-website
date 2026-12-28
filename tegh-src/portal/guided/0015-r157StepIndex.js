  function r157StepIndex(key){return (r157Cache.state?.order||Object.keys(R157_STEPS)).indexOf(key)}
  async function r157SetStep(step,complete,method=''){
    const result=await api('onboarding/step',{method:'POST',json:{step,complete,method:method||null}});
    r157Cache.state=result.onboarding;r157Apply();
    if(result.finished){toast('Setup complete','Every part of Tegh is now unlocked for this company.','success')}
    return result;
  }
  function r157DetectedText(key,d={}){
    const n=(v,one,many)=>`${Number(v||0)} ${Number(v||0)===1?one:many}`;
    if(key==='chart')return d.accounts?`Tegh sees ${n(d.accounts,'account','accounts')} in this company.`:'No accounts yet.';
    if(key==='tax')return d.taxCodes?`Tegh sees ${n(d.taxCodes,'active tax code','active tax codes')}.`:'No tax codes yet.';
    if(key==='banks')return d.bankAccounts?`Tegh sees ${n(d.bankAccounts,'bank or card account','bank or card accounts')}.`:'No bank or card accounts yet.';
    if(key==='imports')return `So far: ${n(d.customers,'customer','customers')}, ${n(d.vendors,'vendor','vendors')}, ${n(d.products,'product or service','products and services')}, ${n(d.imports,'completed import','completed imports')}.`;
    if(key==='team')return `${n(d.members,'person has','people have')} access to this company.`;
    return '';
  }
  function r157OptionCards(key,d={}){
    const card=(option,icon,title,text,cta,extra='')=>`<button type="button" class="r157-option" data-onb-option="${option}" ${extra}><span class="r157-option-icon">${r157Icon(icon)}</span><b>${title}</b><small>${text}</small><em>${cta} →</em></button>`;
    if(key==='company')return card('details','company','Review company details','Address, fiscal year, GST/HST number and time zone.','Open company details');
    if(key==='chart')return card('import','upload','Import your chart','A CSV or Excel file from your previous system. You can bring opening balances with it.','Open the importer')
      +card('template','template','Use Tegh’s standard chart',d.accounts?`This company already has ${Number(d.accounts)} accounts, so the template is not needed.`:'About 44 accounts: bank, receivables, payables, sales tax, payroll, equity, income and expenses, named for your country. Edit them any time.','Apply the template',d.accounts?'disabled':'')
      +card('manual','hand','Create accounts yourself','Add each account with its code, type and GIFI line on the Chart of Accounts screen.','Open Chart of Accounts');
    if(key==='tax')return card('import','upload','Import tax codes','A CSV file with one row per tax. Download the template to see the columns.','Choose a file')
      +card('template','template','Use Tegh’s Canadian codes',d.accounts?'One code per province and territory, plus GST only, with the right rates. Needs accounts 2100, 1100 and 2110.':'Set up the chart of accounts first: the codes post to its GST/HST and PST accounts.','Add the starter codes',d.accounts?'':'disabled')
      +card('manual','hand','Create tax codes yourself','Name each code, its rates and the GL accounts it posts to.','Open Tax Codes');
    if(key==='banks')return card('manual','banks','Add bank and card accounts','Name each account, its currency and its GL account. Statements are imported into these accounts.','Open Bank Accounts');
    if(key==='imports'){
      const tile=(type,label,count,hint)=>`<button type="button" class="r157-import-tile" data-onb-import="${type}"><b>${label}</b><small>${hint}</small>${count!==undefined?`<span>${Number(count||0)}</span>`:''}</button>`;
      return `<div class="r157-import-grid">${tile('customers','Customers',d.customers,'Names, emails, terms')}${tile('vendors','Vendors',d.vendors,'Suppliers and default accounts')}${tile('products_services','Products & services',d.products,'Items, prices, income accounts')}${tile('customer_invoices','Unpaid customer invoices',undefined,'Open invoices at your start date')}${tile('vendor_invoices','Unpaid vendor invoices',undefined,'Open bills at your start date')}${tile('opening_balances','Opening balances',undefined,'Trial balance at your start date')}${tile('employees','Employees',undefined,'For payroll')}</div>`;
    }
    if(key==='team')return card('users','team','Invite your team','Give your bookkeeper or accountant their own login with the right role.','Open User Management')
      +card('templates','template','Choose your invoice look','Logo colour, layout, payment instructions and footer.','Open Invoice Templates');
    return '';
  }
