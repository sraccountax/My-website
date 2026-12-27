  // Guided and Full Accounting are presentation layers over the same company
  // records. The preference is scoped by user + company and never posts or
  // mutates accounting data. Legacy `self` preferences migrate to Full Accounting.
  function experienceModeUser(){return authCache?.user?.id||authCache?.user?.email||'user'}
  function experienceModeLegacyKey(){return `tegh-experience-mode-v1:${experienceModeUser()}`}
  function experienceModeKey(targetCompanyId=companyId()||'new-company'){return `tegh-experience-mode-v2:${experienceModeUser()}:${targetCompanyId||'new-company'}`}
  /* R225 (owner): Guided mode is for Canadian companies only. Its screens and words follow Canadian rules (GST/HST, CRA, GIFI).
     A company in any other country, or on the India edition, always uses Full Accounting. A company with no country yet is treated as Canadian (older companies). */
  function guidedAllowed(){if(countryValue('guidedBlocked',false))return false;let co=null;try{co=companyAccess(authCache)}catch{}const country=co?.country;return !country||countryIsCanada(country)}
  function guidedBlockedNote(){let co=null;try{co=companyAccess(authCache)}catch{}const where=countryValue('guidedBlockedWhere','')||(co?.country?`Companies in ${co.country}`:'Companies outside Canada');return `Guided mode is for Canadian companies. ${where} use Full Accounting.`}
  function normalizeExperienceMode(mode){return mode==='self'?'accountant':(['owner','accountant'].includes(mode)?mode:'')}
  function experienceMode(){
    // IN-1: guided (owner) mode's screens and words are Canadian (GST/HST, CRA). The India edition uses the full
    // accounting screens until India guided content exists.
    if(!guidedAllowed()){document.documentElement.dataset.bookkeepingMode='full-accounting';return 'accountant'}
    try{
      const key=experienceModeKey(),stored=localStorage.getItem(key)||'',normalized=normalizeExperienceMode(stored);
      if(normalized){if(stored!==normalized)localStorage.setItem(key,normalized);document.documentElement.dataset.bookkeepingMode=normalized==='owner'?'guided':'full-accounting';return normalized}
      const legacy=normalizeExperienceMode(localStorage.getItem(experienceModeLegacyKey())||'');
      if(legacy){localStorage.setItem(key,legacy);document.documentElement.dataset.bookkeepingMode=legacy==='owner'?'guided':'full-accounting';return legacy}
    }catch{}
    // The full accounting shell is already the product default when no
    // preference exists; expose that real state instead of a contradictory
    // "Choose Mode" label in navigation and profile controls.
    document.documentElement.dataset.bookkeepingMode='full-accounting';return 'accountant';
  }
  function setExperienceMode(mode){const normalized=normalizeExperienceMode(mode);if(!normalized)throw Error('Choose Guided or Full Accounting.');if(normalized==='owner'&&!guidedAllowed())throw Error(guidedBlockedNote());localStorage.setItem(experienceModeKey(),normalized);if(localStorage.getItem(experienceModeKey())!==normalized)throw Error('This browser could not save your mode preference.');document.documentElement.dataset.bookkeepingMode=normalized==='owner'?'guided':'full-accounting';return normalized}
  function guidedConfidenceBand(value){const n=Number(value||0);return n>=90?'high':n>=70?'medium':'low'}
  function guidedConfidenceLabel(value){const band=guidedConfidenceBand(value);return band==='high'?'High confidence':band==='medium'?'Needs a quick check':'Needs your help'}
  function guidedPlainAccount(account){if(!account)return 'another category';const name=String(account.name||'').replace(/\s*&\s*/g,' and ');return name||'another category'}
  function guidedPending(w){return (w.bankTransactions||[]).filter(tx=>tx.status==='pending').sort((a,b)=>{const ab=guidedConfidenceBand(a.confidence),bb=guidedConfidenceBand(b.confidence),rank={low:0,medium:1,high:2};return rank[ab]-rank[bb]||String(b.transactionDate||'').localeCompare(String(a.transactionDate||''))})}
  function guidedBankCoverage(w) {
    const through = new Map();
    function record(accountId, date) {
      const day = String(date || '').slice(0, 10);
      if (accountId && day > (through.get(accountId) || '')) through.set(accountId, day);
    }
    for (const bank of w.bankAccounts || []) record(bank.id, bank.lastReconciledDate);
    for (const reconciliation of w.reconciliations || []) {
      if (['complete', 'completed', 'closed', 'reconciled'].includes(String(reconciliation.status || '').toLowerCase()))
        record(reconciliation.bankAccountId, reconciliation.periodEnd);
    }
    const activity = (w.bankTransactions || []).filter(tx => !['duplicate', 'excluded'].includes(tx.status));
    const outstanding = activity.filter(tx => {
      const end = through.get(tx.bankAccountId);
      return !end || !tx.transactionDate || String(tx.transactionDate).slice(0, 10) > end;
    });
    return {activity, outstanding};
  }
  function guidedCheckup(w){
    const summary=w.summary||{},pending=guidedPending(w),duplicates=(w.bankTransactions||[]).filter(tx=>tx.status==='duplicate').length;
    const coverage = guidedBankCoverage(w);
    const checks=[
      {id:'opening',label:'Starting balances',detail:w.openingBalanceStatus?.posted?'Opening balances have been posted.':'Review the Chart of Accounts and opening balances.',ok:!!w.openingBalanceStatus?.posted,action:'opening'},
      {id:'bank-review',label:'Statement transactions',detail:pending.length?`${pending.length} imported transaction${pending.length===1?'':'s'} still need a decision.`:'All imported transactions have been reviewed.',ok:pending.length===0,action:'review'},
      {id:'duplicates',label:'Duplicate statement lines',detail:duplicates?`${duplicates} duplicate line${duplicates===1?'':'s'} were identified for review.`:'No unresolved duplicate statement lines are affecting the books.',ok:duplicates===0,info:duplicates>0,action:'bank'},
      {id:'ledger',label:'Trial balance',detail:Number(summary.ledgerDifferenceCents||0)===0?'Debits equal credits.':'The ledger is out of balance and needs review.',ok:Number(summary.ledgerDifferenceCents||0)===0,action:'trial'},
      {id:'receivables',label:'Customer control',detail:!summary.receivableControlApplicable||Number(summary.receivableDifferenceCents||0)===0?'Customer subledger agrees with the control account.':'Customer balances do not agree with Accounts Receivable.',ok:!summary.receivableControlApplicable||Number(summary.receivableDifferenceCents||0)===0,action:'receivables'},
      {id:'payables',label:'Vendor control',detail:!summary.payableControlApplicable||Number(summary.payableDifferenceCents||0)===0?'Vendor subledger agrees with the control account.':'Vendor balances do not agree with Accounts Payable.',ok:!summary.payableControlApplicable||Number(summary.payableDifferenceCents||0)===0,action:'payables'},
      // R162: a reconciliation passes only when it reaches the latest bank activity; an old one no longer ticks the current month.
      {id:'reconcile',label:'Bank reconciliation',detail:!coverage.activity.length?'No imported statement activity to reconcile.':coverage.outstanding.length?'Bank activity extends beyond the completed reconciliation for its account.':'Reconciliations cover the latest activity in each bank account.',ok:coverage.outstanding.length===0,action:'reconcile'},
    ];
    return checks;
  }
  function guidedAction(action){
    const owner=experienceMode()==='owner';
    const map={upload:()=>owner?openGuidedStatementUploadModal():openBankImports(),review:()=>openBankReconciliation('','','','post'),bank:()=>openBankReconciliation('','','','match'),reconcile:()=>openBankReconciliationCompletion(),invoices:()=>openInvoices(),bills:()=>openBills(),newInvoice:()=>openCustomerInvoice(),opening:()=>openOpeningBalances(),trial:()=>openPeriodTrialBalance('general-ledger','Reports'),receivables:()=>openAgeing('receivable','Reports'),payables:()=>openAgeing('payable','Reports'),profit:()=>openFinancialReport('profit-loss'),balance:()=>openFinancialReport('balance-sheet'),cash:()=>openCashFlow(),reports:()=>openReportsDashboard(),monthEnd:()=>openGuidedMonthEnd(),statements:()=>openGuidedStatements()};map[action]?.();
  }
  function guidedMonthLabel(){return new Date().toLocaleDateString('en-CA',{month:'long',year:'numeric'})}
  function guidedCompanyCard(w){
    const org=w.organization||{};return `<article class="tegh-guided-card tegh-guided-company"><header><span>✓</span><div><small>Company setup</small><h3>${esc(org.name||'Your company')}</h3></div></header><div class="tegh-guided-complete"><b>Setup complete</b><span>Your company is ready for guided bookkeeping. Tegh keeps the accounting structure underneath.</span></div><button data-guided-add-company>Add Another Company →</button></article>`;
  }
  function guidedCategoryLegend(){return `<div class="tegh-guided-category-legend"><span><b>Expense</b>Rent, supplies, software, advertising</span><span><b>Income</b>Sales and other business income</span><span><b>Asset / Advance</b>Equipment, prepaid costs and deposits</span><span><b>Liability</b>Loans, financing and amounts owed</span><span><b>Owner / Shareholder</b>Contributions, drawings and advances</span></div>`}
  function guidedTaskState(w){
    const today=todayIso(),currency=w.organization?.currency||baseCur(),pending=guidedPending(w);
    const {activity:bankActivity, outstanding} = guidedBankCoverage(w);
    const openInvoices=(w.invoices||[]).filter(item=>!['paid','void','cancelled','draft'].includes(String(item.status||''))&&Number(item.balanceCents||0)>0);
    const openBills=(w.bills||[]).filter(item=>!['paid','void','cancelled','draft'].includes(String(item.status||''))&&Number(item.balanceCents||0)>0);
    const dueCutoff=addDaysIso(today,30),dueBills=openBills.filter(item=>item.dueDate&&String(item.dueDate).slice(0,10)<=dueCutoff);
    const reconciliationDue = pending.length === 0 && outstanding.some(tx => tx.status === 'posted');
    const tasks=[];
    if(pending.length)tasks.push({id:'review',tone:'attention',eyebrow:'Banking',title:`${pending.length} Transaction${pending.length===1?'':'s'} To Post`,value:'',copy:'Tell Tegh what each bank transaction was for, then post it.',action:'review',label:'Open Match and Post'});
    else if(!bankActivity.length)tasks.push({id:'upload',tone:'next',eyebrow:'Banking',title:'Upload Bank Statement',value:'XLSX preferred · CSV supported',copy:'Upload a structured bank or credit-card export. Use Bank Statement Converter first for PDFs.',action:'upload',label:'Upload Statement'});
    if(openInvoices.length)tasks.push({id:'invoices',tone:'money-in',eyebrow:'Money In',title:`${openInvoices.length} Unpaid Customer Invoice${openInvoices.length===1?'':'s'}`,value:money(openInvoices.reduce((sum,row)=>sum+Number(row.balanceCents||0),0),currency),copy:'See what customers still owe and follow up when needed.',action:'invoices',label:'View Invoices'});
    if(dueBills.length)tasks.push({id:'bills',tone:'money-out',eyebrow:'Money Out',title:`${dueBills.length} Bill${dueBills.length===1?'':'s'} to Pay`,value:money(dueBills.reduce((sum,row)=>sum+Number(row.balanceCents||0),0),currency),copy:'Supplier bills that are overdue or due in the next 30 days.',action:'bills',label:'Review Bills'});
    if(reconciliationDue)tasks.push({id:'reconcile',tone:'attention',eyebrow:'Banking',title:'Bank Reconciliation',value:'',copy:'At least one bank account has posted activity beyond its completed reconciliation.',action:'reconcile',label:'Continue'});
    return {tasks,pending,openInvoices,dueBills,reconciliationDue,bankActivity,currency};
  }
  function guidedTaskCardMarkup(task,canWrite=true){
    const restricted=!canWrite&&task.action==='upload';
    return `<article class="tegh-guided-task is-${esc(task.tone||'next')}" data-guided-task-card="${esc(task.id)}"><header><span>${esc(task.eyebrow||'Next')}</span><i aria-hidden="true">${task.id==='review'?'↕':task.id==='upload'?'↥':task.id==='invoices'?'↗':task.id==='bills'?'↙':'✓'}</i></header><h3>${esc(task.title)}</h3>${task.value?`<strong>${esc(task.value)}</strong>`:''}<p>${esc(task.copy)}</p><button type="button" class="primary" data-guided-task-action="${esc(task.action)}" ${restricted?'disabled aria-disabled="true" title="View Only access cannot upload statements."':''}>${restricted?'View Only':`${esc(task.label)} →`}</button></article>`;
  }
  function openGuidedBookkeeping(){
    /* R225: Guided Home is for Canadian companies only; others open the Full Accounting dashboard. */if(!guidedAllowed())return openDashboard();{const mark=showPage.seq||0;if(onboardingGate(()=>{if(!homeOpenedAway(mark))openGuidedBookkeeping()}))return} // R228 V-60setTimeout(()=>r157ShowBankStart(),1400);
    cancelCoreRouting();collapseOther(null);activeModule='';coreModule='';
    showPage('guided-bookkeeping','Guided Home','What needs your attention today.',async body=>{
      mountCompanyFeed();
      const [w,a]=await Promise.all([workspace(),auth()]),state=guidedTaskState(w),access=companyAccess(a)||{},canWrite=['owner','admin','editor','bookkeeper'].includes(String(access.role||'')),firstName=String(a.user?.displayName||'').trim().split(/\s+/)[0],hour=new Date().getHours(),greeting=hour<12?'Good morning':hour<17?'Good afternoon':'Good evening',attention=state.tasks.length;
      body.innerHTML=`<section class="tegh-guided-home-head"><div><span>Guided bookkeeping</span><h2>${esc(greeting)}${firstName?`, ${esc(firstName)}`:''}</h2><p>${attention?`<b>${attention}</b> thing${attention===1?'':'s'} need${attention===1?'s':''} your attention.`:'Your day-to-day bookkeeping is clear.'}</p></div><div class="tegh-guided-home-status ${attention?'attention':'clear'}"><b>${attention||'✓'}</b><span>${attention?'Needs attention':'Up to date'}</span></div></section>
      <section class="r163-home-statements" data-r163-home-statements><div><small data-r163-home-eyebrow>Start here · Bank statements</small><h3>Upload your bank statements, month by month</h3><p data-r163-home-progress>Tegh groups the transactions, suggests where each group goes, posts them when you confirm and reconciles the month.</p></div><button type="button" class="srp-btn" data-r163-home-open>Upload a bank statement</button></section>
      ${attention?`<section class="tegh-guided-task-grid" aria-label="Bookkeeping tasks">${state.tasks.map(task=>guidedTaskCardMarkup(task,canWrite)).join('')}</section>`:`<section class="tegh-guided-up-to-date"><span>✓</span><div><h3>You're Up to Date</h3><p>No imported transactions awaiting review, due bills, outstanding customer invoices or bank reconciliation tasks currently need action.</p></div></section>`}
      <section class="tegh-guided-shortcuts"><div><small>Useful shortcuts</small><h3>Anything else?</h3></div><nav>${canWrite?'<button type="button" data-guided-shortcut="newInvoice">New Invoice</button>':''}${canWrite&&state.bankActivity.length?'<button type="button" data-guided-shortcut="upload">Upload Statement</button>':''}<button type="button" data-guided-shortcut="reports">Reports</button><button type="button" data-guided-shortcut="monthEnd">Month-End Checklist</button></nav></section>
      <section class="tegh-guided-help-strip"><span>T</span><div><b>New to Tegh?</b><p>Ask Tegh for a walkthrough when you need it. Guidance stays out of the way while you work.</p></div><button type="button" data-guided-ask-tegh>Ask Tegh</button></section>`;
      $$('[data-guided-task-action]',body).forEach(button=>button.onclick=()=>guidedAction(button.dataset.guidedTaskAction));
      $('[data-r163-home-open]',body).onclick=()=>openGuidedStatements();
      api('guided/statement-months',{noCache:true}).then(r=>{const node=$('[data-r163-home-progress]',body),button=$('[data-r163-home-open]',body);if(!node||!button||!r?.months)return;
        const n=r.months.filter(m=>!['empty','covered'].includes(m.status)).length,done=r.months.filter(m=>m.status==='reconciled').length,resume=r.resume||{};
        if(n||resume.uploaded)node.textContent=`${n} of ${r.months.length} months uploaded for the ${r.fiscalYear.label.toLowerCase()} · ${done} reconciled.`;
        const text=guidedResumeText(resume);if(text){button.textContent=text.button;if(resume.uploaded){$('[data-r163-home-eyebrow]',body).textContent='Continue where you left off';node.textContent+=' '+text.detail}}
        button.onclick=()=>guidedResumeOpen(resume)}).catch(()=>{});
      $$('[data-guided-shortcut]',body).forEach(button=>button.onclick=()=>guidedAction(button.dataset.guidedShortcut));
      $$('[data-guided-ask-tegh]',body).forEach(button=>button.onclick=()=>openExplicitTeghAssistant('Show me the safe guidance and registered workflows available on this screen.'));
    },{module:'Home',back:null,route:'guided-bookkeeping'});
  }
  function guidedModalShell(className,title,copy=''){
    const previousFocus=document.activeElement,guided=experienceMode()==='owner',homeLabel=guided?'Guided Home':'Banking',modeLabel=guided?'Guided Bookkeeping':'Full Accounting';
    const scrim=document.createElement('div');scrim.className=`srp-modal-scrim ${className||''}`;scrim.dataset.teghRouteOwnedOverlay='1';scrim.setAttribute('role','dialog');scrim.setAttribute('aria-modal','true');scrim.setAttribute('aria-label',title);scrim.innerHTML=`<section class="srp-modal tegh-guided-modal"><header class="tegh-guided-modal-head"><div><nav class="tegh-guided-breadcrumb" aria-label="${esc(modeLabel)} navigation"><button type="button" data-guided-home-link>${esc(homeLabel)}</button><span aria-hidden="true">›</span><span>${esc(title)}</span></nav><small>${esc(modeLabel)}</small><h2>${esc(title)}</h2>${copy?`<p>${esc(copy)}</p>`:''}</div><button type="button" data-guided-modal-close aria-label="Close">×</button></header><div data-guided-modal-body></div></section>`;document.body.append(scrim);document.body.classList.add('srp-modal-open');
    const body=$('[data-guided-modal-body]',scrim),focusables=()=>$$('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],summary',scrim).filter(node=>!node.hidden&&node.getClientRects().length),close=(restoreFocus=true)=>{if(!scrim.isConnected)return;scrim.removeEventListener('keydown',onKey);scrim.remove();repairScrollLock();if(restoreFocus&&previousFocus?.isConnected)previousFocus.focus?.()},onKey=event=>{if(event.key==='Escape'){event.preventDefault();close();return}if(event.key!=='Tab')return;const nodes=focusables();if(!nodes.length){event.preventDefault();return}const first=nodes[0],last=nodes.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}};
    scrim.__teghClose=close;
    body.addEventListener('change',event=>{const field=event.target;if(field?.matches?.('input:not([data-guided-select]):not([data-guided-select-all]),select,textarea'))scrim.dataset.guidedDirty='1'});
    body.addEventListener('input',event=>{const field=event.target;if(field?.matches?.('input:not([data-guided-select]):not([data-guided-select-all]),textarea'))scrim.dataset.guidedDirty='1'});
    scrim.addEventListener('keydown',onKey);
    $('[data-guided-modal-close]',scrim).onclick=close;
    $('[data-guided-home-link]',scrim).onclick=()=>{if(scrim.dataset.guidedDirty==='1'&&!window.confirm(`You have changes that have not been posted or saved. Return to ${homeLabel} and discard them?`))return;close();setTimeout(guided?openGuidedBookkeeping:()=>moduleDashboard('Banking'),0)};
    requestAnimationFrame(()=>$('[data-guided-modal-close]',scrim)?.focus());
    return {scrim,body,close,clearDirty:()=>{scrim.dataset.guidedDirty='0'}};
  }
  async function guidedExtractStatement(file,onProgress,context={}){
    const ext=String(file?.name||'').split('.').pop().toLowerCase();
    if(ext==='pdf'){const mod=await import('./tegh-bank-converter-v5990.js?v=5990-r164-tegh');return await mod.extractAndReview(file,{...context,onProgress})}
    if(ext==='xlsx'||ext==='xls'){const mod=await import('./spreadsheetStatementImport-R-lkb343-v211.js?v=4600');return await mod.extractSpreadsheetStatement(file,onProgress)}
    return null;
  }
