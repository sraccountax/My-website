  // Works out what a row can be voided as. Returns null when voiding is not
  // the right action for that row, so the button is simply absent rather than
  // present and then refused by the server.
  const VOID_SOURCE_TYPES = {
    invoice:'invoice', bill:'bill', expense:'expense',
    customer_payment:'payment', vendor_payment:'payment',
    bank_transaction:'bank_transaction', bank_payment_match:'bank_transaction',
  };
  function voidTargetForEntry(entry){
    const type=String(entry?.sourceType||'');
    if(!entry||!entry.journalEntryId)return null;        // draft or transaction with no GL posting
    if(/_reversal$/.test(type))return null;              // voided with its original
    if(/^payroll/.test(type))return null;                // Payroll History owns these
    if(type==='bank_transaction_voided')return null;     // R162: a voided bank posting whose line went back to review stays history
    const entityType=VOID_SOURCE_TYPES[type]||'journal';
    const entityId=entityType==='journal'?entry.journalEntryId:(entry.sourceId||entry.journalEntryId);
    return entityId?{entityType,entityId}:null;
  }
  async function restoreVoided(entityType,entityId,onDone){
    const reason=prompt('Why are you putting this transaction back into the financial reports? (at least 12 characters)');
    if(reason===null)return;
    if(String(reason).trim().length<12){toast('A longer reason is needed','Give at least 12 characters so the audit record explains the change.','error');return}
    try{
      const result=await api('voids/restore',{method:'POST',json:{entityType,entityId,reason:String(reason).trim()}});
      toast('Transaction restored',result.message||'It is back in the financial reports.','success');
      if(typeof onDone==='function')onDone();
    }catch(error){toast('It was not restored',error.message||'Nothing was changed.','error')}
  }

  // Voiding a posted transaction. The record is never deleted: voiding takes it
  // out of every financial report while the Day Book and the audit history keep
  // what was posted, who voided it and why.
  async function openVoidTransaction(entityType, entityId, onDone){
    let preview=null;
    try{
      preview=await api('voids/preview',{params:{entityType,entityId}});
    }catch(error){
      toast(error.message&&error.status&&error.status<500?'This cannot be voided yet':'This transaction cannot be checked',error.message||'Try again in a moment.','error');
      return;
    }
    const scrim=document.createElement('div');
    scrim.className='srp-modal-scrim srp-void-scrim';
    const blocked=(preview.blockers||[]).length>0;
    const rows=(preview.accountsAffected||[]).map(line=>
      `<tr><td>${esc(line.accountCode)} ${esc(line.accountName)}</td><td class="num">${line.debitCents?money(line.debitCents):''}</td><td class="num">${line.creditCents?money(line.creditCents):''}</td></tr>`).join('');
    scrim.innerHTML=`<section class="srp-modal srp-void">
      <header><h2>Void this ${esc(String(preview.label||'transaction').toLowerCase())}?</h2>
        <button type="button" data-void-close aria-label="Close">&times;</button></header>
      <p class="srp-void-lead">${esc(preview.explanation||'')}</p>
      ${blocked?`<div class="srp-void-blocked"><b>This cannot be voided yet</b><ul>${(preview.blockers||[]).map(b=>`<li>${esc(b)}</li>`).join('')}</ul></div>`
        :preview.alreadyVoided?`<div class="srp-void-blocked"><b>Already voided</b><p>This transaction is not in the financial reports.</p></div>`
        :`<h3>What will leave the reports</h3>
          <table class="srp-void-table"><thead><tr><th>Account</th><th class="num">Debit</th><th class="num">Credit</th></tr></thead><tbody>${rows}</tbody></table>
          <form id="srp-void-form">
            <label>Why are you voiding this?<textarea name="reason" rows="3" minlength="12" maxlength="500" required
              placeholder="For example: entered twice by mistake, the second copy is being removed."></textarea>
              <small>At least 12 characters. This is kept with the audit record.</small></label>
            ${['invoice','bill'].includes(entityType)?`<fieldset class="srp-void-mode" data-r214-void-mode><legend>How should it be voided?</legend>
              <label><input type="radio" name="mode" value="remove" checked> <span><b>Remove it from the reports</b> — for a document entered by mistake. Earlier reports change.</span></label>
              <label><input type="radio" name="mode" value="reverse_on_date"> <span><b>Reverse it on a date</b> — the original stays where it was and a reversing entry is posted on the date below. Use this when earlier periods were already reported.</span></label>
              <label class="srp-void-date">Reversal date<input type="date" name="voidDate" value="${esc(todayIso())}"></label></fieldset>`:''}
            <label class="srp-void-confirm"><input type="checkbox" name="confirmed" required>
              <span>${['invoice','bill'].includes(entityType)?'I understand how this void changes the financial reports. The record is kept in the Day Book and the audit history.':'I understand this removes the transaction from the financial reports. The record is kept and can be restored.'}</span></label>
            <div class="srp-void-actions">
              <button type="button" class="srp-secondary" data-void-close>Cancel</button>
              <button type="submit" class="srp-danger">Void this transaction</button>
            </div>
          </form>`}
    </section>`;
    let closeVoid;if(uiBlocksOn())closeVoid=uiModal(scrim);/* P3.4: shared dialog behaviour */else{document.body.append(scrim);document.body.classList.add('srp-modal-open');closeVoid=()=>{scrim.remove();document.body.classList.remove('srp-modal-open');document.removeEventListener('keydown',onVoidKey)};const onVoidKey=event=>{if(event.key==='Escape')closeVoid()};document.addEventListener('keydown',onVoidKey);scrim.addEventListener('click',event=>{if(event.target===scrim)closeVoid()})}$$('[data-void-close]',scrim).forEach(button=>button.onclick=closeVoid);
    const form=$('#srp-void-form',scrim);
    if(form)form.onsubmit=async event=>{
      event.preventDefault();
      if(!form.reportValidity())return;
      const button=$('button[type="submit"]',form);
      button.disabled=true;button.textContent='Voiding…';
      try{
        const result=await api('voids/apply',{method:'POST',json:{
          entityType,entityId,reason:form.reason.value.trim(),confirmed:form.confirmed.checked,
          ...(form.elements.mode&&form.elements.mode.value==='reverse_on_date'?{mode:'reverse_on_date',voidDate:form.elements.voidDate.value}:{}),
        }});
        closeVoid();
        toast('Transaction voided',result.message||'It no longer appears in any financial report.','success');
        if(typeof onDone==='function')onDone();
      }catch(error){
        button.disabled=false;button.textContent='Void this transaction';
        toast('This transaction was not voided',error.message||'Nothing was changed.','error');
      }
    };
  }

  function openSourceRecord(sourceType,sourceId){
    const type=String(sourceType||'').toLowerCase();
    if(type==='opening_customer_invoices')return openInvoices();
    if(type==='opening_vendor_bills')return openBills();
    if(type==='invoice'||type==='customer_invoice')return openInvoiceDetails(sourceId);
    if(type.includes('invoice'))return openInvoices({focusId:sourceId});
    if(type==='bill'||type==='vendor_bill')return openDocumentView('bill',sourceId);
    if(type.includes('bill'))return openBills('',sourceId);
    if(type.includes('accounting_note')||type.includes('credit_note')||type.includes('debit_note'))return openDocumentView('note',String(sourceId||''),{side:type.includes('vendor')||type.includes('supplier')?'vendor':'customer'});
    if(type.startsWith('bank_transaction')||type.includes('bank_payment'))return openImportedTransactions(sourceId);
    if(type.includes('customer_payment'))return openPayments('customer');
    if(type.includes('vendor_payment'))return openPayments('vendor');
    if(type.includes('expense'))return openExpenseVouchers();
    if(type.startsWith('world_pay_run'))return openWorldPayroll('runs',String(sourceId||'')); // R223: the exact pay run of the payroll for every country
    if(type.startsWith('india_pay_run')){const packOpen=countryHook('openPayrollRegister');return packOpen?packOpen():openWorldPayroll('register')}
    if(type.includes('payroll'))return (countryHook('openPayrollSource')||(()=>openWorldPayroll('register')))();
    if(type.includes('journal'))return openManualJournals();
    toast('Source workspace unavailable','Open the module shown in the Source column and locate the voucher there.','error');
  }
  // Legacy links into the former dedicated void register now resolve to the
  // canonical Day Book with Status = Voided. The underlying history is retained.
  function openVoidRegister(){return openDayBook('void')}

