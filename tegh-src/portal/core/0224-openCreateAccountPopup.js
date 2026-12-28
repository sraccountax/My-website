  // Opens a small modal to create a new GL account without leaving the current
  // form. Reuses the .srp-modal/.srp-modal-open pattern from openVoidTransaction,
  // with its own fully-defined scrim class (see known bug pattern: a class no
  // stylesheet defines renders as a plain block, not an overlay).
  function openCreateAccountPopup(defaultType,onCreated,existingAccount=null){
    const editing=!!existingAccount;
    const prior=document.activeElement,scrim=document.createElement('div');scrim.className='srp-modal-scrim srp-create-account-scrim'; /* R234 V-73: focus goes back here on close */
    scrim.innerHTML=`<section class="srp-modal srp-create-account">
      <header><h2>${editing?'Edit Account':'Create New Account'}</h2><button type="button" data-cga-close aria-label="Close">&times;</button></header>
      <form id="srp-cga-form" class="srp-form">
        <label>Account Code<input name="code" required maxlength="20" placeholder="e.g. 5200" autocomplete="off" value="${editing?esc(existingAccount.code):''}"></label>
        <label>Account Name<input name="name" required maxlength="160" placeholder="e.g. Office Supplies" autocomplete="off" value="${editing?esc(existingAccount.name):''}"></label>
        <label>Account Type<select name="type">
          <option value="asset">Asset</option><option value="liability">Liability</option><option value="equity">Equity</option>
          <option value="income">Income</option><option value="expense">Expense</option>
        </select></label>
        <label>GIFI Code<input name="gifiCode" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" placeholder="e.g. 8810" value="${editing?esc(existingAccount.gifiCode||''):''}"><small>Optional. Tegh suggests a code for standard accounts; review it before tax filing.</small></label>
        <p class="full">Normal balance: <b data-cga-normal></b>${editing?'<br><small>Changing the type only affects how future reports group this account - past postings are not rewritten.</small>':''}</p>
        <div class="full srp-actions">
          <button type="button" class="srp-btn secondary" data-cga-close>Cancel</button>
          <button type="submit" class="srp-btn">${editing?'Save Changes':'Create Account'}</button>
        </div>
      </form>
    </section>`;
    let close;if(uiBlocksOn())close=uiModal(scrim,{backdrop:false});/* P3.4: shared dialog behaviour; this dialog's own backdrop handling stays below */else{
    document.body.append(scrim);document.body.classList.add('srp-modal-open');
    close=()=>{scrim.remove();document.removeEventListener('keydown',onKey);repairScrollLock();if(prior?.isConnected)prior.focus?.()}; /* R234 V-73: keep the scroll lock while a dialog underneath is open */
    const onKey=event=>{if(event.key==='Escape'&&[...document.querySelectorAll('.srp-modal-scrim')].pop()===scrim)close()}; /* R234 V-73: Escape closes only the top dialog */
    document.addEventListener('keydown',onKey);}
    scrim.addEventListener('click',event=>{if(event.target===scrim)close()});
    $$('[data-cga-close]',scrim).forEach(button=>button.onclick=close);
    const form=$('#srp-cga-form',scrim),typeSelect=form.elements.namedItem('type'),codeInput=form.elements.namedItem('code'),gifiInput=form.elements.namedItem('gifiCode'),normalOut=$('[data-cga-normal]',scrim);
    const syncNormal=()=>{normalOut.textContent=['asset','expense'].includes(typeSelect.value)?'Debit':'Credit'};
    typeSelect.value=editing?existingAccount.type:(['asset','liability','equity','income','expense'].includes(defaultType)?defaultType:'expense');typeSelect.onchange=syncNormal;syncNormal();
    codeInput.addEventListener('input',()=>{const pos=codeInput.selectionStart;codeInput.value=codeInput.value.toUpperCase();codeInput.setSelectionRange(pos,pos);if(!editing&&!gifiInput.value&&standardGifiByGlCode[codeInput.value.trim()])gifiInput.value=standardGifiByGlCode[codeInput.value.trim()]});
    gifiInput.addEventListener('input',()=>{gifiInput.value=gifiInput.value.replace(/\D/g,'').slice(0,4)});
    codeInput.focus();
    form.onsubmit=async event=>{
      event.preventDefault();if(!form.reportValidity())return;
      const code=form.code.value.trim().toUpperCase(),name=form.name.value.trim(),type=typeSelect.value,gifiCode=gifiInput.value.trim(),button=$('button[type="submit"]',form);
      button.disabled=true;button.textContent=editing?'Saving…':'Creating…';
      try{
        const result=editing
          ?await api('accounts',{method:'PATCH',json:{id:existingAccount.id,action:'update',code,name,type,gifiCode}})
          :await api('accounts',{method:'POST',json:{code,name,type,gifiCode}});
        const account={id:editing?existingAccount.id:result.account.id,code,name,type,gifiCode:gifiCode||null,isControl:existingAccount?.isControl||false,active:existingAccount?.active??true};
        close();toast(editing?'Account Updated':'Account Created',editing?`${code} · ${name} was updated.`:`${code} · ${name} is ready to use.`,'success');
        if(typeof onCreated==='function')onCreated(account);
      }catch(error){
        button.disabled=false;button.textContent=editing?'Save Changes':'Create Account';
        toast(editing?'Account Not Updated':'Account Not Created',error.message||'Check the code and try again.','error');
      }
    };
  }
  // Appends a "+ Create New Account…" option to an account <select> and opens
  // openCreateAccountPopup when it is chosen, inserting the new account and
  // restoring whatever change handling already existed. Safe to call more than
  // once on the same element (e.g. a select whose options get rebuilt when a
  // sibling control changes) - the sentinel option is always re-added, but the
  // change handler is wrapped only once per element.
  function wireCreateAccountOption(select,defaultType){
    if(!select)return;
    const opt=document.createElement('option');opt.value='__create_account__';opt.textContent='+ Create New Account…';
    select.append(opt);
    if(select.dataset.cgaWired)return;select.dataset.cgaWired='1';
    const original=select.onchange;let lastRealValue=select.value==='__create_account__'?'':select.value;
    select.onchange=event=>{
      if(select.value==='__create_account__'){
        select.value=lastRealValue;
        openCreateAccountPopup(defaultType,account=>{
          const newOpt=document.createElement('option');newOpt.value=account.id;newOpt.textContent=`${account.code} · ${account.name}`;
          const sentinel=select.querySelector('option[value="__create_account__"]');
          if(sentinel)select.insertBefore(newOpt,sentinel);else select.append(newOpt);
          select.value=account.id;lastRealValue=account.id;
          if(typeof original==='function')original.call(select,event);else select.dispatchEvent(new Event('input',{bubbles:true}));
        });
        return;
      }
      lastRealValue=select.value;
      if(typeof original==='function')original.call(select,event);
    };
  }
