  /* R193: the workspace sends each invoice template snapshot once (invoiceTemplateSnapshots) and each invoice names it (templateSnapshotRef); put the snapshot back on every invoice so screens read invoice.templateSnapshot as before. */function teghRehydrateWorkspaceR193(b){try{const map=b&&b.invoiceTemplateSnapshots;if(map&&Array.isArray(b.invoices))for(const i of b.invoices)if(i&&i.templateSnapshotRef&&!i.templateSnapshot&&map[i.templateSnapshotRef])i.templateSnapshot=map[i.templateSnapshotRef]}catch(_){}return b}
  /* V-89 (Stage B): the workspace no longer carries invoice lines (a company with 43,000 invoices ran the server out of memory). A screen that needs an invoice's lines loads them here, at most 100 invoices a request (their ids stay well inside the 8 KB request-line limit), and keeps them on the workspace invoice it holds. */
  async function teghInvoiceLines(items){const list=(Array.isArray(items)?items:[items]).filter(x=>x&&x.id&&!Array.isArray(x.lines));for(let i=0;i<list.length;i+=100){const part=list.slice(i,i+100),r=await api('invoices/lines',{params:{ids:part.map(x=>x.id).join(',')},noCache:true});for(const x of part)x.lines=Array.isArray(r?.lines?.[x.id])?r.lines[x.id]:[]}}
  /* Start loading one invoice's lines and call then() when they are there; until then the screen treats the invoice as having none. */
  function teghInvoiceLinesLater(doc,then){if(!doc||Array.isArray(doc.lines)||doc.__teghLinesLoading)return;doc.__teghLinesLoading=teghInvoiceLines(doc).then(()=>{try{then&&then()}catch(_){}}).catch(error=>{toast('Invoice lines unavailable',userFacingError(error),'error')}).finally(()=>{delete doc.__teghLinesLoading})}
  async function api(route,opt={}){
    const method=String(opt.method||'GET').toUpperCase(),invalidatesWorkspace=!['GET','HEAD','OPTIONS'].includes(method)&&!['report-builder/run','agent/learning-signal','agent/interface-preferences','insights/ask','insights/bank-suggestions','insights/dismiss','native-agent/opportunistic','india/setup/preview'/* R226 V-55: a calculation only; as a POST it threw away the employee list read after Save */].includes(route),selection=JSON.stringify(selectedCompanyIds()),a=await auth();
    if(selection!=='[]'&&selection!==JSON.stringify(selectedCompanyIds()))throw staleClientRead();
    const scope=observeClientScope(),scopeGeneration=clientScopeGeneration,dataGeneration=clientDataGeneration,cid=opt.companyId||companyId()||'',responseKey=apiRequestKey(route,opt,method,cid),cacheRead=method==='GET'&&apiReadCacheAllowed(route,opt);
    if(cacheRead){const cached=apiResponseCache.get(responseKey);if(cached&&cached.expiresAt>Date.now())return cloneApiValue(cached.value);if(cached)apiResponseCache.delete(responseKey)}
    if(method==='GET'&&!opt.noDedupe&&!opt.__dedupeOwner){
      const requestKey=responseKey,existing=apiRequestsInFlight.get(requestKey);
      if(existing)return existing;
      const request=api(route,{...opt,companyId:cid,__dedupeOwner:true});apiRequestsInFlight.set(requestKey,request);
      try{return await request}finally{if(apiRequestsInFlight.get(requestKey)===request)apiRequestsInFlight.delete(requestKey)}
    }
    const headers=new Headers(opt.headers||{});
    if(isConsolidated()&&!['GET','HEAD','OPTIONS'].includes(method)&&!opt.allowConsolidated&&route!=='agent/interface-preferences'/* R161: the user's own display preferences (layout, sidebar, quick actions) are not company records; with several companies selected they were never saved and reverted on reload */)throw Error('Consolidated view is read-only. Select one company before creating or changing transactions.');
    if(cid)headers.set('X-Company-Id',cid);if(!['GET','HEAD','OPTIONS'].includes(method))headers.set('X-CSRF-Token',a.csrfToken||'');
    let body=opt.body;if(opt.json!==undefined){headers.set('Content-Type','application/json');body=JSON.stringify(opt.json)}
    const started=performance.now(),controller=method==='GET'?new AbortController():null;let r;
    // R229 V-65: a read overtaken by a save (the data changed while it loaded) is read again, up to twice, while the person is still in
    // the same companies; only a change of company or access still ends it as stale. A screen reopened during a save had shown
    // "The workspace changed while this request was loading" instead of its content.
    const rereadAfterDataChange=()=>scopeGeneration===clientScopeGeneration&&scope===clientScopeKey()&&(opt.__dataReread||0)<2;
    if(controller)clientReadControllers.add(controller);
    try{r=await nativeFetch(apiUrl(route,opt.params||{}),{method,headers,body,credentials:'same-origin',cache:'no-store',...(controller?{signal:controller.signal}:{})})}
    catch(error){if(method==='GET'&&(controller?.signal.aborted||scopeGeneration!==clientScopeGeneration||dataGeneration!==clientDataGeneration)){if(rereadAfterDataChange())return api(route,{...opt,__dataReread:(opt.__dataReread||0)+1});throw staleClientRead()}if(invalidatesWorkspace)invalidateClientReads();throw Object.assign(Error(userFacingError(error,method==='GET'?'Tegh could not reach the server. Check your connection and try again.':'The server response was interrupted. Check the operation status or affected records before submitting again.')),{status:0,code:method==='GET'?'network_error':'operation_outcome_unknown',outcome:method==='GET'?undefined:'unknown'})}
    finally{if(controller)clientReadControllers.delete(controller)}
    const type=r.headers.get('content-type')||'';let b;
    try{b=type.includes('json')?teghRehydrateWorkspaceR193(await r.json()):await r.blob()}catch(error){if(invalidatesWorkspace)invalidateClientReads();throw Object.assign(Error(method==='GET'?'The server returned an unreadable response. Retry this view.':'The result could not be read. Check the operation status or affected records before submitting again.'),{status:r.status,code:method==='GET'?'invalid_response':'operation_outcome_unknown',outcome:method==='GET'?undefined:'unknown'})}
    if(method==='GET'&&(scopeGeneration!==clientScopeGeneration||dataGeneration!==clientDataGeneration||scope!==clientScopeKey())){if(rereadAfterDataChange())return api(route,{...opt,__dataReread:(opt.__dataReread||0)+1});throw staleClientRead()}
    if(r.status===403&&b?.code==='recent_authentication_required'&&opt.json&&typeof opt.json==='object'&&!opt.__stepUp){const pw=await askStepUpPassword(b.error);if(pw)return api(route,{...opt,json:{...opt.json,password:pw},__stepUp:true})}
    // R181: the document's exchange rate differs from the rate recorded for its date. Ask once; on OK resend, marked as confirmed.
    if(r.status===409&&b?.code==='fx_rate_differs'&&!opt.__fxConfirmed&&((opt.json&&typeof opt.json==='object')||opt.body instanceof FormData)){if(confirm(`${b.error}\n\nChoose OK to keep the rate on this document, or Cancel to go back and change it.`)){if(opt.body instanceof FormData){const fd=new FormData();for(const [k,v] of opt.body.entries())fd.append(k,v);fd.set('exchangeRateConfirmed','true');return api(route,{...opt,body:fd,__fxConfirmed:true})}return api(route,{...opt,json:{...opt.json,exchangeRateConfirmed:true,exchangeRateTyped:true},__fxConfirmed:true})}}
    if(!r.ok){if(r.status===401){authCache=null;authLoadedAt=0;clearClientScope()}else if(r.status===403)invalidateClientReads();if(method!=='GET'&&r.status>=500){if(invalidatesWorkspace)invalidateClientReads();throw Object.assign(Error('The server could not confirm the result. Check the operation status or affected records before submitting again.'),{status:r.status,code:'operation_outcome_unknown',outcome:'unknown',requestId:b?.requestId||r.headers.get('X-SR-Request-ID')||'',body:b})}const fallback=r.status===401?'Your session has expired. Sign in again.':r.status===403?'You do not have permission to complete this action.':r.status===409?'This record changed or is no longer available. Refresh and try again.':r.status>=500?'Tegh could not complete this request. Try again. If it continues, contact support.':`Tegh could not complete this request (${r.status}).`;const error=Object.assign(Error(userFacingError(b?.error,fallback)),{status:r.status,code:b?.code||'request_error',requestId:b?.requestId||r.headers.get('X-SR-Request-ID')||'',body:b});throw error}
    const commit=confirmedAccountingCommit(route,method,opt.json,b);
    if(commit){commit.companyId=cid;try{window.dispatchEvent(new CustomEvent('tegh:accounting-commit',{detail:commit}))}catch{}}
    if(invalidatesWorkspace){
      invalidateClientReads();
      if(scopeGeneration!==clientScopeGeneration||scope!==clientScopeKey())throw Object.assign(Error('The request completed for the previous company. Open that company to review its result before submitting again.'),{code:'completed_in_previous_scope',status:409,outcome:'completed',companyId:cid});
    }
    if(route==='bills'&&method==='POST'&&opt.json?.isRecurring){
      try{
        const recurring=$('[data-recurring-bill]'),box=recurring?.closest('fieldset'),data=opt.json,next=$('[data-recurring-next]',box)?.value||'',name=$('[data-recurring-name]',box)?.value.trim()||`Recurring vendor invoice · ${data.number}`,frequency=$('[data-recurring-frequency]',box)?.value||'monthly',issueAutomatically=!!$('[data-recurring-auto]',box)?.checked;
        await api('advanced/recurring-bills',{method:'POST',json:{name,vendorId:data.vendorId,frequency,nextBillDate:next,paymentTermsDays:Number(data.paymentTermsDays||30),currency:data.currency,categoryAccountId:data.categoryAccountId,foreignAmountCents:Number(data.foreignAmountCents),applyGstHst:!!data.applyGstHst,applyPst:!!data.applyPst,taxEntryMode:data.taxEntryMode||'none',memo:data.memo||'',issueAutomatically}});
        toast('Recurring Schedule Created',`The next vendor invoice is scheduled for ${next}.`,'success');
      }catch(error){toast('Vendor Invoice Saved; Schedule Not Created',error.message,'error')}
    }
    if(b&&typeof b==='object'&&observeEntitlementRevision(cid,b.entitlementRevision))throw staleClientRead();
    if(cacheRead&&scopeGeneration===clientScopeGeneration&&dataGeneration===clientDataGeneration&&scope===clientScopeKey()&&!(b instanceof Blob))apiResponseCache.set(responseKey,{value:cloneApiValue(b),expiresAt:Date.now()+API_READ_TTL_MS});
    return b;
  }
