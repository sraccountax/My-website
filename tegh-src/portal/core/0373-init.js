  function init(){
    let activated=false;
    const activate=()=>{
      if(activated)return;
      const app=document.querySelector('.app');
      if(!app)return;
      activated=true;
      document.addEventListener('change',event=>{if(event.target?.matches?.('.book-context select,[data-utility-company]')){if(!canLeaveClientScope('another company')){event.preventDefault();event.stopImmediatePropagation();event.target.value=companyId();return}clearClientScope();authLoadedAt=0;setTimeout(()=>{authCache=null;location.replace('/app.html')},0)}},true);
      document.addEventListener('click',event=>{const button=event.target.closest?.('[data-r17-signout],[data-shell-signout],[data-utility-signout],[data-utility-icon="signout"],[data-r17-appearance],[data-r17-account]');if(!button)return;event.preventDefault();event.stopImmediatePropagation();const menu=button.closest('details')||(window.TeghOverlayManager?.active?.matches?.('[data-r17-profile]')?window.TeghOverlayManager.active:null);if(menu?.tagName==='DETAILS')menu.open=false;window.TeghOverlayManager?.close?.(menu,false);if(button.matches('[data-r17-appearance]'))openTeghPreferences();else if(button.matches('[data-r17-account]'))openAccount();else void triggerTeghSignOut()},true);
      const externalLogout=()=>{clearClientScope();authCache=null;authLoadedAt=0;location.replace('/app.html?signed-out=1')};
      try{const channel=new BroadcastChannel('tegh-session');channel.addEventListener('message',event=>{if(event.data?.type==='logout')externalLogout()})}catch{}
      window.addEventListener('tegh:entitlements-changed',()=>{clearClientScope();authCache=null;authLoadedAt=0;location.replace('/app.html')});
      installGlobalTeghLauncherRemoval();if(!document.documentElement.dataset.teghExplicitPrompt){document.documentElement.dataset.teghExplicitPrompt='1';window.addEventListener('tegh:ask-prompt',event=>openExplicitTeghAssistant(String(event.detail?.question||'')))}pruneTopBar();installNavigationDelegation();installPayrollSetupReturnRepair();ensureSidebarBrand();installRequiredSidebarToggle();installNavigation();installBell();installGlobalSearch();installBookkeepingTopButton();installProfileMenuActions();applyTeghPreferences();applyFinancialTableSemantics();removeLegacyTopQuickActions();installQuickKeys();interceptRateLinks();installHistoryRouting();const initialRoute=historyRouteFromLocation()||(/(?:^#|&)tegh-open=/.test(location.hash)?'menu':'');if(!initialRoute&&!customPage){if(experienceMode()==='owner'&&companyId())openGuidedBookkeeping();else openDashboard()}queueEnhance();scheduleMaintenance();scheduleNativeAgentOpportunistic();
      // The header is CSS-hidden until the withdrawn controls are gone, so it is
      // revealed only once, after the first prune has actually run.
      document.documentElement.dataset.srpHeaderReady='1';
      // Observe the signed-in app only. Never observe document.body here: the
      // company-creation and sign-in shells are intentionally outside portal
      // enhancement and must not trigger recursive UI mutation work.
      const observer=new MutationObserver(mutations=>{mutations.forEach(mutation=>[...mutation.addedNodes].forEach(node=>{if(node instanceof Element)queueEnhance(node)}))});observer.observe(app,{childList:true,subtree:true});enhanceObserver=observer;
      // R120: floating filter panels (details.tegh-popover) close on an outside click or Escape.
      document.addEventListener('click',event=>{$$('details.tegh-popover[open]').forEach(menu=>{if(!menu.contains(event.target))menu.open=false})});document.addEventListener('keydown',event=>{if(event.key==='Escape')$$('details.tegh-popover[open]').forEach(menu=>menu.open=false)});
      window.addEventListener('tegh:page-rendered',event=>{const page=event.detail?.page;try{installDocumentTabs(event.detail)}catch(error){console.error('Document tabs unavailable',error)}applyRecentImportBatch(page);enhanceReportColumns(page);queueEnhance(page||document)});
      window.addEventListener('storage',e=>{if(e.key==='tegh:logout')externalLogout();else if(e.key===null){/* R168: a company change in another tab no longer reloads this one; each tab keeps its own company. */clearClientScope();authCache=null;authLoadedAt=0;quickActionCatalogueCache={key:'',items:[],raw:[]};location.replace('/app.html')}else if(e.key===quickActionPreferenceKey()){window.dispatchEvent(new CustomEvent('tegh:quick-actions-changed',{detail:{actionIds:quickActionIds(),external:true}}))}});
    };
    if(document.querySelector('.app')){activate();return}
    const root=document.getElementById('root')||document.body;
    const bootObserver=new MutationObserver(()=>{if(document.querySelector('.app')){bootObserver.disconnect();activate()}});
    bootObserver.observe(root,{childList:true,subtree:true});
  }
  init();
    // R137: after a company is created, open Tax Codes so the owner sets up the taxes first.
  try{if(sessionStorage.getItem('tegh-r137-open')==='tax-codes'){sessionStorage.removeItem('tegh-r137-open');let tries=0;const go=()=>{if(document.querySelector('.sidebar')&&typeof openTaxCodes==='function'){openTaxCodes();return}if(++tries<40)setTimeout(go,300)};setTimeout(go,1500)}}catch{}
  /* R151: the sidebar menu scrolls with the mouse wheel and trackpad every time.
     Right after choosing a menu item the browser could keep a stale scroll target,
     so the first scroll over the menu was lost ("the sidebar does not scroll").
     A wheel over the menu now moves the menu itself by exactly the wheel amount.
     The listener is on the sidebar only, so the rest of the app keeps native
     scrolling; an inner list that can still scroll keeps the event. */
  (function sidebarWheel(){
    const bind=()=>{const aside=document.querySelector('aside.sidebar');if(!aside||aside.dataset.r151Wheel)return;aside.dataset.r151Wheel='1';
      aside.addEventListener('wheel',event=>{if(event.defaultPrevented||event.ctrlKey||event.metaKey)return;const nav=event.target?.closest?.('nav');if(!nav||!aside.contains(nav))return;
        const max=nav.scrollHeight-nav.clientHeight;if(max<=1)return;
        for(let el=event.target;el&&el!==nav;el=el.parentElement){const st=getComputedStyle(el);if(/auto|scroll/.test(st.overflowY)&&el.scrollHeight>el.clientHeight+1&&((event.deltaY>0&&el.scrollTop<el.scrollHeight-el.clientHeight-1)||(event.deltaY<0&&el.scrollTop>1)))return}
        let dy=event.deltaY;if(event.deltaMode===1)dy*=40;else if(event.deltaMode===2)dy*=nav.clientHeight;if(!dy||Math.abs(event.deltaX)>Math.abs(event.deltaY))return;
        const next=Math.max(0,Math.min(max,nav.scrollTop+dy));if(next===nav.scrollTop)return;
        event.preventDefault();const prev=nav.style.scrollBehavior;nav.style.scrollBehavior='auto';nav.scrollTop=next;nav.style.scrollBehavior=prev;
      },{passive:false});};
    bind();document.addEventListener('DOMContentLoaded',bind);setInterval(bind,2000);
  })();
  return {
    isIndiaEdition:()=>countryValue('edition','CA')==='IN', // R192: read by the advanced screens
    listReports:()=>visibleReportCatalog().map(item=>item.name), // R192: the reports this user can open here
    baseCurrency: baseCur, // R181: base currency of the open company (CAD for Canadian companies)
    openDocumentEditor,openInvoiceDetails,openDocumentView,editInvoice:id=>openDocumentEditor('customer',{editId:id,editType:'invoice'}),
    // R153: short names of the user's companies, for labelling report lines when several companies are selected.
    companyLabels:()=>Object.fromEntries((authCache?.companies||[]).map(company=>[String(company.id),{short:String(company.shortName||company.name||''),name:String(company.name||'')}])),
    // R153: open a report from the Reports catalog by its name (used by the report menus and tests).
    openReport:name=>{const item=visibleReportCatalog().find(entry=>entry.name===name);if(!item)throw Error(`Report not available: ${name}`);return item.action()},
    openWorkspaceSearch,triggerTeghSignOut,switchBookkeepingMode,openDashboard,openAgentCenter,openPayrollTaxCenter,openMonthEndClose,openNativeAgentSettings,openDocumentIntake,openCollectionDrafts,openBookkeepingWorkspace,openGuidedBookkeeping,openGuidedTransactionQueue,openGuidedMonthEnd,openModule:moduleDashboard,getPageContext,openReports:openReportsDashboard,openAdvancedDashboard,returnFromAdvanced,
    invokeMenuAction,getModuleNavigationSections:(module)=>Object.fromEntries(Object.entries(moduleSections[module]||{}).map(([group,names])=>[group,names.map(name=>({id:menuActionId(module,name),name}))])),
    openVoidTransaction,openVoidRegister,openImportedTransactions,
    refreshNavigation:()=>applyNavigationLayout(teghPreferences().navigationLayout),
    openInsights,openInvoiceIntelligence,openTeghPreferences,openWorkspacePreferences,openRequestedDownloads,openAccount,openCreateCompany,openBookkeepingModeSettings,openCompanySetup,openReleaseAdministration,openSiteReleaseSettings,openClientDashboardDemo,transitionAfterCompanyDeletion,openPlatformAdmin,openQaGuardian,openPlatformFeatureControl,openModulesAccess,openCommandCentre,openAdvancedReconciliation,openExplicitTeghAssistant,openFinancialAnalyst,openFlexibleCashForecast,openFinancialReport,openGlAccountLedger,openTaxCodes,openTaxCodeReport,openDashboardFigures,openProducts,openInventoryReport,openLedgers,openDayBook,openAgeing,openBackup,openUsers,openRates,openSupport,openFaq,
    openIntegrity,openAuditHistory,openOpeningBalances,openDataImport,openGifiReport,openGifiMapping,openVendors,openBills,openPayments,openBankReview,openFinancialAccounts,openBankReconciliation,openBankImports,openBankTransfers,openPeriodTrialBalance,
    openExpenseVouchers,openManualJournals,openPayrollManager,openPayrollQuickCalculator,openPayrollRemittance,openInvoiceTemplates,openTutorial:openTutorialHub,openIntroTutorial:openTutorial,openWelcome:openWelcomeScreen,
    openCreateTestCompany:()=>openCreateCompany({testMode:true}),
    openPayrollHistory,openPayrollVerification,openCompany:openCompanyDetails,
    openCustomers,openCustomerInvoice,openInvoiceDetails,
    quickCreateCustomer:()=>new Promise(resolve=>openQuickEntityPopup('customer',resolve)),
    quickCreateVendor:()=>new Promise(resolve=>openQuickEntityPopup('vendor',resolve)),
    quickCreateItem:()=>new Promise(resolve=>openQuickEntityPopup('item',resolve)),
    openInvoice:(options={})=>openCustomerInvoice(options),openRegisteredAction:navigateRegisteredAction,
    openAccountingNotes:(side,kind,sourceId,focusNoteId)=>openAccountingNotes(side==='vendor'?'vendor':'customer',String(kind||''),String(sourceId||''),String(focusNoteId||''),focusNoteId?false:null),
    openInvoices,
    // R122: report row actions.
    openSourceRecord,openDayBookEntry,openLedgers,
    openAccountLedger:async(codeOrId)=>{const w=await workspace(),key=String(codeOrId||''),account=(w.accounts||[]).find(a=>String(a.id)===key||String(a.code)===key);if(!account){toast('Account unavailable','This account is not in the current company.','error');return}openGlAccountLedger(account.id,'Reports')},
    openBankTransactionsWorkspace:(bankId,start,end,mode,ids)=>openBankReconciliation(String(bankId||''),String(start||''),String(end||''),mode==='match'?'match':'post',ids||[]),
    openReconcileAccount:()=>openBankReconciliationCompletion(),
    openClientViewLinks,
    // R129: edit an unposted, unmatched bank line from the Transactions Report.
    editBankTransaction:async payload=>{const result=await api('bank-transactions/edit',{method:'POST',json:payload});if(result?.changed!==false)toast('Bank Transaction Updated','The change is saved and recorded in the audit trail.','success');await refreshAfterCommittedMutation(()=>openWorkspaceReport('bank-transactions',{...lastBankReportContext}),'bank-transactions');return result},
    openBankImport:()=>openCurrentStatementImporter(),
    // R157.
    openOnboarding,openTeghTour,loadOnboarding,
    openReconciliation:()=>openBankReconciliation(),
    // R187.
    salesTaxName:()=>canadaCompany()?'GST/HST':countryValue('salesTaxName','sales tax'),canadaCompany,openSourceRecord,openWorldPayroll,openJournalEntry,openInterbankJournal,openReportsDashboard,openBankReconciliationCompletion,openBankReconciliationReport,openDocumentEditor,openDocumentView,openGifiReport,openDayBook,openIndiaMasters,openGstSummary,openGstReturns,openIndiaPayroll,openIndiaGstSetup,openIndiaTaxSetup,openIndiaPayrollSetup,openIndiaTds,openIndiaHome,openIndiaHelp,openCompanyDetails,openCompanySetup,openCustomers,
    openGuidedStatements,openGuidedMapping,openConnectAccountant,
    openTradeDocuments, // R213
    openInventory,openInventoryReport,openProductActivityReport, // R214 (R218: Product Activity has its own name)
    openOrders, // R216
    toast, // R218: visible messages for add-on modules
    quickActions:quickActionService
  };
})();
window.TeghPortal=TeghPortal;
window.TeghQuickActions=TeghPortal.quickActions;

