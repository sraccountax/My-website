  async function workspace(targetCompanyId=''){
    const explainScope=w=>{r181NotePolicy(w);const meta=w.bankTransactionsMeta,page=customPage;if(meta?.complete===false&&page?.isConnected&&page.dataset.teghScope===clientScopeKey()&&!$('[data-bank-preview-scope]',page)){const note=document.createElement('aside');note.className='srp-note';note.dataset.bankPreviewScope='';note.setAttribute('role','status');note.innerHTML=`<b>Bank detail preview: ${Number(meta.returned)} of ${Number(meta.total)} rows.</b> This screen's bank-based lists and their filtered totals cover that preview. Company pending totals are counted separately. <button type="button" class="srp-btn secondary" data-open-complete-bank-register>Search all bank transactions</button>`;$('.srp-page-head',page)?.after(note);$('[data-open-complete-bank-register]',note).onclick=()=>openImportedTransactions()}return w};
    if(targetCompanyId)return explainScope(await api('workspace',{companyId:targetCompanyId}));const ids=selectedCompanyIds();if(ids.length<=1)return explainScope(await api('workspace'));
    const a=await auth(),allowed=new Set((a.companies||[]).map(company=>company.id)),valid=ids.filter(id=>allowed.has(id));if(valid.length<=1)return explainScope(await api('workspace',{companyId:valid[0]||undefined}));
    const workspaces=await Promise.all(valid.map(id=>api('workspace',{companyId:id}))),merged=mergeCompanyWorkspaces(workspaces,(a.companies||[]).filter(company=>valid.includes(company.id)));merged.bankTransactionsMeta={complete:workspaces.every(w=>w.bankTransactionsMeta?.complete!==false),returned:workspaces.reduce((n,w)=>n+(w.bankTransactions||[]).length,0),total:workspaces.reduce((n,w)=>n+Number(w.bankTransactionsMeta?.total??(w.bankTransactions||[]).length),0)};return explainScope(merged);
  }
  async function workspaceSummary(targetCompanyId=''){
    if(targetCompanyId)return api('workspace/summary',{companyId:targetCompanyId});
    const ids=selectedCompanyIds();
    // Consolidated dashboards retain the existing, already-audited merger until
    // the cross-company summary contract is independently exercised.
    if(ids.length>1)return workspace();
    return api('workspace/summary',{companyId:ids[0]||undefined});
  }
  function accountsOptions(data,type='income'){return (data.accounts||[]).filter(a=>a.type===type&&a.active!==false).map(a=>`<option value="${esc(a.id)}">${esc(a.code)} · ${esc(a.name)}</option>`).join('')}
  // R157: the accounting date follows the company's time zone (Toronto unless the company chose another).
  const accountingTimeZone=()=>{const zone=String(companyAccess(authCache)?.timezone||'America/Toronto');window.TeghAccountingTimeZone=zone;return zone};
  const todayIso=()=>{const parts=new Intl.DateTimeFormat('en-CA',{timeZone:accountingTimeZone(),year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()),value=Object.fromEntries(parts.map(part=>[part.type,part.value]));return `${value.year}-${value.month}-${value.day}`};
