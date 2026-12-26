  // R182: invoice corrections. The preview is the server's own dry run of the correction, so what it shows is what saving does.
  async function r182DecorateInvoiceDetails(body,invoiceId){
    const d=await api('invoices/r20/detail',{params:{invoiceId},noCache:true});if(!body.isConnected||!d.correction)return;
    const head=$('.r19-detail-heading',body)||$('h1,h2',body),actions=$('.r19-detail-actions',body);
    if(d.correction.count&&head&&!$('[data-r182-tag]',body)){const tag=document.createElement('span');tag.className='r182-corrected-tag';tag.dataset.r182Tag='1';tag.textContent=d.correction.count>1?`Corrected ×${d.correction.count}`:'Corrected';(head.querySelector('h1,h2')||head).append(' ',tag)}
    if(actions&&!$('[data-r182-detail-actions]',actions)){const span=document.createElement('span');span.dataset.r182DetailActions='1';span.className='r182-detail-actions';
      span.innerHTML=`${d.correction.count?'<button type="button" class="srp-btn secondary" data-r182-history>History</button>':''}${d.correction.available?`<button type="button" class="srp-btn secondary" data-r182-correct ${d.capabilities?.correct?'':'disabled'} title="${esc(d.capabilities?.correct?'Change lines, amounts, tax, the date or the customer':d.correction.reason||'')}">Correct invoice</button>`:''}`;
      actions.append(span);$('[data-r182-history]',span)?.addEventListener('click',()=>r182InvoiceHistory(invoiceId,d.invoice.number));$('[data-r182-correct]',span)?.addEventListener('click',()=>openDocumentEditor('customer',{editId:invoiceId,editType:'invoice',correct:true}))}
  }
