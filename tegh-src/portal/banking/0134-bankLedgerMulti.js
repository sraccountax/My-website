  // R154: with several companies selected, the Bank General Ledger Report runs for one bank account of each company, chosen per company.
  async function bankLedgerMulti(body,context={}){
    const ids=selectedCompanyIds(),a=await auth(),company=companyAccess(a)||{},fiscalEnd=String(company.fiscalYearEnd||'12-31'),origin=companyId();
    const books=await Promise.all(ids.map(id=>workspace(id))),banks=Object.fromEntries(ids.map((id,i)=>[id,(books[i].bankAccounts||[]).filter(x=>x.ledgerAccountId&&x.active!==false)]));
    if(!ids.some(id=>banks[id].length)){body.innerHTML='<section class="srp-card"><h2>No Bank Account Is Linked</h2><p>None of the selected companies has a bank account linked to a General Ledger account.</p></section>';return}
    const range=standardPeriod('fiscal-ytd',fiscalEnd);let start=context.start||range.start,end=context.end||range.end;
    const pick=Object.fromEntries(ids.map(id=>[id,banks[id][0]?String(banks[id][0].id):'']));
    const generate=()=>{if(companyId()!==origin||!body.isConnected)return;
      body.innerHTML=`<section class="srp-card r28-bank-ledger-report"><form class="srp-report-period r154-bank-multi" data-bank-ledger-report-filter>${ids.map(id=>`<label class="r28-bank-account-field">${esc(coLabel(id).short)} bank account<select name="bank-${esc(id)}" data-r154-bank="${esc(id)}"><option value="">Not included</option>${banks[id].map(x=>`<option value="${esc(x.id)}" ${String(x.id)===pick[id]?'selected':''} data-preserve-case>${esc(x.name)}</option>`).join('')}</select></label>`).join('')}<label>From<input name="start" type="date" value="${esc(start)}" required></label><label>To<input name="end" type="date" value="${esc(end)}" required></label><button class="srp-btn">Generate Report</button></form><p class="srp-note">One bank account per company. The ledger below lists each company's bank account in turn, with its own running balance; each line shows its company.</p></section>`;
      const form=$('[data-bank-ledger-report-filter]',body);form.onsubmit=event=>{event.preventDefault();if(!form.reportValidity()||form.start.value>form.end.value){toast('Date Range Is Invalid','From must be on or before To.','error');return}$$('[data-r154-bank]',form).forEach(select=>pick[select.dataset.r154Bank]=select.value);if(!ids.some(id=>pick[id])){toast('Choose a bank account','Include at least one company\'s bank account.','error');return}start=form.start.value;end=form.end.value;generate()};
      const included=ids.filter(id=>pick[id]);if(!included.length){setPageReportOutput(body,null);return}
      setPageReportOutput(body,{route:'bank-general-ledger',params:{start,end,currency:company.currency||baseCur()},companyParams:Object.fromEntries(included.map(id=>[id,{bankAccountId:pick[id]}]))});
    };generate();
  }
