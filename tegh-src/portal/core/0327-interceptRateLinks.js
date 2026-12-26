  function interceptRateLinks(){document.addEventListener('click',e=>{const b=e.target.closest?.('button,a');if(!b)return;const t=(b.textContent||'').toLowerCase();if((t.includes('rate update')||t.includes('check payroll rates')||t.includes('ai rate'))&&!b.closest('.srp-page')){e.preventDefault();e.stopImmediatePropagation();if(authCache?.user?.platformRole==='platform_owner')openRates();else b.remove()}},true)}
  function repairScrollLock(){
    const modalOpen=!!$('.srp-modal-scrim,.srp-void-scrim,.srp-tutorial-scrim,.srp-welcome-scrim,.srp-match-scrim');
    if(!modalOpen)document.body.classList.remove('srp-modal-open');
    document.documentElement.dataset.teghScroll='2817';
  }
  function removeOldSetup(root=document){
    // Never remove live Tegh modal scrims here. Earlier builds removed every
    // .srp-modal-scrim during DOM enhancement and could leave srp-modal-open on
    // <body>, which disabled mouse/wheel scrolling across the entire app.
    const select=selector=>{const nodes=[];if(root.matches?.(selector))nodes.push(root);root.querySelectorAll?.(selector).forEach(node=>nodes.push(node));return nodes};select('.srctl-overlay').forEach(x=>x.remove());
    repairScrollLock();
    select('.sidebar button').filter(button=>{
      if(button.matches('[data-srp-menu],[data-srp-standalone]')||button.classList.contains('srp-nav-parent'))return false;
      const label=(button.textContent||'').trim();
      return /setup\s*&?\s*controls/i.test(label)||/^vouchers$/i.test(label);
    }).forEach(button=>button.remove());
  }
  function enhancementTouchesShell(root){return root===document||!!root.matches?.('.sidebar,.topbar,.top-actions,.book-context,.app')||!!root.closest?.('.sidebar,.topbar,.top-actions,.book-context')||!!root.querySelector?.('.sidebar,.topbar,.top-actions,.book-context')}
  /* R119: Invoice, Credit Note and Debit Note are three tabs of one screen per
     side, drawn with the same segmented control as Banking's "Post transactions
     / Match transactions". The strip sits right under the page title, outside
     the body that the invoice and note screens re-render. */
  const documentTabSets={
    customer:[['invoice','Customer Invoice',''],['credit','Credit Note','customer_credit'],['debit','Debit Note','customer_debit']],
    vendor:[['invoice','Vendor Invoice',''],['credit','Supplier Credit Note','vendor_credit'],['debit','Supplier Debit Note','vendor_debit']]
  };
  function documentTabTarget(page,detail){
    const id=String(page.dataset.srpPage||detail?.id||''),route=String(page.dataset.teghRoute||detail?.route||'');
    if(id==='customer-invoice')return ['customer','invoice'];
    if(id==='bills'&&!route.startsWith('report-'))return ['vendor','invoice'];
    if(id==='customer-notes'||id==='vendor-notes'){const side=id==='customer-notes'?'customer':'vendor',kind=String(page.dataset.docNoteKind||'');return [side,/_debit$/.test(kind)?'debit':'credit']}
    return null;
  }
  function setDocumentTabActive(page,active){
    const strip=page?.querySelector?.('[data-doc-tabs]');if(!strip)return;
    strip.dataset.docActive=active;
    strip.querySelectorAll('[data-doc-tab]').forEach(button=>{const on=button.dataset.docTab===active;button.classList.toggle('active',on);button.setAttribute('aria-pressed',String(on))});
  }
  function installDocumentTabs(detail){
    const page=detail?.page;if(!page||!page.isConnected)return;
    const target=documentTabTarget(page,detail);
    page.querySelectorAll('[data-doc-tabs]').forEach(node=>{if(!target||node.dataset.docTabs!==target[0])node.remove()});
    if(!target)return;
    const [side,active]=target,body=page.querySelector('.srp-page-body');if(!body)return;
    const existing=page.querySelector('[data-doc-tabs]');if(existing){setDocumentTabActive(page,active);return}
    const customer=side==='customer',tabs=documentTabSets[side];
    const strip=document.createElement('section');strip.className='srp-card tegh-doc-mode-card';strip.dataset.docTabs=side;
    strip.innerHTML=`<div class="r28-mode-question tegh-doc-mode"><span>What do you want to create?</span><div role="group" aria-label="${customer?'Customer invoice and note type':'Vendor invoice and note type'}">${tabs.map(([key,label])=>`<button type="button" data-doc-tab="${key}" class="${key===active?'active':''}" aria-pressed="${key===active}">${esc(label)}</button>`).join('')}</div></div>`;
    strip.addEventListener('click',event=>{
      const button=event.target.closest?.('[data-doc-tab]');if(!button||button.dataset.docTab===strip.dataset.docActive)return;
      const form=page.querySelector('form[data-srp-dirty="1"]');if(form&&!confirmDiscard(form))return;
      const tab=tabs.find(item=>item[0]===button.dataset.docTab);if(!tab)return;
      if(tab[0]==='invoice'){if(customer)openCustomerInvoice();else openBills('new')}else openAccountingNotes(side,tab[2]);
    });
    // The R22 shell moves every body child into its workspace (so a strip there
    // ends up below the form), but it keeps and re-attaches the page head after
    // each re-render. The head is therefore the one stable place under the title.
    const head=page.querySelector('.srp-page-head');
    if(head)head.append(strip);else body.insertAdjacentElement('beforebegin',strip);
    setDocumentTabActive(page,active);
  }

  function queueEnhance(root=document){
    const candidate=root instanceof Element||root instanceof Document?root:document;
    if(candidate===document){pendingEnhanceRoots.clear();pendingEnhanceRoots.add(document)}else if(!pendingEnhanceRoots.has(document)){for(const current of pendingEnhanceRoots){if(current instanceof Element&&current.contains(candidate))return;if(candidate.contains?.(current))pendingEnhanceRoots.delete(current)}pendingEnhanceRoots.add(candidate)}
    if(enhanceFrame)return;enhanceFrame=requestAnimationFrame(()=>{
      enhanceFrame=0;const roots=[...pendingEnhanceRoots];pendingEnhanceRoots.clear();const shell=roots.some(enhancementTouchesShell);
      if(shell){pruneTopBar();ensureSidebarBrand();installRequiredSidebarToggle();installNavigation();installBell();installGlobalSearch();installBookkeepingTopButton();installProfileMenuActions();applyTeghPreferences();installCompanySwitcher();removeLegacyTopQuickActions()}
      roots.forEach(scope=>{removeGlobalTeghLauncher(scope);removeOldSetup(scope);enhanceCompanyWizard(scope);enhanceCoreForms(scope);enhanceCustomForms(scope);enhanceCorePartyDropdowns(scope);applyTitleCase(scope);applyFinancialTableSemantics(scope);applyRequiredMarkers(scope);decorateKeyboardShortcuts(scope);void fixLabelsAndVisibility(scope);window.dispatchEvent(new CustomEvent('tegh:enhance-subtree',{detail:{root:scope}}))});
      installCoreBack();guardLegacyDashboard();if(customPage)enhanceReportColumns(customPage);void enhanceInvoiceForm().then(()=>{if(customPage)applyRequiredMarkers(customPage);enhanceObserver?.takeRecords()}).catch(()=>{});void repairPayrollSetupReturn();repairScrollLock();
      // R120: drop the node additions this pass made itself. Otherwise the app
      // observer re-queued the shell on every frame (≈50 passes a second),
      // rebuilding menus under the pointer and blocking clicks and scrolling.
      enhanceObserver?.takeRecords();
    })
  }
  function scheduleMaintenance(){
    if(authCache?.user?.platformRole!=='platform_owner')return;
    const key=`tegh-maintenance-${companyId()}`;const last=Number(localStorage.getItem(key)||0);if(!companyId()||Date.now()-last<6*60*60*1000)return;
    localStorage.setItem(key,String(Date.now()));setTimeout(async()=>{try{const r=await api('platform/maintenance',{method:'POST',json:{}}),x=r.rateCheck||{};if(x.status==='applied'){toast('Payroll rates updated',`${x.recordsAdded||0} effective-dated rate records were validated and applied.`,'success');refreshNotices()}else if(x.status==='review_required'){toast('Payroll-rate review required','A newer official release was detected. Existing rates were not changed.','error');refreshNotices()}if(r.companyDeletionTransition?.deleted){transitionAfterCompanyDeletion(r.companyDeletionTransition);return}if((r.expiredTestCompaniesRemoved||0)>0){authCache=null;toast('Test Mode cleanup',`${r.expiredTestCompaniesRemoved} expired test company file(s) were removed.`,'success')}}catch{}},4520);
  }
