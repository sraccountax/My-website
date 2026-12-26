  async function installCompanySwitcher(){
    const host=$('.book-context');if(!host||host.dataset.srpSwitcherLoading)return;
    host.dataset.srpSwitcherLoading='1';
    try{
      const a=await auth(),companies=a.companies||[],allowed=new Set(companies.map(c=>c.id)),selectedIds=selectedCompanyIds().filter(id=>allowed.has(id)),effectiveIds=selectedIds.length?selectedIds:(companies[0]?[companies[0].id]:[]),selected=companies.find(c=>c.id===effectiveIds[0])||companies[0]||null,select=$('select',host),consolidated=effectiveIds.length>1;
      if(select)select.hidden=true;
      const signature=JSON.stringify({selected:effectiveIds,platformRole:a.user?.platformRole||'',companies:companies.map(c=>[c.id,c.name,c.role,c.currency,!!c.isTestMode])});
      let wrap=$('.srp-company-switcher',host);if(wrap?.dataset.signature===signature)return;
      if(!wrap){wrap=document.createElement('div');wrap.className='srp-company-switcher';host.append(wrap)}
      wrap.dataset.signature=signature;
      const showTestBadge=!consolidated&&a.user?.platformRole==='platform_owner'&&!!selected?.isTestMode;
      wrap.innerHTML=`<button type="button" class="srp-company-trigger" aria-expanded="false"><span><small>${consolidated?'Consolidated companies':'Company'}</small><b>${consolidated?`${effectiveIds.length} companies selected`:esc(selected?.name||'Add company')}</b></span>${showTestBadge?'<strong class="srp-test-badge" aria-label="Temporary test company">TEST</strong>':''}<em>⌄</em></button><section class="srp-company-menu" hidden><header><b>Select Companies</b><small>${companies.length} available · same base currency required</small></header><div>${companies.map(c=>`<article><label class="srp-company-select"><input type="checkbox" data-company-select="${esc(c.id)}" ${effectiveIds.includes(c.id)?'checked':''}><span><b>${esc(c.name)}</b><small>${esc(c.roleLabel||titleCasePhrase(c.role))} · ${esc(c.currency||baseCur())}</small></span></label><span><button title="Use only this company" data-company-only="${esc(c.id)}">Use only</button></span></article>`).join('')||'<p>No company files yet.</p>'}</div><footer><button class="srp-btn" data-company-apply>View Selected</button><small>Company creation and company administration are in Settings.</small></footer></section>`;
      const trigger=$('.srp-company-trigger',wrap),menu=$('.srp-company-menu',wrap);trigger.onclick=event=>{event.stopPropagation();menu.hidden=!menu.hidden;trigger.setAttribute('aria-expanded',String(!menu.hidden))};
      const applySelection=ids=>{const chosen=companies.filter(c=>ids.includes(c.id)),currencies=[...new Set(chosen.map(c=>c.currency||baseCur()))];if(!chosen.length){toast('Select a company','Choose at least one company file.','error');return}if(currencies.length>1){toast('Companies not combined','Consolidated financials require the same base currency. Choose companies with a common base currency.','error');return}localStorage.setItem('sr-accountax-companies',JSON.stringify(chosen.map(c=>c.id)));localStorage.setItem('sr-accountax-company',chosen[0].id);location.replace('/app.html')};
      $$('[data-company-only]',wrap).forEach(button=>button.onclick=event=>{event.stopPropagation();applySelection([button.dataset.companyOnly])});
      $('[data-company-apply]',wrap).onclick=event=>{event.stopPropagation();applySelection($$('[data-company-select]:checked',wrap).map(input=>input.dataset.companySelect))};
      if(!document.documentElement.dataset.srpCompanyOutside){document.documentElement.dataset.srpCompanyOutside='1';document.addEventListener('click',event=>{if(!event.target.closest?.('.srp-company-switcher'))$$('.srp-company-menu').forEach(x=>x.hidden=true)})}
    }catch{}finally{delete host.dataset.srpSwitcherLoading}
  }

