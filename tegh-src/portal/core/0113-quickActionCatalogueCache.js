  let quickActionCatalogueCache={key:'',items:[],raw:[]},quickActionLoad=null,quickActionInvoking=false,quickActionPreferenceRevision=0;
  const quickActionAuthoritative=new Map();
  function quickActionMode(){return experienceMode()==='owner'?'guided':'full'}
  function quickActionPreferenceKey(mode=quickActionMode()){return `tegh-quick-actions-v3:${experienceModeUser()}:${companyId()||'company'}:${mode}`}
  function quickActionScope(mode=quickActionMode()){return `${clientScopeKey()}:${mode}`}
  function defaultQuickActionIds(mode=quickActionMode()){return mode==='guided'
    ?['nav.customer_invoice_create','nav.vendor_invoice_create','nav.bank_import','nav.bank_review','report.ar_aging','nav.reports','nav.customers','nav.reconciliation','nav.customer_payments','nav.vendor_payments']
    :['nav.customer_invoice_create','nav.vendor_invoice_create','nav.bank_import','nav.bank_review','report.profit_loss','nav.trial_balance','nav.expense_vouchers','nav.reconciliation','nav.customer_payments','nav.vendor_payments']}
  function uniqueQuickActionIds(ids){return [...new Set((Array.isArray(ids)?ids:[]).filter(id=>typeof id==='string'&&id.trim()).map(id=>id.trim()))].slice(0,quickActionLimit)}
  function cachedQuickActionIds(mode=quickActionMode()){
    const authoritative=quickActionAuthoritative.get(quickActionScope(mode));if(authoritative)return [...authoritative];
    try{
      const key=quickActionPreferenceKey(mode),saved=localStorage.getItem(key);
      if(saved!==null){const parsed=JSON.parse(saved);return uniqueQuickActionIds(parsed)}
      const prior=localStorage.getItem(`tegh-quick-actions-v2:${experienceModeUser()}`);if(prior!==null){const migrated=uniqueQuickActionIds(JSON.parse(prior));localStorage.setItem(key,JSON.stringify(migrated));return migrated}
      const legacyKey=`tegh-dashboard-quick-v1:${experienceModeUser()}:${companyId()||'company'}`;
      const legacy=JSON.parse(localStorage.getItem(legacyKey)||'null');
      const migrated=Array.isArray(legacy)?uniqueQuickActionIds(legacy.map(id=>quickActionLegacyIds[id]).filter(Boolean)):defaultQuickActionIds(mode);
      localStorage.setItem(key,JSON.stringify(migrated));return migrated;
    }catch{return defaultQuickActionIds(mode)}
  }
  function quickActionIds(){return cachedQuickActionIds()}
  function saveQuickActionIds(ids,announcement=''){
    const mode=quickActionMode(),scope=quickActionScope(mode),previous=quickActionIds(),next=uniqueQuickActionIds(ids),revision=++quickActionPreferenceRevision;quickActionAuthoritative.set(scope,next);try{localStorage.setItem(quickActionPreferenceKey(mode),JSON.stringify(next))}catch{}
    window.dispatchEvent(new CustomEvent('tegh:quick-actions-changed',{detail:{actionIds:next,announcement}}));
    void api('agent/interface-preferences',{method:'PUT',json:{quickActionMode:mode,actionIds:next}}).then(result=>{const saved=uniqueQuickActionIds(result?.quickActions?.actionIds||next);quickActionAuthoritative.set(scope,saved);try{localStorage.setItem(quickActionPreferenceKey(mode),JSON.stringify(saved))}catch{}if(revision===quickActionPreferenceRevision)window.dispatchEvent(new CustomEvent('tegh:quick-actions-changed',{detail:{actionIds:saved}}))}).catch(error=>{if(revision!==quickActionPreferenceRevision)return;quickActionAuthoritative.set(scope,previous);try{localStorage.setItem(quickActionPreferenceKey(mode),JSON.stringify(previous))}catch{}window.dispatchEvent(new CustomEvent('tegh:quick-actions-changed',{detail:{actionIds:previous}}));toast('Quick Actions Not Synced',userFacingError(error),'warning')});return next;
  }
