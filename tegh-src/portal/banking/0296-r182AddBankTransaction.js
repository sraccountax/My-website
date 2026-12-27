  async function r182AddBankTransaction({bankAccountId='',onDone}={}){
    let banks=[];try{banks=((await api('bank-accounts',{noCache:true})).bankAccounts||[]).filter(b=>b.active!==false)}catch(error){toast('Bank accounts unavailable',error.message,'error');return}
    if(!banks.length){toast('No bank account yet','Add a bank or credit-card account under Banking › Bank Accounts first.','error');return}
    const previous=document.activeElement,scrim=document.createElement('div');scrim.className='srp-modal-scrim';scrim.setAttribute('role','dialog');scrim.setAttribute('aria-modal','true');scrim.setAttribute('aria-labelledby','r182-add-title');
    const pick=banks.find(b=>b.id===bankAccountId)||banks[0];
    scrim.innerHTML=`<section class="srp-modal r182-add-tx"><header class="r182-modal-head"><div><small>Banking</small><h2 id="r182-add-title">Add bank transaction</h2><p>For transactions you know about without a statement, such as rent or a loan payment each month.</p></div><button type="button" class="srp-btn secondary" data-r182-close aria-label="Close">×</button></header>
      <form class="srp-form r182-add-form" data-r182-add novalidate>
        <label class="full">Bank or card account<select name="bankAccountId" required>${banks.map(b=>`<option value="${esc(b.id)}" ${b.id===pick.id?'selected':''}>${esc(b.name)}${b.maskedNumber?` · ${esc(b.maskedNumber)}`:''} · ${esc(b.currency||baseCur())}</option>`).join('')}</select></label>
        <fieldset class="full r182-direction"><legend>Money</legend><label><input type="radio" name="direction" value="out" checked> <span><b>Money out</b><small>Payment, fee, withdrawal</small></span></label><label><input type="radio" name="direction" value="in"> <span><b>Money in</b><small>Deposit, refund, interest</small></span></label></fieldset>
        ${uiBlocksOn()?uiField("Amount",`<input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" required placeholder="0.00">`):`<label>Amount<input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" required placeholder="0.00"></label>`}
        ${uiBlocksOn()?uiField("Date",`<input name="date" type="date" value="${esc(todayIso())}" max="${esc(todayIso())}" required>`):`<label>Date<input name="date" type="date" value="${esc(todayIso())}" max="${esc(todayIso())}" required></label>`}
        ${uiBlocksOn()?uiField("Description",`<input name="description" maxlength="500" required placeholder="e.g. Office rent – Main St">`,"full"):`<label class="full">Description<input name="description" maxlength="500" required placeholder="e.g. Office rent – Main St"></label>`}
        <label>Reference <small>(optional)</small><input name="reference" maxlength="120" placeholder="Cheque or confirmation number"></label>
        <label>Remarks <small>(optional)</small><input name="remarks" maxlength="500"></label>
        <div class="full r182-repeat"><label class="srp-check"><input type="checkbox" name="repeat"> Repeat every month</label><label data-r182-repeat-months hidden>For how many months (including this one)<input name="repeatMonths" type="number" min="2" max="24" step="1" value="3"></label><small data-r182-repeat-note hidden></small></div>
        <p class="full srp-note">Entered by hand: the line waits in Match and Post, unposted, like an imported one. If you later import the statement, Tegh flags a line with the same amount within 5 days so it is not counted twice.</p>
        <p class="full r182-error" role="alert" data-r182-error hidden></p>
        <footer class="full r182-modal-foot"><button type="button" class="srp-btn secondary" data-r182-close>Cancel</button><button type="submit" class="srp-btn" data-r182-save>Add transaction</button></footer>
      </form></section>`;
    document.body.append(scrim);document.body.classList.add('srp-modal-open');
    const form=$('[data-r182-add]',scrim),err=$('[data-r182-error]',scrim),close=()=>r182CloseModal(scrim,previous);
    $$('[data-r182-close]',scrim).forEach(b=>b.onclick=close);scrim.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
    const syncRepeat=()=>{const on=form.repeat.checked,months=Math.max(2,Math.min(24,Number(form.repeatMonths.value||2)));$('[data-r182-repeat-months]',form).hidden=!on;const note=$('[data-r182-repeat-note]',form);note.hidden=!on;
      if(on&&form.date.value){const d=new Date(form.date.value+'T00:00:00Z'),day=d.getUTCDate(),last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+months-1,1));const endDay=Math.min(day,new Date(Date.UTC(last.getUTCFullYear(),last.getUTCMonth()+1,0)).getUTCDate());const endIso=new Date(Date.UTC(last.getUTCFullYear(),last.getUTCMonth(),endDay)).toISOString().slice(0,10);note.textContent=`${months} lines, ${date(form.date.value)} to ${date(endIso)}, same day each month (the last day in shorter months). Dates after today are not allowed.`}};
    form.repeat.onchange=syncRepeat;form.repeatMonths.oninput=syncRepeat;form.date.onchange=syncRepeat;
    setTimeout(()=>form.amount.focus(),0);
    const operationKey='r182-add-'+Date.now().toString(36)+Math.random().toString(36).slice(2,10);
    form.onsubmit=async e=>{e.preventDefault();err.hidden=true;if(!form.reportValidity())return;let cents=0;try{cents=centsFromInput(form.amount.value)}catch{cents=0}if(!(cents>0)){err.textContent='Enter an amount above zero.';err.hidden=false;return}
      const btn=$('[data-r182-save]',form);btn.disabled=true;
      try{const r=await api('bank-transactions/add',{method:'POST',json:{bankAccountId:form.bankAccountId.value,date:form.date.value,description:form.description.value.trim(),reference:form.reference.value.trim(),remarks:form.remarks.value.trim(),amountCents:form.direction.value==='in'?cents:-cents,repeatMonths:form.repeat.checked?Number(form.repeatMonths.value||1):1,operationKey}});
        const n=(r.transactions||[]).length;close();toast(n===1?'Transaction added':`${n} transactions added`,'Waiting in Match and Post, unposted.','success');if(typeof onDone==='function')onDone(r)}
      catch(error){err.textContent=error.message;err.hidden=false;btn.disabled=false}};
  }
  // R182: change the description, reference or remarks of an unposted, unmatched bank line.
  function r182EditBankDescription(row,{onDone}={}){
    const previous=document.activeElement,scrim=document.createElement('div');scrim.className='srp-modal-scrim';scrim.setAttribute('role','dialog');scrim.setAttribute('aria-modal','true');scrim.setAttribute('aria-labelledby','r182-edit-title');
    const day=row.date||row.transactionDate,amount=Number(row.foreignAmountCents??row.amountCents??0);
    scrim.innerHTML=`<section class="srp-modal r182-add-tx"><header class="r182-modal-head"><div><small>${esc(date(day))} · ${esc(money(amount,row.currency||baseCur()))}</small><h2 id="r182-edit-title">Edit description</h2><p>Only lines that are not posted or matched can change. The change is kept in the audit trail.</p></div><button type="button" class="srp-btn secondary" data-r182-close aria-label="Close">×</button></header>
      <form class="srp-form r182-add-form" data-r182-edit>${uiBlocksOn()?uiField("Description",`<input name="description" maxlength="500" required value="${esc(row.description||'')}">`,"full"):`<label class="full">Description<input name="description" maxlength="500" required value="${esc(row.description||'')}"></label>`}<label>Reference <small>(optional)</small><input name="reference" maxlength="120" value="${esc(row.reference||'')}"></label><label>Remarks <small>(optional)</small><input name="remarks" maxlength="500" value="${esc(row.remarks||'')}"></label>
      <p class="full r182-error" role="alert" data-r182-error hidden></p><footer class="full r182-modal-foot"><button type="button" class="srp-btn secondary" data-r182-close>Cancel</button><button type="submit" class="srp-btn">Save</button></footer></form></section>`;
    document.body.append(scrim);document.body.classList.add('srp-modal-open');
    const form=$('[data-r182-edit]',scrim),err=$('[data-r182-error]',scrim),close=()=>r182CloseModal(scrim,previous);
    $$('[data-r182-close]',scrim).forEach(b=>b.onclick=close);scrim.addEventListener('keydown',e=>{if(e.key==='Escape')close()});setTimeout(()=>{form.description.focus();form.description.select()},0);
    form.onsubmit=async e=>{e.preventDefault();err.hidden=true;if(!form.reportValidity())return;const btn=$('button[type=submit]',form);btn.disabled=true;
      try{await api('bank-transactions/edit',{method:'POST',json:{transactionId:row.id,date:day,description:form.description.value.trim(),reference:form.reference.value.trim(),remarks:form.remarks.value.trim(),amountCents:amount}});close();toast('Description saved','The bank line was updated.','success');if(typeof onDone==='function')onDone()}
      catch(error){err.textContent=error.message;err.hidden=false;btn.disabled=false}};
  }

  // R186: unpost a posted line from Match and Post. The server's preview says what will change before anything does.
  async function r186UnpostBankLine(tx,{companyId:cid='',onDone}={}){
    let p;try{p=await api('bank-transactions/unpost-preview',{companyId:cid||undefined,params:{transactionId:String(tx.id)},noCache:true})}catch(error){toast('This line cannot be checked',error.message||'Try again in a moment.','error');return}
    const previous=document.activeElement,scrim=document.createElement('div');scrim.className='srp-modal-scrim srp-void-scrim';scrim.setAttribute('role','dialog');scrim.setAttribute('aria-modal','true');scrim.setAttribute('aria-labelledby','r186-unpost-title');
    const cur=tx.currency||baseCur(),blocked=(p.blockers||[]).length>0,pend=p.pendingApproval;
    const rows=(p.accountsAffected||[]).map(l=>`<tr><td>${esc(l.accountCode)} ${esc(l.accountName)}</td><td class="num">${l.debitCents?money(l.debitCents):''}</td><td class="num">${l.creditCents?money(l.creditCents):''}</td></tr>`).join('');
    const effects=`<div class="r186-effects-wrap"><ul class="r186-effects">${(p.effects||[]).map(e=>`<li>${esc(e)}</li>`).join('')}</ul></div>${rows?`<h3>Entry that leaves the reports</h3><table class="srp-void-table"><thead><tr><th>Account</th><th class="num">Debit</th><th class="num">Credit</th></tr></thead><tbody>${rows}</tbody></table>`:''}`;
    let bodyHtml;
    if(blocked)bodyHtml=`<div class="srp-void-blocked" data-r186-blocked><b>This line cannot be unposted</b><ul>${p.blockers.map(b=>`<li>${esc(b)}</li>`).join('')}</ul></div><div class="srp-void-actions"><button type="button" class="srp-secondary" data-r186-close>Close</button></div>`;
    else if(pend&&pend.preparedByMe)bodyHtml=`${effects}<div class="srp-void-blocked"><b>Waiting for a second owner</b><p>You asked to unpost this line. ${p.materialityThresholdCents==null?'This request was made while approval limits applied, so':`Because ${esc(money(p.amountCents,cur))} is above the ${esc(money(p.materialityThresholdCents,cur))} approval limit,`} a different Company Owner must approve it.</p></div><div class="srp-void-actions"><button type="button" class="srp-secondary" data-r186-close>Close</button></div>`;
    else if(pend&&pend.canApprove)bodyHtml=`${effects}<form data-r186-form><p class="srp-note">${esc(pend.preparedByName||'Another user')} asked to unpost this line: “${esc(pend.reason)}”</p><div class="srp-void-actions"><button type="button" class="srp-secondary" data-r186-close>Cancel</button><button type="submit" class="srp-danger" data-r186-submit>Approve and unpost</button></div></form>`;
    else if(pend)bodyHtml=`${effects}<div class="srp-void-blocked"><b>Waiting for approval</b><p>Another user asked to unpost this line. A different Company Owner must approve it.</p></div><div class="srp-void-actions"><button type="button" class="srp-secondary" data-r186-close>Close</button></div>`;
    else bodyHtml=`${effects}<form data-r186-form>${p.dualControlRequired?`<p class="srp-note">${esc(money(p.amountCents,cur))} is above the ${esc(money(p.materialityThresholdCents,cur))} approval limit. Your request is saved and a different Company Owner approves it before the books change.</p>`:''}<label>${p.ownerCorrection?'Why does this line need correcting?':'Why are you unposting this line?'}<textarea name="reason" rows="3" minlength="12" maxlength="500" required placeholder="For example: posted to the wrong account; it should be office supplies."></textarea><small>At least 12 characters. This is kept with the audit record.</small></label><label class="srp-void-confirm"><input type="checkbox" name="confirmed" required><span>I understand the original entry is kept in the Day Book and the audit history, and the line goes back to Unposted.</span></label><div class="srp-void-actions"><button type="button" class="srp-secondary" data-r186-close>Cancel</button><button type="submit" class="srp-danger" data-r186-submit>${p.ownerCorrection?(p.dualControlRequired?'Request correction':'Record correction'):(p.dualControlRequired?'Request unpost':'Unpost')}</button></div></form>`;
    scrim.innerHTML=`<section class="srp-modal srp-void r186-unpost${p.ownerCorrection?' r186-correct':''}"><header><h2 id="r186-unpost-title">${p.ownerCorrection?'Correct with a journal entry?':'Unpost this line?'}</h2><button type="button" data-r186-close aria-label="Close">&times;</button></header><p class="srp-void-lead">${esc(date(tx.date||tx.transactionDate))} · ${esc(tx.description||'')} · <b>${esc(money(Number(tx.foreignAmountCents??tx.amountCents??0),cur))}</b></p>${bodyHtml}</section>`;
    document.body.append(scrim);document.body.classList.add('srp-modal-open');
    const close=()=>r182CloseModal(scrim,previous);$$('[data-r186-close]',scrim).forEach(b=>b.onclick=close);scrim.addEventListener('keydown',e=>{if(e.key==='Escape')close()});scrim.addEventListener('click',e=>{if(e.target===scrim)close()});
    const form=$('[data-r186-form]',scrim);setTimeout(()=>(form?.reason||$('[data-r186-close]',scrim))?.focus(),0);
    const operationKey='r186-unpost-'+(crypto.randomUUID?crypto.randomUUID().replaceAll('-',''):Date.now().toString(36)+Math.random().toString(36).slice(2,12));
    if(form)form.onsubmit=async e=>{e.preventDefault();if(!form.reportValidity())return;const btn=$('[data-r186-submit]',form),label=btn.textContent;btn.disabled=true;btn.textContent='Working…';
      try{const json=pend&&pend.canApprove?{transactionId:String(tx.id),approvalId:pend.approvalId,operationKey}:{transactionId:String(tx.id),reason:form.reason.value.trim(),confirmed:form.confirmed.checked,operationKey};
        const r=await api('bank-transactions/unpost',{companyId:cid||undefined,method:'POST',json});close();
        if(r.pendingApproval)toast('Second owner required',r.message||'A different Company Owner must approve this.','success');
        else toast('Line unposted',r.message||'The line is back in Unposted.','success');
        if(typeof onDone==='function')onDone(r)}
      catch(error){btn.disabled=false;btn.textContent=label;toast('The line was not unposted',error.message||'Nothing was changed.','error')}};
  }
  // R186b: unmatch a bank line from the Actions menu in Match and Post. The server (operations/reconciliation-unmatch)
  // removes the match, reverses any reconciliation adjustment entry on the unmatch date and keeps the audit record; it
  // refuses a match inside a completed reconciliation. Nothing is deleted.
  function r186UnmatchBankLine(tx,{companyId:cid='',onDone}={}){
    const previous=document.activeElement,scrim=document.createElement('div');scrim.className='srp-modal-scrim srp-void-scrim';scrim.setAttribute('role','dialog');scrim.setAttribute('aria-modal','true');scrim.setAttribute('aria-labelledby','r186-unmatch-title');
    const cur=tx.currency||baseCur(),back=tx.status==='posted'?'Posted':'Unposted';
    scrim.innerHTML=`<section class="srp-modal srp-void r186-unpost r186-unmatch"><header><h2 id="r186-unmatch-title">Unmatch this line?</h2><button type="button" data-r186-close aria-label="Close">&times;</button></header><p class="srp-void-lead">${esc(date(tx.date||tx.transactionDate))} · ${esc(tx.description||'')} · <b>${esc(money(Number(tx.foreignAmountCents??tx.amountCents??0),cur))}</b></p>
      <div class="r186-effects-wrap"><ul class="r186-effects"><li>The match between this bank line and its entry in the books is removed. Nothing is deleted.</li><li>The bank line goes back to ${back} in Match and Post, and the book entry is unmatched again.</li><li>If the match created a reconciliation adjustment entry, a reversing journal entry is recorded today.</li><li>The reason is kept with the audit record.</li></ul></div>
      <form data-r186-form><label>Why are you unmatching this line?<textarea name="reason" rows="3" minlength="12" maxlength="500" required placeholder="For example: matched to the wrong deposit."></textarea><small>At least 12 characters.</small></label><label class="srp-void-confirm"><input type="checkbox" name="confirmed" required><span>I understand the line and the book entry will no longer be matched.</span></label><div class="srp-void-actions"><button type="button" class="srp-secondary" data-r186-close>Cancel</button><button type="submit" class="srp-danger" data-r186-submit>Unmatch</button></div></form></section>`;
    document.body.append(scrim);document.body.classList.add('srp-modal-open');
    const close=()=>r182CloseModal(scrim,previous);$$('[data-r186-close]',scrim).forEach(b=>b.onclick=close);scrim.addEventListener('keydown',e=>{if(e.key==='Escape')close()});scrim.addEventListener('click',e=>{if(e.target===scrim)close()});
    const form=$('[data-r186-form]',scrim);setTimeout(()=>form.reason.focus(),0);
    form.onsubmit=async e=>{e.preventDefault();if(!form.reportValidity())return;const btn=$('[data-r186-submit]',form);btn.disabled=true;btn.textContent='Working…';
      try{const r=await api('operations/reconciliation-unmatch',{companyId:cid||undefined,method:'POST',json:{matchGroupId:String(tx.matchGroupId),reason:form.reason.value.trim(),reasonCode:'other',unreconcileDate:todayIso()}});close();
        toast('Line unmatched',r.adjustmentReversalJournalEntryId?'The match was removed and its adjustment entry was reversed.':'The match was removed. The line is back in '+back+'.','success');if(typeof onDone==='function')onDone(r)}
      catch(error){btn.disabled=false;btn.textContent='Unmatch';toast('The line was not unmatched',error.message||'Nothing was changed.','error')}};
  }
  // R186: edit an unposted line in Match and Post: date, direction, amount, description, reference and remarks.
  function r186EditBankLine(tx,{companyId:cid='',onDone}={}){
    const previous=document.activeElement,scrim=document.createElement('div');scrim.className='srp-modal-scrim';scrim.setAttribute('role','dialog');scrim.setAttribute('aria-modal','true');scrim.setAttribute('aria-labelledby','r186-edit-title');
    const day=String(tx.date||tx.transactionDate||'').slice(0,10),amount=Number(tx.foreignAmountCents??tx.amountCents??0),cur=tx.currency||baseCur(),abs=(Math.abs(amount)/100).toFixed(2);
    scrim.innerHTML=`<section class="srp-modal r182-add-tx r186-edit-tx"><header class="r182-modal-head"><div><small>${esc(tx.bankAccountName||'Bank line')} · ${esc(cur)}</small><h2 id="r186-edit-title">Edit unposted line</h2><p>Only lines that are not posted or matched can change. The change is kept in the audit history, with the original values.</p></div><button type="button" class="r182-close" data-r182-close aria-label="Close">&times;</button></header>
      <form class="srp-form r182-add-form" data-r186-edit novalidate>
        <fieldset class="full r182-direction"><legend>Money</legend><label><input type="radio" name="direction" value="out" ${amount<0?'checked':''}> <span><b>Money out</b><small>Payment, fee, withdrawal</small></span></label><label><input type="radio" name="direction" value="in" ${amount>0?'checked':''}> <span><b>Money in</b><small>Deposit, refund, transfer in</small></span></label></fieldset>
        ${uiBlocksOn()?uiField("Amount",`<input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" required value="${esc(abs)}">`):`<label>Amount<input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" required value="${esc(abs)}"></label>`}
        ${uiBlocksOn()?uiField("Date",`<input name="date" type="date" value="${esc(day)}" max="${esc(todayIso())}" required>`):`<label>Date<input name="date" type="date" value="${esc(day)}" max="${esc(todayIso())}" required></label>`}
        ${uiBlocksOn()?uiField("Description",`<input name="description" maxlength="500" required value="${esc(tx.description||'')}">`,"full"):`<label class="full">Description<input name="description" maxlength="500" required value="${esc(tx.description||'')}"></label>`}
        <label>Reference <small>(optional)</small><input name="reference" maxlength="120" value="${esc(tx.reference||'')}"></label>
        <label>Remarks <small>(optional)</small><input name="remarks" maxlength="500" value="${esc(tx.remarks||'')}"></label>
        <p class="full r182-error" role="alert" data-r182-error hidden></p>
        <footer class="full r182-modal-foot"><button type="button" class="srp-btn secondary" data-r182-close>Cancel</button><button type="submit" class="srp-btn" data-r186-save>Save changes</button></footer>
      </form></section>`;
    document.body.append(scrim);document.body.classList.add('srp-modal-open');
    const form=$('[data-r186-edit]',scrim),err=$('[data-r182-error]',scrim),close=()=>r182CloseModal(scrim,previous);
    $$('[data-r182-close]',scrim).forEach(b=>b.onclick=close);scrim.addEventListener('keydown',e=>{if(e.key==='Escape')close()});setTimeout(()=>form.description.focus(),0);
    form.onsubmit=async e=>{e.preventDefault();err.hidden=true;if(!form.reportValidity())return;let cents=0;try{cents=centsFromInput(form.amount.value)}catch{cents=0}if(!(cents>0)){err.textContent='Enter an amount above zero.';err.hidden=false;return}
      const btn=$('[data-r186-save]',form);btn.disabled=true;
      try{const r=await api('bank-transactions/edit',{companyId:cid||undefined,method:'POST',json:{transactionId:String(tx.id),date:form.date.value,description:form.description.value.trim(),reference:form.reference.value.trim(),remarks:form.remarks.value.trim(),amountCents:form.direction.value==='in'?cents:-cents}});
        close();toast(r.changed===false?'Nothing changed':'Line updated',r.changed===false?'The line already had these values.':'The unposted line was saved. Its suggestion is refreshed if the amount or description changed.','success');if(typeof onDone==='function')onDone(r)}
      catch(error){err.textContent=error.message;err.hidden=false;btn.disabled=false}};
  }

