  function r187QuickAddDialog(kind,select){
    // Customers and vendors use Tegh's existing quick-create form (the one the invoice editor already offers).
    if(kind==='customer'||kind==='vendor')return new Promise(resolve=>{openQuickEntityPopup(kind,entity=>resolve({id:String(entity.id),label:entity.name})).catch(error=>{toast('Create Option Unavailable',error.message||'Try again.','error');resolve(null)})});
    const previous=document.activeElement,scrim=document.createElement('div');scrim.className='srp-modal-scrim';scrim.setAttribute('role','dialog');scrim.setAttribute('aria-modal','true');scrim.setAttribute('aria-labelledby','r187-qa-title');
    const company=companyAccess(authCache)||{},origin=companyId();
    return new Promise(resolve=>{
      const finish=value=>{r182CloseModal(scrim,previous);resolve(value)};
      const render=(accounts)=>{
        let typesHtml='';
        if(kind==='account'){
          accounts.forEach(a=>r187AccountTypes.set(String(a.id),String(a.type||a.accountType||'')));
          const ids=new Set([...select.options].map(o=>o.value).filter(v=>v&&v!==R187_ADD));
          const listed=accounts.filter(a=>ids.has(String(a.id))),types=[...new Set(listed.map(a=>String(a.type||a.accountType||'')).filter(Boolean))];
          const allowed=(types.length?types:['asset','liability','equity','income','expense']).filter(t=>['asset','liability','equity','income','expense'].includes(t));
          const count=t=>listed.filter(a=>String(a.type||a.accountType)===t).length,preferred=[...allowed].sort((a,b)=>count(b)-count(a))[0]||'expense';
          typesHtml=`<label>Account type<select name="type" required>${allowed.map(t=>`<option value="${t}" ${t===preferred?'selected':''}>${titleCasePhrase(t)}</option>`).join('')}</select></label><label>Code<input name="code" required maxlength="10" pattern="[0-9A-Za-z.\\-]{1,10}" inputmode="numeric"><small>Suggested from the codes already used for this type.</small></label>`;
        }
        scrim.innerHTML=`<section class="srp-modal r187-quick-add"><header class="r182-modal-head"><div><small>${esc(company.name||'')}</small><h2 id="r187-qa-title">${kind==='customer'?'New customer':kind==='vendor'?'New vendor':'New General Ledger account'}</h2><p>${kind==='account'?'The account is added to your chart of accounts and selected here.':'Add the name now; fill in the address, terms and the rest later in '+(kind==='customer'?'Customers':'Vendors')+'.'}</p></div><button type="button" class="r182-close" data-r187-qa-close aria-label="Close">&times;</button></header>
          <form class="srp-form" data-r187-qa-form novalidate>${typesHtml}<label class="full">${kind==='account'?'Account name':'Name'}<input name="name" required maxlength="160" autocomplete="off"></label>${kind==='account'?'':`<label class="full">Email (optional)<input name="email" type="email" maxlength="160"></label>`}
          <p class="full srp-note" data-r187-qa-error role="alert" hidden></p><div class="full srp-actions"><button type="button" class="srp-btn secondary" data-r187-qa-close>Cancel</button><button type="submit" class="srp-btn" data-r187-qa-save>Add and select</button></div></form></section>`;
        const form=$('[data-r187-qa-form]',scrim);
        if(kind==='account'){
          const used=new Set(accounts.map(a=>String(a.code)));
          const base={asset:1000,liability:2000,equity:3000,income:4000,expense:5000},top={asset:1999,liability:2999,equity:3999,income:4999,expense:9998};
          const suggest=()=>{const t=form.type.value,codes=accounts.filter(a=>String(a.type||a.accountType)===t).map(a=>Number(a.code)).filter(n=>Number.isFinite(n)&&n>=base[t]&&n<=top[t]);let c=(codes.length?Math.max(...codes):base[t])+10;c=Math.ceil(c/10)*10;while(used.has(String(c))&&c<top[t])c+=10;if(c>top[t]){c=base[t]+1;while(used.has(String(c))&&c<top[t])c++}form.code.value=String(c)};
          form.type.onchange=suggest;suggest();
        }
        $$('[data-r187-qa-close]',scrim).forEach(b=>b.onclick=()=>finish(null));
        scrim.addEventListener('keydown',e=>{if(e.key==='Escape')finish(null)});
        setTimeout(()=>form.name.focus(),0);
        form.onsubmit=async e=>{e.preventDefault();if(!form.reportValidity())return;const btn=$('[data-r187-qa-save]',form),err=$('[data-r187-qa-error]',form);btn.disabled=true;err.hidden=true;
          try{
            if(companyId()!==origin)throw Error('The company changed. Close this and try again.');
            const name=form.name.value.trim();let id='',label=name;
            if(kind==='customer'){const r=await api('customers',{method:'POST',json:{name,email:form.email.value.trim(),phone:'',billingAddress:'',country:company.country||'Canada',province:company.province||''}});id=r.customer?.id||r.id}
            else if(kind==='vendor'){const r=await api('vendors',{method:'POST',json:{name,email:form.email.value.trim(),address:'',defaultTermsDays:30,currency:company.currency||baseCur(),country:company.country||'Canada',province:company.province||''}});id=r.vendor?.id||r.id}
            else{const code=form.code.value.trim(),type=form.type.value;const r=await api('accounts',{method:'POST',json:{code,name,type}});id=r.account?.id||r.id;label=`${code} · ${name}`;if(id){r187AccountTypes.set(String(id),type);r187CreatedAccounts.push({id:String(id),label,type})}}
            if(!id)throw Error('Tegh did not return the new record.');
            invalidateWorkspaceState('quick-add-'+kind);
            toast(kind==='account'?'Account added':kind==='customer'?'Customer added':'Vendor added',`${label} is ready and selected.`,'success');finish({id:String(id),label});
          }catch(error){btn.disabled=false;err.hidden=false;err.textContent=userFacingError(error)}};
      };
      document.body.append(scrim);document.body.classList.add('srp-modal-open');
      scrim.innerHTML='<section class="srp-modal r187-quick-add"><p>Loading…</p></section>';
      (kind==='account'?workspace().then(w=>w.accounts||[]).catch(()=>[]):Promise.resolve([])).then(render);
    });
  }
