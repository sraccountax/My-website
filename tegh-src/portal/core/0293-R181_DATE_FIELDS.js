  // R181: when the currency or date of a document changes, fill in the rate recorded for that date (dated rule only).
  const R181_DATE_FIELDS=['issueDate','billDate','paymentDate','date','expenseDate','noteDate'];
  async function r181PrefillRate(form){const rate=form.querySelector('input[name="exchangeRate"]');if(!rate||rate.disabled)return;
    const cur=String(form.querySelector('[name="currency"]')?.value||'').toUpperCase(),dateEl=R181_DATE_FIELDS.map(n=>form.querySelector(`[name="${n}"]`)).find(Boolean),day=dateEl?.value||todayIso();
    if(!cur||cur===baseCur()||!/^\d{4}-\d{2}-\d{2}$/.test(day))return;
    const ticket=String(Date.now()+Math.random());form.dataset.r181Ticket=ticket;
    // The form may redraw its header when the currency changes, so find the rate field again after the lookup.
    const noteFor=()=>{const field=form.querySelector('input[name="exchangeRate"]')||rate;let note=field.parentElement?.querySelector('[data-r181-rate-note]');if(!note){note=document.createElement('small');note.dataset.r181RateNote='1';field.insertAdjacentElement('afterend',note)}return [field,note]};
    let r;try{r=await api('currencies/rate',{params:{currency:cur,date:day}})}catch(error){noteFor()[1].textContent='The recorded rate could not be loaded. '+error.message;return}
    if(form.dataset.r181Ticket!==ticket||r.policy!=='dated')return;
    const [field,note]=noteFor();
    if(r.found){field.value=(Number(r.rateToBaseMicros)/1000000).toFixed(6);field.dispatchEvent(new Event('input',{bubbles:true}));note.textContent=r.rateDate===day?`Rate recorded for ${date(day)}.`:`No rate for ${date(day)}; using the rate recorded for ${date(r.rateDate)}.`}
    else{field.value='';field.dispatchEvent(new Event('input',{bubbles:true}));note.textContent=`No ${cur} rate recorded for ${date(day)}${r.maxAgeDays?` (or ${r.maxAgeDays} days before)`:''}. Record one in Currency Exchange Rates.`}}
  // Capture phase: some forms redraw the changed field itself, which detaches it from the form before a bubbling listener runs.
  // The lookup waits until the form has finished redrawing.
  document.addEventListener('change',event=>{const t=event.target,form=t?.form;if(!form||!form.querySelector('input[name="exchangeRate"]'))return;if(t.name!=='currency'&&!R181_DATE_FIELDS.includes(t.name))return;if(!r181DatedCompany()&&!r181Allowed())return;setTimeout(()=>{if(form.isConnected)r181PrefillRate(form)},0)},true);

