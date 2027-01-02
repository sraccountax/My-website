  async function r182InvoiceHistory(invoiceId,number){
    let h;try{h=(await api('invoices/correction/history',{params:{invoiceId},noCache:true})).revisions||[]}catch(error){toast('History unavailable',userFacingError(error),'error');return}
    const cur=baseCur(),lineList=x=>(x?.lines||[]).map(l=>`${esc(l.description)} · ${Number(l.quantityMilli)/1000} × ${money(l.unitPriceCents,cur)}`).join('<br>');
    r182Modal(`<header class="r182-modal-head"><div><small>Invoice history</small><h2>${esc(number)}</h2><p>Each correction, newest first. The original entries stay in the General Ledger.</p></div><button type="button" class="srp-btn secondary" data-r182-close aria-label="Close">✕</button></header>
      <div class="r182-review-body">${h.length?`<ol class="r182-history">${h.map(r=>`<li><header><b>Correction ${r.number}</b><span>${esc(new Date(String(r.at).replace(' ','T')+'Z').toLocaleString())} · ${esc(r.by)}</span></header><p class="r182-history-reason">${esc(r.reason)}</p>
        <table class="r182-compare"><thead><tr><th></th><th>Before</th><th>After</th></tr></thead><tbody><tr><td>Total</td><td>${money(r.beforeTotalCents,cur)}</td><td>${money(r.afterTotalCents,cur)}</td></tr><tr><td>Date</td><td>${esc(date(r.before?.issue_date||''))}</td><td>${esc(date(r.after?.issue_date||''))}</td></tr><tr><td>Lines</td><td>${lineList(r.before)}</td><td>${lineList(r.after)}</td></tr></tbody></table>
        ${r.customerCreditCents?`<p class="srp-note">Customer credit created: ${money(r.customerCreditCents,cur)}</p>`:''}</li>`).join('')}</ol>`:'<p>No corrections yet.</p>'}</div>
      <footer class="r182-modal-foot r182-review-foot"><button type="button" class="srp-btn secondary" data-r182-close>Close</button></footer>`,'r182-review');
  }
