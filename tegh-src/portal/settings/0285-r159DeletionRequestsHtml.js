  // R159: company owners' requests to delete a company permanently, decided here by the platform owner.
  function r159DeletionRequestsHtml(requests,unavailable){
    const pending=requests.filter(r=>r.status==='pending'),done=requests.filter(r=>r.status!=='pending').slice(0,10);
    const counts=r=>r.recordCounts?`${Number(r.recordCounts.rows||0).toLocaleString()} records in ${r.recordCounts.tables} tables (${r.recordCounts.invoices} invoices, ${r.recordCounts.bills} vendor invoices, ${r.recordCounts.journalEntries} journal entries)`:'';
    return `<section class="srp-card r159-deletions" data-r159-deletions><div class="srp-section-title"><div><small>Tegh support</small><h2>Company deletion requests</h2><p>A company owner asks; you decide. Approving deletes the company permanently with its deletion log. Rejecting keeps it archived, and the owner can restore it. The owner is told by email either way.</p></div><span class="srp-status ${pending.length?'warning':'posted'}">${pending.length} waiting</span></div>
      ${unavailable?`<p class="srp-muted">${esc(unavailable)}</p>`:''}
      ${pending.length?pending.map(r=>`<article class="r159-request-card" data-r159-request-card="${esc(r.id)}"><header><div><b>${esc(r.companyName)}</b><small>Requested by ${esc(r.requestedByEmail)} · ${esc(date(String(r.createdAt).slice(0,10)))} · backup ${r.backupConfirmed?'confirmed':'not confirmed'}</small></div></header><p><b>Reason:</b> ${esc(r.reason)}</p>${counts(r)?`<p class="srp-muted">Would remove ${esc(counts(r))}.</p>`:''}
        <form class="srp-form" data-r159-decide="${esc(r.id)}"><label>Type the company name to approve<input name="companyName" autocomplete="off"></label><label>Your password (to approve)<input name="password" type="password" autocomplete="current-password"></label><label class="full">Note to the owner (required to reject)<input name="note" maxlength="1000"></label><div class="full srp-actions"><button type="submit" class="srp-btn danger" value="approve">Approve and delete permanently</button><button type="submit" class="srp-btn secondary" value="reject">Reject</button></div></form></article>`).join(''):'<p class="srp-muted">No deletion requests are waiting.</p>'}
      ${done.length?`<details class="r159-request-history"><summary>Earlier decisions (${done.length})</summary><ul>${done.map(r=>`<li><b>${esc(r.companyName)}</b> · ${esc(r.status)}${r.decidedAt?` · ${esc(date(String(r.decidedAt).slice(0,10)))}`:''}${r.decisionNote?` · ${esc(r.decisionNote)}`:''}</li>`).join('')}</ul></details>`:''}</section>`;
  }
  function r159BindDeletionRequests(body,requests,reload){
    $$('[data-r159-decide]',body).forEach(form=>form.onsubmit=async event=>{event.preventDefault();const action=event.submitter?.value==='approve'?'approve':'reject',request=requests.find(r=>r.id===form.dataset.r159Decide),f=name=>form.elements.namedItem(name).value;
      if(action==='approve'&&(!f('companyName')||!f('password'))){toast('Not approved','Type the company name and your password to approve.','error');return}
      if(action==='reject'&&f('note').trim().length<5){toast('Not rejected','Write a short note to the owner to reject the request.','error');return}
      if(action==='approve'&&!await teghConfirm(`Delete ${request?.companyName||'this company'} permanently? This cannot be undone.`,{title:'Approve deletion',confirmLabel:'Delete permanently',danger:true}))return;
      $$('button',form).forEach(b=>b.disabled=true);
      try{await api('admin/deletion-requests',{method:'POST',json:{action,requestId:form.dataset.r159Decide,companyName:f('companyName'),password:f('password'),note:f('note')}});toast(action==='approve'?'Company deleted':'Request rejected',action==='approve'?`${request?.companyName||'The company'} was deleted permanently. The owner was told by email.`:'The company stays archived. The owner was told by email.','success');
        if(action==='approve'&&request&&(companyId()===request.companyId))return transitionAfterCompanyDeletion({deleted:true,companyId:request.companyId,deletedCompanyIds:[request.companyId],notice:'Company deleted.'});reload()}
      catch(error){toast(action==='approve'?'Not deleted':'Not rejected',userFacingError(error),'error');$$('button',form).forEach(b=>b.disabled=false)}});
  }
  // R174: Site & Release Settings — what the platform owner changes when moving from the beta to production, without a
  // new release: release stage, sign-up, the top-bar notice and labels, business details, policy pages and the beta
  // wording on the public pages. Every save asks for a reason and is kept in the change history.
  function r174LoadSiteRenderer(){
    if(window.TeghSiteText)return Promise.resolve(window.TeghSiteText);
    return new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='/assets/tegh-site-r174.js?v=r174';s.onload=()=>resolve(window.TeghSiteText);s.onerror=()=>reject(new Error('The preview could not be loaded.'));document.head.append(s)});
  }
