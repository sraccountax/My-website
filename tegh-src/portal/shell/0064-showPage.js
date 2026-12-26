  function homeOpenedAway(mark){return (showPage.awaySeq||0)>mark} // R228 V-60: a screen other than home was shown after `mark`
  function showPage(id,title,description,render,options={}){if(indiaEdition()&&!showPage.inSwept){showPage.inSwept=true;queueMicrotask(()=>inRewrite(document.body))} // R192: wording already on the page before the India observer saw it

    // R157: while onboarding is incomplete only the setup screens open; anything else shows the onboarding page.
    if(r157Locked()&&!r157Allowed(id)){openOnboarding({blocked:title});return}
    setTimeout(r157ReturnBar,60);
    if(teghBankMutation?.active){toast('Posting in progress','Finish or verify this operation before leaving the current company workspace.','warning');return}
    observeClientScope();
    $$('[data-scope-notice]').forEach(node=>node.remove());
    if(coreTransitioning)cancelCoreRouting();
    closeCustom();
    // R224 V-32 (systemic): a dialog belongs to the screen that opened it; moving to another screen closes it (the confirmation
    // dialog, which callers await, is left alone). A Report Builder "Save report" dialog had stayed over every later screen.
    {const left=$$('.srp-modal-scrim').filter(n=>!n.classList.contains('tegh-action-dialog-scrim')&&!n.dataset.keepAcrossPages);left.forEach(n=>n.remove());if(left.length&&!document.querySelector('.srp-modal-scrim'))document.body.classList.remove('srp-modal-open')}
    const stage=$('.stage'),content=$('.stage > .content,.stage main.content');
    if(!stage||!content){toast('Page unavailable','The main workspace is not ready.','error');return}
    // R228 V-60: count the screens shown, so a start-up step that waited (sign-in details, onboarding state, the first route)
    // can tell that the person has opened another screen meanwhile and must not cover it with the home screen.
    showPage.seq=(showPage.seq||0)+1;if(!/^(dashboard|guided-bookkeeping)$/.test(id))showPage.awaySeq=showPage.seq;
    const moduleName=options.module||pageModule(id),isMain=id==='dashboard',isModule=id.startsWith('module-')||['reports-centre','advanced-accounting'].includes(id),route=options.route||id;
    const backAction=options.back===null?null:(options.back||(isMain?null:(isModule||moduleName==='Audit history'?openDashboard:(moduleName?()=>moduleDashboard(moduleName):openDashboard))));
    const backLabel=options.backLabel||(moduleName==='Dashboard'?'Dashboard':isModule?'Main Dashboard':moduleName==='Payroll'?'Payroll Dashboard':`${titleCasePhrase(moduleName||'Main')} Dashboard`);
    content.hidden=true;
    let page=options.cache===false?null:takeCustomPage(route),restored=!!page;
    if(!page){
      page=document.createElement('main');page.className='srp-page';page.dataset.srpPage=id;page.dataset.srpTitle=String(title||'');page.dataset.srpModule=moduleName||'';page.dataset.teghRoute=route;page.dataset.teghRouteCache=options.cache===false?'off':'auto';page.dataset.teghScope=clientScopeKey();page.dataset.teghDataGeneration=String(clientDataGeneration);
      page.innerHTML=`<header class="srp-page-head"><div><h1>${esc(title)}</h1><p>${esc(description)}</p></div><div class="tegh-page-head-actions"><div data-tegh-report-actions hidden></div>${backAction?`<button class="srp-back" type="button">Back to ${esc(backLabel)}</button>`:''}</div></header><div class="srp-page-body"><div class="srp-card" data-route-loading role="status" aria-live="polite" aria-label="Loading ${esc(title)}"><div class="srp-kpi-skeleton" aria-hidden="true"></div><div class="srp-table-skeleton" aria-hidden="true"></div></div></div>`;
      if(id==='module-payroll'){$('.srp-page-head',page).insertAdjacentHTML('afterend','<aside class="payroll-support-notice" data-payroll-support-notice role="note" aria-label="Payroll"><b>Payroll</b><span>Add the earnings, deductions and employer contributions you pay, give each employee a pay structure, then run payroll for everyone in one step. You enter the amounts, including tax and statutory deductions at the rates that apply to you; Tegh does the totals, payslips and the General Ledger posting.</span></aside>')} // R220
      if(isConsolidated())$('.srp-page-head',page).insertAdjacentHTML('afterend','<div class="srp-consolidated-banner"><b>Consolidated view</b><span>Balances and matching records are merged across the selected companies. This view is read-only; exports include the consolidated results.</span></div>');
    }
    page.dataset.teghRenderState='loading';page.setAttribute('aria-busy','true');
    const pageScopeGeneration=clientScopeGeneration;
    customPage=page;let mountReady=Promise.resolve();const mount=()=>{if(pageScopeGeneration===clientScopeGeneration&&customPage===page)stage.append(page)};if(restored&&document.startViewTransition&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){const transition=document.startViewTransition(mount);activePageViewTransition=transition;mountReady=transition.updateCallbackDone;mountReady.catch(()=>{});transition.ready.catch(()=>{}); /* R220: a cancelled transition (invalid state) still mounts the page */ transition.finished.finally(()=>{if(activePageViewTransition===transition)activePageViewTransition=null}).catch(()=>{})}else mount();
    document.documentElement.dataset.srpCanonicalReady='1';syncHistoryRoute(route);setActiveNavigation(isMain?'Dashboard':moduleName);closeMobileSidebar();
    if(backAction)$('.srp-back',page).onclick=backAction;
    installPersistentUtilityActions();
    let deadlineTimer;const deadline=new Promise((_,reject)=>{deadlineTimer=setTimeout(()=>reject(Object.assign(Error('This page is taking too long to load. Retry to request current data.'),{code:'route_timeout'})),45000)});
    const refresh=()=>Promise.race([deadline,mountReady.then(()=>{if(pageScopeGeneration!==clientScopeGeneration||customPage!==page)throw staleClientRead();return render($('.srp-page-body',page),page)})]).then(()=>{if(pageScopeGeneration!==clientScopeGeneration||customPage!==page)return;page.dataset.teghScope=clientScopeKey();page.querySelectorAll('[data-route-loading]').forEach(node=>node.remove());/* R185: a register's full legacy table is hidden before the layout pass when a sealed report replaces it */try{window.TeghProfessionalOutput?.prepareSurface?.(page)}catch{}window.TeghR27?.enhance?.(page);window.TeghActivityShell?.mount?.(page);page.dataset.teghRenderState='ready';page.setAttribute('aria-busy','false');window.dispatchEvent(new CustomEvent('tegh:page-rendered',{detail:{id,title,module:moduleName,route,page,root:page,restored}}))}).catch(error=>{if(pageScopeGeneration!==clientScopeGeneration||customPage!==page)return;page.setAttribute('aria-busy','false');page.dataset.teghRenderState='error';page.dataset.teghRouteCache='off';if(error?.code!=='stale_workspace_response')reportUiIssue(title,'The screen could not finish loading.',error?.message||'');let body=$('.srp-page-body',page);if(error?.code==='route_timeout'){const replacement=body.cloneNode(false);body.replaceWith(replacement);body=replacement}body.innerHTML=`<div class="srp-card" role="alert" aria-live="assertive"><h2>${id==='dashboard'?'Unable to load current balances':'This page could not load'}</h2><p>${esc(userFacingError(error))}</p>${error?.requestId?`<p class="srp-note">Support reference: ${esc(error.requestId)}</p>`:''}<button class="srp-btn secondary" data-retry>Retry</button></div>`;$('[data-retry]',page).onclick=()=>showPage(id,title,description,render,{...options,cache:false});window.TeghActivityShell?.mount(page)}).finally(()=>clearTimeout(deadlineTimer));
    void refresh();
    try{stage.scrollTo?.({top:0,left:0,behavior:'instant'})}catch{}window.scrollTo(0,0);
  }
