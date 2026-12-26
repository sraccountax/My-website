  // R181: the base (General Ledger) currency of the open company; CAD for every Canadian company.
  const baseCur = () => {try{return String(companyAccess(authCache)?.currency||baseCur()).toUpperCase()}catch{return 'CAD'}};
  // ---------------------------------------------------------------------------------------------------------------
  // R157: company onboarding. A company created in the app opens this page until every step is marked complete;
  // the rest of Tegh stays locked meanwhile (the setup screens the steps lead to stay open). Companies created
  // before R157 have no onboarding and are never locked. The state is per company and kept on the server.
  // ---------------------------------------------------------------------------------------------------------------
  const R157_ICON={info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
    company:'<path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16"/><path d="M15 9h4a1 1 0 0 1 1 1v11"/><path d="M8 8h3M8 12h3M8 16h3"/><path d="M3 21h18"/>',
    chart:'<path d="M4 5h16M4 10h16M4 15h10M4 20h7"/><circle cx="18.5" cy="18" r="2.5"/>',
    tax:'<path d="M7 17 17 7"/><circle cx="7.5" cy="7.5" r="2"/><circle cx="16.5" cy="16.5" r="2"/><rect x="3" y="3" width="18" height="18" rx="4"/>',
    banks:'<path d="M3 10 12 4l9 6"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8"/><path d="M3 20h18"/>',
    imports:'<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
    team:'<circle cx="9" cy="8" r="3.2"/><path d="M3.5 20a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9" r="2.5"/><path d="M15.5 14.5A4.5 4.5 0 0 1 21 19"/>',
    template:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h5"/>',
    upload:'<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
    hand:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    check:'<path d="m5 12 5 5 9-10"/>',
    lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    spark:'<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>'
  };
  const r157Icon=(name,cls='')=>`<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${R157_ICON[name]||''}</svg>`;
  const R157_STEPS={
    company:{title:'Your company',short:'Company',get lead(){return indiaEdition()?'Name, address, financial year, GST registration and time zone. This step is complete once the company exists.':'Name, address, fiscal year, sales tax registration and time zone. This step is complete once the company exists; you can review the details at any time.'}},
    chart:{title:'Chart of accounts',short:'Chart of accounts',lead:'The list of general ledger accounts every transaction is posted to. Bring yours from another system, start from Tegh’s standard chart, or build it yourself.'},
    tax:{title:'Sales tax codes',short:'Tax codes',get lead(){return indiaEdition()?'GST codes (CGST + SGST or IGST) made from the GST rate rules you approve in India Masters, each linked to its GL accounts.':'The GST/HST, PST or QST codes on your invoices and bills, each linked to the GL accounts it posts to. Import them, start from Tegh’s Canadian codes, or create your own.'}},
    banks:{title:'Bank and card accounts',short:'Bank accounts',get lead(){return indiaEdition()?'The current, savings, cash credit and credit card accounts you will import statements for. Each one is linked to its own GL account.':'The chequing, savings and credit card accounts you will import statements for. Each one is linked to its own GL account.'}},
    imports:{title:'Bring in your data',short:'Data import',lead:'Customers, vendors, products, unpaid invoices and opening balances from your previous system. Import what you have; skip anything you will enter as you go.'},
    team:{title:'Team and invoices',short:'Team & invoices',lead:'Invite your bookkeeper or accountant and choose how your invoices look. If you work alone, mark this step complete.'}
  };