// R161: long tables show their rows in steps. A register or report with thousands of lines (5,000 invoices) took
// 45-75 seconds to open because the browser laid out every row, several times over, before the page could be used.
// A table with more than 300 body rows now shows the first 250 and offers "Show 250 more" and "Show all"; the rows
// stay in the page (hidden), so search, totals, the "x of y shown" count, exports and printing still cover every row.
// The highlighted row of a deep link is always shown. Tables that must stay whole carry data-r161-all.
(()=>{
  const STEP=250,MIN=300,fmt=n=>Number(n).toLocaleString('en-CA');
  function holder(table){return table.closest('.srp-table-wrap,.table-wrap,.tegh-table-scroll')||table}
  function footer(table,shown,total){
    // Inside the table's wrapper when it has one, so a screen that replaces the wrapper also removes the bar.
    const host=holder(table),inside=host!==table;let bar=inside?host.querySelector(':scope > .r161-more-rows'):(host.nextElementSibling?.matches?.('.r161-more-rows')?host.nextElementSibling:null);
    if(shown>=total){bar?.remove();return}
    if(!bar){bar=document.createElement('div');bar.className='r161-more-rows';bar.setAttribute('role','status');if(inside)host.append(bar);else host.after(bar);
      bar.addEventListener('click',event=>{const button=event.target.closest('button[data-r161-show]');if(!button)return;const t=bar._table;if(!t?.isConnected)return;
        const all=button.dataset.r161Show==='all';t.dataset.r161Shown=String(all?t.tBodies[0].rows.length:Number(t.dataset.r161Shown||STEP)+STEP);apply(t);window.TeghActivityShell?.refresh?.();})}
    bar._table=table;const more=Math.min(STEP,total-shown);
    bar.innerHTML=`<span>Showing ${fmt(shown)} of ${fmt(total)} rows</span><button type="button" class="srp-btn secondary" data-r161-show="more">Show ${fmt(more)} more</button><button type="button" class="srp-btn secondary" data-r161-show="all">Show all ${fmt(total)}</button>`;
  }
  function apply(table){
    if(!table.isConnected||table.closest('[data-r161-all]'))return;
    const body=table.tBodies[0];if(!body)return;const rows=body.rows,total=rows.length;
    let shown=Number(table.dataset.r161Shown||0);
    if(!shown){if(total<=MIN){return}shown=STEP}
    const focus=body.querySelector(':scope > tr.srp-focus-row');if(focus){const at=[...rows].indexOf(focus);if(at>=shown)shown=Math.ceil((at+1)/STEP)*STEP}
    shown=Math.min(shown,total);table.dataset.r161Shown=String(shown);
    for(let i=0;i<total;i++){const hide=i>=shown;if(rows[i].classList.contains('r161-more')!==hide)rows[i].classList.toggle('r161-more',hide)}
    footer(table,shown,total);
  }
  const observer=new MutationObserver(list=>{const tables=new Set();
    for(const m of list){if(m.type!=='childList')continue;const t=m.target.nodeType===1&&m.target.closest?.('table');if(t)tables.add(t);
      for(const node of m.addedNodes){if(node.nodeType!==1)continue;if(node.tagName==='TABLE')tables.add(node);else if(node.firstElementChild&&node.getElementsByTagName)for(const x of node.getElementsByTagName('table'))tables.add(x)}}
    tables.forEach(apply)});
  observer.observe(document.documentElement,{childList:true,subtree:true});
})();
