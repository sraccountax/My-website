  // R127: post an opening balance for a customer or vendor that already exists.
  function openingBalancePostMarkup(kind,party){
    const owes=kind==='customer'?'the customer owes you':'you owe the vendor';
    return `<div class="full r127-opening" data-opening-post="${esc(kind)}" data-party-id="${esc(party.id)}" data-party-name="${esc(party.name||'')}"><div class="r127-opening-head"><span><b>Opening balance</b><small>Not posted to the General Ledger yet.</small></span><button type="button" class="srp-btn secondary" data-opening-open>Post opening balance</button></div><div class="r127-opening-fields" data-opening-fields hidden><label>Amount<input data-opening-amount inputmode="decimal" placeholder="0.00" aria-describedby="r127-opening-help-${esc(party.id)}"></label><label>Balance date<input data-opening-date type="date"></label><div class="r127-opening-actions"><button type="button" class="srp-btn" data-opening-submit>Post to General Ledger</button><button type="button" class="srp-btn secondary" data-opening-cancel>Cancel</button></div><small id="r127-opening-help-${esc(party.id)}">Positive: ${owes}. Negative: a credit balance. Posts once; later corrections use an adjusting entry.</small><p class="r127-opening-error" data-opening-error role="alert"></p></div></div>`;
  }
  if(!window.__teghOpeningBalancePost){window.__teghOpeningBalancePost=true;document.addEventListener('click',async event=>{
    const box=event.target.closest?.('[data-opening-post]');if(!box)return;
    const fields=$('[data-opening-fields]',box),openBtn=$('[data-opening-open]',box),error=$('[data-opening-error]',box);
    if(event.target.closest('[data-opening-open]')){fields.hidden=false;openBtn.hidden=true;$('[data-opening-amount]',box)?.focus();return}
    if(event.target.closest('[data-opening-cancel]')){fields.hidden=true;openBtn.hidden=false;error.textContent='';return}
    const submit=event.target.closest('[data-opening-submit]');if(!submit)return;
    event.preventDefault();event.stopPropagation();if(submit.disabled)return;
    error.textContent='';const kind=box.dataset.openingPost,id=box.dataset.partyId,name=box.dataset.partyName||kind;
    let cents;try{cents=centsFromInput($('[data-opening-amount]',box).value)}catch(e){error.textContent='Enter the amount, for example 1250.00 or -300.00.';return}
    const date=$('[data-opening-date]',box).value;
    if(!cents){error.textContent='Enter a non-zero amount.';return}if(!date){error.textContent='Choose the balance date.';return}
    const account=kind==='customer'?'Accounts Receivable':'Accounts Payable';
    if(!await teghConfirm(`Post an opening balance of ${money(cents)} for ${name}, dated ${date}?\n\nThis creates a journal entry between ${account} and Opening Balance Control. It can only be posted once.`))return;
    submit.disabled=true;submit.textContent='Posting…';
    try{const result=await api('party-opening-balance',{method:'POST',json:{partyType:kind,partyId:id,amountCents:cents,date}});
      toast('Opening balance posted',`${money(cents)} for ${name}${result?.openingBalance?.voucherNumber?` · ${result.openingBalance.voucherNumber}`:''}. It is now in the General Ledger.`,'success');
      if(kind==='customer')openCustomers(id);else openVendors(id);
    }catch(e){submit.disabled=false;submit.textContent='Post to General Ledger';error.textContent=userFacingError(e)}
  },true)}
