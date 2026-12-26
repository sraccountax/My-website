  async function r181FillBase(form,country,canada){const sel=$('[data-r181-base]',form);if(!sel)return;const note=$('[data-r181-base-note]',form);
    if(canada){sel.innerHTML='<option value="CAD">CAD · Canadian Dollar</option>';sel.value='CAD';if(note)note.textContent='Canadian companies keep their books in CAD, because GST/HST returns and Canadian payroll are in CAD.';return}
    let cat;try{cat=await r181Catalog()}catch(error){if(note)note.textContent='The currency list could not be loaded. '+error.message;return}
    const code=countryCodeOf(country),def=(cat.countryCurrency||{})[code]||'',base=(cat.currencies||[]).filter(c=>c.base),picked=sel.dataset.r181Picked==='1'?sel.value:'';
    sel.innerHTML='<option value="">Choose a currency</option>'+base.map(c=>`<option value="${esc(c.code)}">${esc(r181CurrencyLabel(c))}</option>`).join('');
    sel.value=picked&&base.some(c=>c.code===picked)?picked:(base.some(c=>c.code===def)?def:'');
    const info=(cat.currencies||[]).find(c=>c.code===def);
    if(note)note.textContent=def&&!base.some(c=>c.code===def)?`${def}: ${info?.baseProblem||'not available as a base currency yet.'} Choose the currency the books are kept in.`:'Every amount in the books, reports and general ledger is in this currency. It cannot be changed after the first transaction. Invoices, bills and payments can still be in other currencies, converted at the rates you record.';
    sel.onchange=()=>{sel.dataset.r181Picked='1'}}
