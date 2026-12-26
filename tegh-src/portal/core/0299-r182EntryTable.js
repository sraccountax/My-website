  function r182EntryTable(title,lines,cur){if(!lines?.length)return '';const dr=lines.reduce((a,l)=>a+l.debitCents,0);return `<h4>${esc(title)}</h4><table class="r182-entry"><thead><tr><th>Account</th><th class="num">Debit</th><th class="num">Credit</th></tr></thead><tbody>${lines.map(l=>`<tr><td>${esc(l.account)}</td><td class="num">${l.debitCents?money(l.debitCents,cur):''}</td><td class="num">${l.creditCents?money(l.creditCents,cur):''}</td></tr>`).join('')}</tbody><tfoot><tr><td>Total</td><td class="num">${money(dr,cur)}</td><td class="num">${money(dr,cur)}</td></tr></tfoot></table>`}
  async function r182CorrectionReview(payload,{number,onSaved}){
    let p;try{p=(await api('invoices/correction/preview',{method:'POST',json:payload})).preview}catch(error){toast('Correction not possible',userFacingError(error),'error');return}
    const cur=p.baseCurrency||baseCur(),b=p.before,a=p.after,diff=a.totalCents-b.totalCents,statusText=s=>s==='paid'?'Paid':'Open';
    const blockers=p.blockers||[];
    const {scrim,close}=r182Modal(`<header class="r182-modal-head"><div><small>Review correction</small><h2>Invoice ${esc(number)}</h2><p>Nothing is saved until you choose Save correction.</p></div><button type="button" class="srp-btn secondary" data-r182-close aria-label="Close">✕</button></header>
      <div class="r182-review-body">
        ${blockers.length?`<div class="r182-blockers" role="alert"><b>This correction cannot be saved</b><ul>${blockers.map(x=>`<li><span>${esc(x.message)}</span><small>${esc(x.instead)}</small></li>`).join('')}</ul></div>`:''}
        <table class="r182-compare"><thead><tr><th></th><th class="num">Before</th><th class="num">After</th></tr></thead><tbody>
          <tr><td>Invoice date</td><td class="num">${esc(date(b.issueDate))}</td><td class="num">${esc(date(a.issueDate))}</td></tr>
          <tr><td>Subtotal</td><td class="num">${money(b.subtotalCents,cur)}</td><td class="num">${money(a.subtotalCents,cur)}</td></tr>
          <tr><td>Tax</td><td class="num">${money(b.taxCents,cur)}</td><td class="num">${money(a.taxCents,cur)}</td></tr>
          <tr class="r182-strong"><td>Total</td><td class="num">${money(b.totalCents,cur)}</td><td class="num">${money(a.totalCents,cur)} <small>(${diff>=0?'+':''}${money(diff,cur)})</small></td></tr>
          ${p.paidCents?`<tr><td>Paid</td><td class="num">${money(p.paidCents,cur)}</td><td class="num">${money(p.paidCents,cur)}</td></tr>`:''}
          <tr><td>Open balance</td><td class="num">${money(b.balanceCents,cur)} · ${statusText(b.status)}</td><td class="num">${money(a.balanceCents,cur)} · ${statusText(a.status)}</td></tr>
        </tbody></table>
        ${p.customerCreditCents?`<p class="r182-credit"><b>Customer credit ${money(p.customerCreditCents,cur)}.</b> The payment stays as received. The amount paid above the new total stays with the customer as a credit: apply it to another invoice in Apply Payment, or refund it.</p>`:''}
        ${p.periodNote?`<p class="srp-note">${esc(p.periodNote)}</p>`:''}
        ${p.accountingBasis==='cash'?'<p class="srp-note">Cash basis: no accounting entry is posted now; revenue and tax are recorded when payments arrive.</p>':''}
        <details class="r182-entries" ${blockers.length?'':'open'}><summary>Accounting entries</summary>${r182EntryTable('1. Original entry reversed',p.entries?.reversal,cur)}${r182EntryTable('2. Corrected entry',p.entries?.corrected,cur)}</details>
        ${p.emailed?'<p class="srp-note">This invoice was emailed before. After saving you can send the corrected copy; nothing is sent automatically.</p>':''}
        ${blockers.length?'':`<label class="r182-reason">Reason for the correction <small>(kept in the invoice history)</small><textarea name="reason" rows="2" maxlength="500" required placeholder="For example: wrong quantity on line 2"></textarea></label><p class="r182-error" data-r182-error role="alert" hidden></p>`}
      </div>
      <footer class="r182-modal-foot r182-review-foot"><button type="button" class="srp-btn secondary" data-r182-close>${blockers.length?'Close':'Back to editing'}</button>${blockers.length?'':'<button type="button" class="srp-btn" data-r182-save>Save correction</button>'}</footer>`,'r182-review');
    const save=$('[data-r182-save]',scrim);if(!save)return;const operationKey=crypto.randomUUID();
    save.onclick=async()=>{const reason=$('[name="reason"]',scrim).value.trim(),err=$('[data-r182-error]',scrim);if(!reason){err.hidden=false;err.textContent='Enter the reason for this correction.';$('[name="reason"]',scrim).focus();return}
      save.disabled=true;save.textContent='Saving…';
      try{const out=(await api('invoices/correction',{method:'POST',json:{...payload,reason,operationKey}})).correction;close();
        toast('Invoice corrected',`${number} now totals ${money(out.after.totalCents,cur)}.${out.customerCreditCents?` Customer credit ${money(out.customerCreditCents,cur)}.`:''}`,'success');
        onSaved?.(out);
        if(out.emailed){const {scrim:s2,close:c2}=r182Modal(`<header class="r182-modal-head"><div><h2>Send the corrected invoice?</h2><p>${esc(number)} was emailed before the correction. The customer still has the old copy.</p></div></header><footer class="r182-modal-foot"><button type="button" class="srp-btn secondary" data-r182-close>Not now</button><button type="button" class="srp-btn" data-r182-send>Send corrected copy</button></footer>`);
          $('[data-r182-send]',s2).onclick=async()=>{c2();const t0=Date.now();while(Date.now()-t0<15000){const b=document.querySelector('[data-r20-send]:not([disabled])');if(b){b.click();return}await new Promise(r=>setTimeout(r,250))}toast('Open Send','Use Send on the invoice to email the corrected copy.','warning')}}
      }catch(error){save.disabled=false;save.textContent='Save correction';err.hidden=false;err.textContent=userFacingError(error)}};
  }
