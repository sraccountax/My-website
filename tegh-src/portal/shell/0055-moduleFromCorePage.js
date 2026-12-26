  function moduleFromCorePage(){
    const content=coreContent(),page=String(content?.dataset.page||'').toLowerCase();
    return corePageModules[page]||'';
  }
  function getPageContext(){
    const page=customPage?.isConnected&&!customPage.hidden?customPage:null,content=coreContent(),corePage=page?'':String(content?.dataset.page||'').toLowerCase();
    const active=$$('.sidebar [data-srp-label].active,.sidebar [data-srp-action].active,.sidebar .srp-nav-parent.active,.sidebar nav button.active').find(node=>!node.hidden);
    // If a core page is visible it is more authoritative than the route that
    // launched it. This prevents AI from calling an invoice form the
    // Receivables dashboard, for example.
    const coreKey=corePage?`core-${corePage}`:'';
    const route=page?.dataset.teghRoute||(corePage?coreKey:'')||currentRoute||historyRouteFromLocation()||'';
    const key=page?.dataset.srpPage||coreKey||route||'dashboard';
    const coreCatalog=corePage?coreScreenContextCatalog[corePage]||{}:{};
    const catalog=screenContextCatalog[key]||screenContextCatalog[route]||coreCatalog;const target=page||content;
    const heading=target?.querySelector('.srp-page-head h1,:scope > header h1,:scope > header h2,h1,h2');
    const description=target?.querySelector('.srp-page-head p,:scope > header p');
    const access=companyAccess(authCache),permissions=Array.isArray(access?.permissions)?access.permissions.filter(x=>typeof x==='string').slice(0,80):[];
    const actionLabels=$$('button:not(:disabled):not([hidden]),a[role="button"]:not([hidden]):not([aria-disabled="true"])',target||document).filter(node=>!node.closest('.srt-panel,.srt-launcher')).map(node=>(node.textContent||node.getAttribute('aria-label')||'').replace(/\s+/g,' ').trim()).filter(v=>v&&v.length<=80).slice(0,40);
    const disabledActions=$$('button:disabled,[aria-disabled="true"]',target||document).map(node=>({label:(node.textContent||node.getAttribute('aria-label')||'Unavailable action').replace(/\s+/g,' ').trim().slice(0,80),reason:(node.getAttribute('title')||node.getAttribute('aria-description')||'This action is unavailable in the current state or permission level.').slice(0,180)})).slice(0,12);
    const openForm=$$('form',target||document).find(form=>{const rect=form.getBoundingClientRect?.();return !form.hidden&&(!rect||rect.width>0&&rect.height>0)}),statusField=openForm?.querySelector('select[name="status"],input[name="status"],[data-record-status]'),selectedStatus=String(target?.dataset?.teghStatus||openForm?.dataset?.recordStatus||statusField?.value||statusField?.textContent||'').trim().toLowerCase();
    const dateInputs=openForm?$$('input[type="date"]',openForm):[],reportSelect=target?.querySelector('[data-report-search],select[name="report"],select[name="kind"]');
    const visibleFields=openForm?$$('input,select,textarea',openForm).filter(field=>{const type=String(field.type||'').toLowerCase();return !field.disabled&&!['hidden','password','file'].includes(type)&&field.getClientRects?.().length}).slice(0,30).map(field=>{const label=field.labels?.[0]?.textContent||field.closest('label')?.textContent||field.getAttribute('aria-label')||field.name||field.id||'Field';const type=String(field.type||field.tagName||'').toLowerCase();let state='empty';if(type==='checkbox'||type==='radio')state=field.checked?'selected':'not selected';else if(field.tagName==='SELECT')state=field.value?`selected: ${(field.selectedOptions?.[0]?.textContent||'option').replace(/\s+/g,' ').trim().slice(0,80)}`:'not selected';else state=String(field.value||'').trim()?'filled':'empty';return{label:String(label).replace(/\s+/g,' ').trim().slice(0,100),type,required:!!field.required,state}}):[];
    const pageTabs=$$('.tegh-context-tab,[role="tab"],.srp-segmented button',target||document).filter(node=>node.getClientRects?.().length).slice(0,20).map(node=>({label:(node.textContent||'').replace(/\s+/g,' ').trim().slice(0,100),active:node.classList.contains('active')||node.getAttribute('aria-selected')==='true'}));
    const tables=$$('table',target||document).filter(node=>node.getClientRects?.().length).slice(0,8).map(table=>({headers:$$('thead th',table).map(th=>(th.textContent||'').replace(/\s+/g,' ').trim()).filter(Boolean).slice(0,12),rowCount:$$('tbody tr',table).filter(row=>!row.hidden).length}));
    const notices=$$('[role="alert"],.srp-alert,.srp-note,.srp-success-note,.srp-empty',target||document).filter(node=>node.getClientRects?.().length).map(node=>(node.textContent||'').replace(/\s+/g,' ').trim()).filter(Boolean).slice(0,6).map(text=>text.slice(0,220));
    let reconciliation=null;try{if(page?.dataset?.teghReconciliation)reconciliation=JSON.parse(page.dataset.teghReconciliation)}catch{}
    const selectedTransactionIds=key==='bank-review'?$$('.srp-bank-review-row[data-bank-transaction]',target||document).filter(row=>$('[data-bank-select]',row)?.checked).map(row=>String(row.dataset.bankTransaction||'')).filter(Boolean).slice(0,100):[];
    const bankReviewFilters=key==='bank-review'?{description:String($('[data-review-description]',target)?.value||'').slice(0,180),direction:$('[data-review-direction]',target)?.value||'all',status:$('[data-review-status]',target)?.value||'review',amountExact:$('[data-review-amount-exact]',target)?.value||'',amountMin:$('[data-review-amount-min]',target)?.value||'',amountMax:$('[data-review-amount-max]',target)?.value||'',from:$('[data-review-from]',target)?.value||'',to:$('[data-review-to]',target)?.value||'',categories:Array.from($('[data-review-categories]',target)?.selectedOptions||[]).map(option=>String(option.value||'')).filter(Boolean).slice(0,20)}:null;
    return {
      module:page?.dataset.srpModule||moduleFromCorePage()||active?.dataset.srpLabel||active?.dataset.srpAction||activeModule||coreModule||'',
      screen:catalog.screen||key||'unknown',route:route||key,pageTitle:(heading?.textContent||catalog.title||'').trim(),
      pageId:page?.dataset.srpPage||'',corePage:corePage,
      company:access?.name?{name:String(access.name).slice(0,160)}:null,role:String(access?.role||''),permissions,
      bookkeepingMode:experienceMode()==='owner'?'guided':'full_accounting',
      availableActions:[...new Set(actionLabels)].slice(0,50),disabledActions,
      form:openForm?{name:String(openForm.getAttribute('aria-label')||openForm.getAttribute('id')||openForm.getAttribute('name')||'form').slice(0,100),mode:openForm.dataset.mode||'open',dirty:openForm.dataset.srpDirty==='1'||openForm.dataset.teghWorkflowDirty==='1'}:null,
      fields:visibleFields,tabs:pageTabs,tables,notices,
      recordType:page?.dataset.teghRecordType||catalog.recordType||'',currentRecordName:page?.dataset.teghRecordName||'',status:selectedStatus||'',selectedReport:reportSelect?.value||'',
      dateRange:dateInputs.length?{from:dateInputs[0]?.value||'',to:dateInputs[1]?.value||dateInputs[0]?.value||''}:null,
      action:openForm?'edit':'view',description:(description?.textContent||'').trim().slice(0,300),
      reconciliation,selectedTransactionIds,bankReviewFilters,
      activeNavigation:active?.dataset.srpLabel||active?.dataset.srpAction||(active?.textContent||'').replace(/\s+/g,' ').trim()
    };
  }

