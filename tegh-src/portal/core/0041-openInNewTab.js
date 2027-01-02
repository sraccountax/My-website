  // R168: Ctrl/Cmd-click, Shift-click or middle-click on a menu entry or a record link opens it in a new browser tab
  // (in this tab's company); a plain click works as before.
  function openInNewTab(hash){const tab=window.open(`${location.pathname}${location.search}#${hash}${companyHashSuffix()}`,'_blank');if(tab)try{tab.opener=null}catch{}}
  function newTabTarget(target){
    const node=target?.closest?.('[data-tegh-route],[data-srp-action-id],[data-top-action]');if(!node||node.disabled)return null;
    if(node.dataset.teghRoute&&!node.matches('.srp-page'))return `tegh=${encodeURIComponent(node.dataset.teghRoute)}`;
    const id=node.dataset.srpActionId||node.dataset.topAction||'';return id.includes(':')?`tegh-open=${encodeURIComponent(id)}`:null;
  }
  function installNewTabLinks(){
    if(document.documentElement.dataset.teghNewTabLinks)return;document.documentElement.dataset.teghNewTabLinks='1';
    const handle=event=>{const modified=event.type==='auxclick'?event.button===1:(event.ctrlKey||event.metaKey||event.shiftKey);if(!modified)return;const hash=newTabTarget(event.target);if(!hash)return;event.preventDefault();event.stopImmediatePropagation();openInNewTab(hash)};
    document.addEventListener('click',handle,true);document.addEventListener('auxclick',handle,true);
    // Middle-click would otherwise start auto-scroll on some systems.
    document.addEventListener('mousedown',event=>{if(event.button===1&&newTabTarget(event.target))event.preventDefault()},true);
  }

  function apiUrl(route, params={}) {
    const u=new URL('/api/index.php',location.origin);u.searchParams.set('route',route);u.searchParams.set('v','5990');
    Object.entries(params).forEach(([k,v])=>v!==undefined&&v!==null&&u.searchParams.set(k,String(v)));return u.pathname+u.search;
  }
  async function auth(force=false){
    if(authCache&&!force&&Date.now()-authLoadedAt<30000){observeClientScope();return authCache}
    const requestGeneration=authRequestGeneration,selection=JSON.stringify(selectedCompanyIds());
    const started=performance.now();let r;
    try{r=await nativeFetch(apiUrl('auth/me'),{credentials:'same-origin',cache:'no-store'})}
    catch(error){throw Object.assign(Error(userFacingError(error,'Tegh could not reach the server. Check your connection and try again.')),{status:0,code:'network_error'})}
    const b=await r.json().catch(()=>({}));
    if(requestGeneration!==authRequestGeneration||selection!==JSON.stringify(selectedCompanyIds()))throw staleClientRead();
    if(!r.ok){if(r.status===401||r.status===403){authCache=null;authLoadedAt=0;clearClientScope()}throw Object.assign(Error(userFacingError(b.error||'Sign in is required.','Sign in is required.')),{status:r.status,code:'authentication_required'})}
    authCache=reconcileCompanySelection(b);document.documentElement.dataset.teghEdition=countryValue('edition','CA');authLoadedAt=Date.now();applySiteFlags();installBetaNotice();window.TeghReferenceUI?.setIdentity?.(authCache.user||{});window.TeghRegistersR23?.setUser(authCache.user?.id||'');observeClientScope();return authCache;
  }
  function confirmedAccountingCommit(route,method,input,result){
    if(['GET','HEAD','OPTIONS'].includes(method))return null;
    const request=input&&typeof input==='object'?input:{},response=result&&typeof result==='object'?result:{};
    let committed=false;
    switch(route){
      case 'invoices':
        committed=method==='POST'?request.issue===true&&response.invoice?.status!=='draft':method==='PATCH'&&((request.action==='issue'&&response.invoice?.status==='sent')||(request.action==='void'&&response.invoice?.status==='void'));
        break;
      case 'bills':
        committed=method==='POST'?request.issue===true&&response.bill?.status==='open':method==='PATCH'&&request.action==='issue'&&response.bill?.status==='open';
        break;
      case 'accounting-notes':
        committed=method==='PATCH'&&((request.action==='post'&&response.note?.status==='posted')||(request.action==='void'&&response.note?.status==='void'));
        break;
      case 'expenses':committed=method==='POST'&&!!response.expense?.id;break;
      case 'payments':
        committed=(method==='POST'&&response.payment?.status==='posted')||(method==='PATCH'&&response.payment?.unapplied===false)||(method==='DELETE'&&response.payment?.status==='reversed');
        break;
      case 'bank-transactions/post':committed=Number(response.posted??0)>0;break;
      case 'bank-transactions/reassign':committed=response.reassigned===true;break;
      case 'bank-transactions/unpost':committed=response.unposted===true&&!response.replay;break;
      case 'journals':committed=method==='POST'&&!!response.journalEntry?.id;break;
      case 'journals/bulk':committed=method==='POST'&&Number(response.postedCount??0)>0;break;
      case 'setup/opening-balances':committed=method==='POST'&&response.posted===true&&!!response.openingBalanceImport?.journalEntryId;break;
      case 'payroll/finalize':committed=method==='POST'&&!!response.journalEntryId;break;
      case 'payroll/post-gl':committed=method==='POST'&&!response.alreadyPosted&&!!response.journalEntryId;break;
      case 'payroll/payment':committed=method==='POST'&&!response.alreadyRecorded&&!!response.journalEntryId;break;
      case 'payroll/remittances':committed=method==='POST'&&!!response.journalEntryId;break;
      case 'payroll/reverse':committed=method==='POST'&&Array.isArray(response.reversalJournalEntryIds)&&response.reversalJournalEntryIds.length>0;break;
      case 'payroll/remittance-reverse':committed=method==='POST'&&!!response.reversalJournalEntryId;break;
      case 'payroll/delete':committed=method==='POST'&&Array.isArray(response.reversalJournalEntryIds)&&response.reversalJournalEntryIds.length>0;break;
      case 'voids/apply':committed=method==='POST'&&Number(response.journalEntriesVoided??0)>0;break;
      case 'voids/restore':committed=method==='POST'&&Number(response.journalEntriesRestored??0)>0;break;
    }
    return committed?{route,companyId:'',at:Date.now()}:null;
  }
  const API_READ_TTL_MS=45000;
  const apiRequestsInFlight=new Map(),apiResponseCache=new Map();
  function cloneApiValue(value){try{return structuredClone(value)}catch{return value}}
  function apiReadCacheAllowed(route,opt={}){
    if(opt.noCache)return false;
    // Authorization, approvals, confirmation, diagnostics and operation status always reach the server.
    return /^(?:workspace(?:\/summary)?|customers|vendors|products|accounts|bank-accounts|invoices|bills|reports\/[a-z0-9-]+|operations\/dashboard)$/.test(String(route||''));
  }
  function apiRequestKey(route,opt,method,cid){
    const params=Object.entries(opt.params||{}).filter(([,value])=>value!==undefined&&value!==null).sort(([a],[b])=>a.localeCompare(b));
    return JSON.stringify([method,clientScopeKey(),clientDataGeneration,String(route),String(cid||''),params]);
  }
