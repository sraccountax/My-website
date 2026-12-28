  /** After an archive or a deletion request: leave the company if it was open or selected; otherwise refresh the page. */
  function r159AfterRemoval(result,notice){const id=String(result.companyId||'');let selected=[];try{selected=JSON.parse(localStorage.getItem('sr-accountax-companies')||'[]')}catch{}
    if(id&&(companyId()===id||selected.map(String).includes(id)))return transitionAfterCompanyDeletion({...result,deleted:true,deletedCompanyIds:[id],notice});
    authCache=null;toast('Done',notice,'success');openAccount()}
  async function r159ArchivedCard(card){if(!card)return;let rows=[];
    try{rows=(await api('companies/archived',{noCache:true})).companies||[]}catch(error){card.hidden=false;card.innerHTML=`<h2>Archived companies</h2><p class="srp-muted">${esc(userFacingError(error))}</p>`;return}
    if(!rows.length){card.hidden=true;return}
    const state=r=>{const q=r.deletionRequest;if(!q)return '<span class="srp-status">Archived</span>';
      if(q.status==='pending')return '<span class="srp-status warning">Deletion requested · waiting for Tegh support</span>';
      if(q.status==='rejected')return `<span class="srp-status">Deletion not approved</span>${q.decisionNote?`<br><small>${esc(q.decisionNote)}</small>`:''}`;
      return `<span class="srp-status">Archived</span><br><small>Deletion request ${esc(q.status)}</small>`};
    card.hidden=false;card.innerHTML=`<h2>Archived companies</h2><p>Archived companies are hidden from everyone and cannot be opened. Restore one to use it again.</p>${uiTableHead(["Company","Archived","Status","Action"])}${rows.map(r=>`<tr data-r159-archived-row="${esc(r.id)}"><td><b>${esc(r.name)}</b></td><td>${r.archivedAt?esc(date(String(r.archivedAt).slice(0,10))):'—'}${r.archivedByEmail?`<br><small>${esc(r.archivedByEmail)}</small>`:''}</td><td>${state(r)}</td><td><div class="srp-row-actions"><button class="srp-btn secondary" data-r159-restore="${esc(r.id)}">Restore</button>${r.deletionRequest?.status==='pending'?`<button class="srp-btn secondary" data-r159-cancel="${esc(r.deletionRequest.id)}">Cancel request</button>`:`<button class="srp-btn danger" data-r159-request="${esc(r.id)}">Request deletion</button>`}</div></td></tr>`).join('')}</tbody></table></div>`;
    $$('[data-r159-restore]',card).forEach(b=>b.onclick=async()=>{const r=rows.find(x=>x.id===b.dataset.r159Restore);if(r?.deletionRequest?.status==='pending'&&!await teghConfirm(`Restore ${r.name}? Its pending deletion request is cancelled.`,{title:'Restore company',confirmLabel:'Restore',danger:false}))return;b.disabled=true;try{await api('companies/restore',{method:'POST',json:{companyId:b.dataset.r159Restore}});authCache=null;toast('Company restored',`${r?.name||'The company'} is back in your company list.`,'success');openAccount()}catch(error){toast('Company not restored',userFacingError(error),'error');b.disabled=false}});
    $$('[data-r159-cancel]',card).forEach(b=>b.onclick=async()=>{b.disabled=true;try{await api('companies/deletion-request/cancel',{method:'POST',json:{requestId:b.dataset.r159Cancel}});toast('Request cancelled','The company stays archived. Restore it to use it again.','success');openAccount()}catch(error){toast('Request not cancelled',userFacingError(error),'error');b.disabled=false}});
    $$('[data-r159-request]',card).forEach(b=>b.onclick=()=>openDeleteCompany(rows.find(x=>x.id===b.dataset.r159Request)));
  }

