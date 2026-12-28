  async function openQuickEntityPopup(kind,onCreated){
    const w=await workspace(),baseCurrency=w.organization?.currency||baseCur(),province=w.organization?.province||'ON',accounts=(w.accounts||[]).filter(a=>a.active!==false&&!a.isControl&&!a.systemControl&&String(a.code||'')!=='9999');
    const title=kind==='customer'?'Add Customer':kind==='vendor'?'Add Vendor':'Add Product or Service';
    const scrim=document.createElement('div');scrim.className='srp-modal-scrim srp-create-account-scrim srp-quick-create-scrim';
    const fields=kind==='customer'?`<label>Customer Name<input name="name" required maxlength="160" autocomplete="off"></label><label>Email Address<input name="email" type="email" maxlength="254"></label>${locationFieldsHtml({country:w.organization?.country||'Canada',province:countryRule(w.organization?.country,'provincialTax',false)?province:''})}<label class="full">Billing Address<textarea name="billingAddress" rows="2" maxlength="500"></textarea></label>`:
      kind==='vendor'?`<label>Vendor Name<input name="name" required maxlength="200" autocomplete="off"></label><label>Email Address<input name="email" type="email" maxlength="254"></label><label>Payment Terms (Days)<input name="defaultTermsDays" type="number" min="0" max="3650" value="30" required></label><label>Currency<select name="currency">${currencyOptions(w,baseCurrency)}</select></label><label class="full">Default Expense or Asset Account<select name="defaultExpenseAccountId"><option value="">No Default Account</option>${accounts.filter(a=>['expense','asset'].includes(a.type)).map(a=>`<option value="${esc(a.id)}">${esc(a.code)} · ${esc(a.name)}</option>`).join('')}</select></label>`:
      `<label>Type<select name="kind"><option value="service">Service</option><option value="product">Product</option></select></label><label>Code<input name="code" maxlength="60" autocomplete="off"></label><label class="full">Name<input name="name" required maxlength="180" autocomplete="off"></label><label class="full">Description<textarea name="description" rows="2" maxlength="500"></textarea></label>${uiBlocksOn()?uiField("Unit Price",`<input name="unitPrice" type="number" min="0" step="0.01" value="0.00" required>`):`<label>Unit Price<input name="unitPrice" type="number" min="0" step="0.01" value="0.00" required></label>`}<label>Sales income GL account<select name="incomeAccountId"><option value="">Default · 4000 Service Revenue</option>${accounts.filter(a=>a.type==='income'&&a.active!==false&&!a.isControl&&!a.systemControl).map(a=>`<option value="${esc(a.id)}">${esc(a.code)} · ${esc(a.name)}</option>`).join('')}</select></label><label class="full srp-check"><input name="taxable" type="checkbox" ${w.organization?.taxRegistered?'checked':''}> Taxable</label>`;
    scrim.innerHTML=`<section class="srp-modal srp-create-account srp-quick-create"><header><h2>${title}</h2><button type="button" data-qe-close aria-label="Close">&times;</button></header><form class="srp-form" data-qe-form>${fields}<div class="full srp-actions"><button type="button" class="srp-btn secondary" data-qe-close>Cancel</button><button type="submit" class="srp-btn">${title}</button></div></form></section>`;
    let close;if(uiBlocksOn())close=uiModal(scrim);/* P3.4: shared dialog behaviour */else{
    document.body.append(scrim);document.body.classList.add('srp-modal-open');
    close=()=>{scrim.remove();document.removeEventListener('keydown',onKey);repairScrollLock()}; /* R234 V-73: repairScrollLock keeps the lock while another dialog is open */
    const onKey=e=>{if(e.key==='Escape'&&[...document.querySelectorAll('.srp-modal-scrim')].pop()===scrim)close()}; /* R234 V-73: Escape closes only the top dialog */document.addEventListener('keydown',onKey);scrim.onclick=e=>{if(e.target===scrim)close()};}$$('[data-qe-close]',scrim).forEach(b=>b.onclick=close);
    const form=$('[data-qe-form]',scrim);wireLocationFields(form);if(kind==='vendor')wireCreateAccountOption($('[name="defaultExpenseAccountId"]',form),'expense');if(kind==='item')wireCreateAccountOption($('[name="incomeAccountId"]',form),'income');
    form.onsubmit=async event=>{event.preventDefault();if(!form.reportValidity())return;const button=$('button[type="submit"]',form);button.disabled=true;button.textContent='Saving…';let entity;try{const data=Object.fromEntries(new FormData(form));
      if(kind==='customer'){const result=await api('customers',{method:'POST',json:{name:data.name,email:data.email||'',phone:'',billingAddress:data.billingAddress||'',country:data.country||'Canada',province:data.province||''}});entity={id:result.customer.id,name:data.name,province:data.province||'',country:data.country||'Canada',email:data.email||'',billingAddress:data.billingAddress||''};}
      else if(kind==='vendor'){const result=await api('vendors',{method:'POST',json:{name:data.name,email:data.email||'',address:'',defaultTermsDays:Number(data.defaultTermsDays||30),currency:data.currency||baseCurrency,defaultExpenseAccountId:data.defaultExpenseAccountId||null}});entity={id:result.vendor.id,name:data.name,email:data.email||'',currency:data.currency||baseCurrency,defaultTermsDays:Number(data.defaultTermsDays||30),defaultExpenseAccountId:data.defaultExpenseAccountId||null};}
      else {const result=await api('portal/products',{method:'POST',json:{kind:data.kind||'service',code:data.code||'',name:data.name,description:data.description||'',unitPriceCents:Math.round(Number(data.unitPrice||0)*100),incomeAccountId:data.incomeAccountId||null,taxable:!!form.elements.namedItem('taxable')?.checked}});entity={id:result.item.id,kind:data.kind||'service',code:data.code||'',name:data.name,description:data.description||'',unitPriceCents:Math.round(Number(data.unitPrice||0)*100),incomeAccountId:data.incomeAccountId||null,taxable:!!form.elements.namedItem('taxable')?.checked,active:true};invalidateWorkspaceState('products');}
    }catch(error){button.disabled=false;button.textContent=title;toast(`${title} Not Saved`,error.message||'Check the details and try again.','error');return}
      quickCreatedEntities[kind].push(entity);close();toast(`${title} Saved`,`${entity.name} is available in this form now.`,'success');
      try{if(typeof onCreated==='function')onCreated(entity)}catch(error){console.warn(`${title} was saved, but the current form did not refresh.`,error);toast(`${title} Saved`,'Reopen this form to select the new record.','warning')}
    };
    setTimeout(()=>form.elements.namedItem('name')?.focus(),30);
  }
  function wireQuickEntityOption(select,kind,options={}){
    if(!select)return;
    const sentinel=`__create_${kind}__`,label=kind==='customer'?'+ Add New Customer…':kind==='vendor'?'+ Add New Vendor…':'+ Add Product or Service…';
    const appendEntity=entity=>{
      if(!entity?.id||select.querySelector(`option[value="${CSS.escape(entity.id)}"]`))return;
      const option=document.createElement('option');option.value=entity.id;option.textContent=kind==='item'?`${entity.code?entity.code+' · ':''}${entity.name}`:entity.name;
      const marker=select.querySelector(`option[value="${sentinel}"]`);if(marker)select.insertBefore(option,marker);else select.append(option);
    };
    for(const entity of quickCreatedEntities[kind]||[])appendEntity(entity);
    let sentinelOption=select.querySelector(`option[value="${sentinel}"]`);
    if(!sentinelOption){sentinelOption=document.createElement('option');sentinelOption.value=sentinel;sentinelOption.textContent=label;select.append(sentinelOption)}
    if(options.selectionKey){select.dataset.teghQuickSelection=options.selectionKey;if(quickEntitySelections[options.selectionKey])setNativeSelectValue(select,quickEntitySelections[options.selectionKey],false);}
    if(select.dataset.quickEntityWired===kind)return;
    select.dataset.quickEntityWired=kind;
    const original=select.onchange;
    let lastRealValue=select.value===sentinel?'':select.value;
    select.onchange=event=>{
      if(select.value===sentinel){
        event.preventDefault?.();event.stopPropagation?.();event.stopImmediatePropagation?.();setNativeSelectValue(select,lastRealValue,false);
        openQuickEntityPopup(kind,entity=>{
          appendEntity(entity);if(typeof options.onCreated==='function')options.onCreated(entity);
          lastRealValue=entity.id;if(options.selectionKey)quickEntitySelections[options.selectionKey]=entity.id;
          // Notify React and every other normal listener only after a real entity exists.
          // This is what makes + Add Customer / Product & Service work on the core React invoice page.
          setNativeSelectValue(select,entity.id,true);
        }).catch(error=>toast('Create Option Unavailable',error.message||'Try again.','error'));
        return;
      }
      lastRealValue=select.value;
      if(options.selectionKey)quickEntitySelections[options.selectionKey]=select.value||'';
      if(typeof original==='function')original.call(select,event);
    };
  }

