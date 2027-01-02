  // R165: read-only page for one vendor invoice or credit/debit note. "View" used to re-open the register with the
  // row highlighted, which looked as if nothing happened. Amounts come from the stored document; nothing is recalculated.
  function openDocumentView(type,id,returnOptions={}){
    id=String(id||'');type=String(type||'');if(!id)return;if(type==='invoice')return openInvoiceDetails(id,returnOptions);if(!['bill','note'].includes(type))return;
    if(isConsolidated()){toast('Select one company','Document details require one company workspace.','warning');return}
    const origin=companyId(),note=type==='note',noteKinds={customer_credit:'Customer Credit Note',customer_debit:'Customer Debit Note',vendor_credit:'Supplier Credit Note',vendor_debit:'Supplier Debit Note'};
    let side=returnOptions.side==='customer'?'customer':'vendor',back=()=>note?openAccountingNotes(side,'','',id,false):openBills('',id,returnOptions.registerOptions||{});
    showPage('document-view',note?'Credit or Debit Note':'Vendor Invoice','The recorded document, read-only.',async body=>{
      const [w,session,notes,model]=await Promise.all([workspace(),auth(),note?api('accounting-notes',{noCache:true}).then(r=>r.notes||[]):null,note?null:api('professional-output/v5990/vendor-bill',{params:{documentId:id}}).then(r=>r.output)]);
      if(!body.isConnected||companyId()!==origin)return;
      const access=companyAccess(session)||{},row=(label,value)=>value?`<div><dt>${esc(label)}</dt><dd>${value}</dd></div>`:'';
      let d,heading,party,partyLabel,facts,lines,totals,summary,notesText,actions=[];
      if(note){
        d=notes.find(item=>String(item.id)===id);if(!d)throw Error('This note is not in the current company. Reload the register.');
        side=String(d.kind||'').startsWith('vendor')?'vendor':'customer';const customer=side==='customer',sources=customer?(w.invoices||[]):(w.bills||[]),source=sources.find(item=>String(item.id)===String(d.sourceId)),c=d.currency||w.organization?.currency||baseCur();
        const p=(customer?w.customers:w.vendors||[])?.find?.(item=>String(item.id)===String(d.partyId))||{};
        heading=`${noteKinds[d.kind]||'Note'} ${d.number}`;partyLabel=customer?'Customer':'Supplier';party={name:p.name||source?.customerName||source?.vendorName||'',address:p.address||'',email:p.email||''};
        facts=row('Note date',esc(date(d.date)))+row('Original',source?`<button type="button" class="r19-link" data-preserve-case data-doc-original>${esc(source.number)}</button>`:esc(d.referenceNumber?`${d.referenceNumber} (not in Tegh)`:'—'))+row('Currency',esc(c))+row('Accounting',d.status==='draft'?'Not posted':d.status==='void'?'Voided':'Posted to the General Ledger');
        const subtotal=Number(d.foreignSubtotalCents||0),list=(d.lines||[]).length?d.lines:[{description:d.memo||'Adjustment',quantityMilli:1000,foreignUnitPriceCents:subtotal,foreignAmountCents:subtotal}];
        lines={head:['Description','Qty','Unit price','Amount'],rows:list.map(l=>[esc(l.description||''),esc(String(Number(l.quantityMilli||1000)/1000)),esc(money(Number(l.foreignUnitPriceCents??l.foreignAmountCents??0),c)),esc(money(Number(l.foreignAmountCents||0),c))])};
        totals=[['Subtotal',money(subtotal,c)],['Tax',money(Number(d.foreignTaxCents||0),c)],['Total',money(Number(d.foreignTotalCents||0),c),true]];
        const settled=Number(d.foreignAppliedCents||0)+Number(d.foreignRefundedCents||0);summary=[['Note total',money(Number(d.foreignTotalCents||0),c)],[d.kind==='customer_debit'||d.kind==='vendor_debit'?'Paid / applied':'Applied / refunded',money(settled,c)],['Remaining',money(Number(d.foreignRemainingCents??d.foreignTotalCents??0),c),true]];
        notesText=d.memo||'';
        actions.push(['PDF',async button=>{button.disabled=true;try{const blob=await accountingNotePdf(d,{customer,origin:source,party:p,organization:w.organization||{}}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`Tegh-${d.number}.pdf`;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(error){toast('PDF unavailable',userFacingError(error),'error')}finally{button.disabled=false}}]);
        if(d.status!=='draft')actions.push(['Day Book entry',()=>openDayBook('posted',{sourceType:'accounting_note',sourceId:d.id,focusId:d.id,start:d.date,end:todayIso()})]);
        if(d.status==='draft'&&permissionAllowed(customer?'invoices.write':'bills.write',access))actions.push(['Edit',()=>openDocumentEditor(side,{editId:d.id,editType:'note'})]);
        actions.push(['Open in note register',()=>openAccountingNotes(side,'','',d.id,false)]);
        body.dataset.docSourceId=source?String(source.id):'';body.dataset.docSourceSide=side;
      }else{
        const b=(w.bills||[]).find(item=>String(item.id)===id)||{},doc=model?.document||{},t=model?.totals||{},c=model?.currency||b.currency||baseCur();d={...b,status:doc.status||b.status,number:doc.number||b.number};
        if(!model||!Array.isArray(model.rows))throw Error('This vendor invoice is unavailable. Reload the register.');
        heading=`Vendor Invoice ${d.number||''}`;partyLabel='Vendor';party={name:model.vendor?.name||b.vendorName||'',address:model.vendor?.address||'',email:model.vendor?.email||''};
        facts=row('Transaction',esc(b.transactionNumber||''))+row('Invoice date',esc(date(doc.issueDate||b.billDate)))+row('Due date',esc(date(doc.dueDate||b.dueDate)))+row('Currency',esc(c))+row('Accounting',b.journalEntryId?'Posted to the General Ledger':d.status==='draft'?'Not posted':'No General Ledger posting');
        lines={head:['Description','Account','Qty','Subtotal','Tax','Total'],rows:model.rows.map(r=>[esc(r.description||'—'),esc([r.accountCode,r.accountName].filter(Boolean).join(' · ')),esc(String(r.quantity??1)),esc(money(r.subtotalCents,c)),esc(money(r.taxCents,c)),esc(money(r.totalCents,c))])};
        totals=[['Subtotal',money(t.subtotalCents,c)],['Tax',money(t.taxCents,c)],['Total',money(t.totalCents,c),true]];
        summary=[['Invoice total',money(t.totalCents,c)],['Paid / credited',money(Number(t.totalCents||0)-Number(t.balanceDueCents||0),c)],['Open balance',money(t.balanceDueCents,c),true]];notesText=b.memo||'';
        actions.push(['PDF',null,{kind:'bill',action:'pdf'}],['Print',null,{kind:'bill',action:'print'}]);
        if(b.journalEntryId)actions.push(['Day Book entry',()=>b.isOpeningDocument?openDayBook('posted',{sourceType:'opening_vendor_bills',sourceId:b.openingImportId,focusId:b.openingImportId,start:b.billDate,end:todayIso()}):openDayBookEntry('bill',b.id,b.billDate)]);
        if(!b.isOpeningDocument&&d.status!=='void'&&permissionAllowed('bills.write',access))actions.push([d.status==='draft'?'Edit':'Edit dates and notes',()=>openDocumentEditor('vendor',{editId:id,editType:'bill'})]);
        if(d.status!=='draft'&&d.status!=='void'&&Number(t.balanceDueCents)>0&&permissionAllowed('payments.write',access))actions.push(['Record payment',()=>openPayments('vendor',{partyId:b.vendorId,documentId:id})]);
        actions.push(['Open in register',()=>openBills('',id,returnOptions.registerOptions||{})]);
      }
      // R170: a vendor invoice or credit note drafted by Invoice Intelligence keeps its original file one click away.
      const intel=await api('invoice-intel/source',{params:{targetId:id}}).catch(()=>null);
      if(intel?.found){actions.push(['Original PDF',()=>window.open(`${intel.sourceUrl}&companyId=${encodeURIComponent(origin)}`,'_blank','noopener')],['Invoice Intelligence review',()=>openInvoiceIntelligence({jobId:intel.jobId})]);}
      const status=String(d.displayStatus||d.status||'');
      body.classList.add('r19-invoice-detail');
      body.innerHTML=`<header class="r19-detail-heading"><div><button class="r19-back" type="button" data-doc-back>‹ Back</button><h2 data-preserve-case>${esc(heading)} <span class="srp-status ${esc(String(d.status||'').toLowerCase())}">${esc(titleCasePhrase(status))}</span></h2></div><div class="r19-detail-actions">${actions.map(([label,,out],i)=>out?`<button type="button" class="srp-btn secondary" data-tegh-doc-kind="${out.kind}" data-tegh-doc-id="${esc(id)}" data-tegh-doc-action="${out.action}">${esc(label)}</button>`:`<button type="button" class="srp-btn ${i===0&&!note?'':'secondary'}" data-doc-action="${i}">${esc(label)}</button>`).join('')}</div></header>
        <div class="r19-detail-grid"><div class="r19-detail-main"><div class="r19-detail-facts"><section><h3>${esc(partyLabel)}</h3><b>${esc(party.name||'Not recorded')}</b>${party.address?`<p>${esc(party.address).replaceAll('\n','<br>')}</p>`:''}${party.email?`<p>${esc(party.email)}</p>`:''}</section><dl>${facts}</dl></div>
        <section class="r19-invoice-lines"><h3>Lines</h3><div class="srp-table-wrap"><table class="srp-table" data-doc-lines><thead><tr>${lines.head.map((h,i)=>`<th${i>=lines.head.length-3&&i>0?' class="srp-money"':''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${lines.rows.map(cells=>`<tr>${cells.map((v,i)=>`<td data-label="${esc(lines.head[i])}"${i>=lines.head.length-3&&i>0?' class="srp-money"':''}>${v}</td>`).join('')}</tr>`).join('')||`<tr><td colspan="${lines.head.length}">No lines recorded.</td></tr>`}</tbody></table></div>
        <dl class="r19-line-totals">${totals.map(([l,v,g])=>`<div${g?' class="r19-grand-total"':''}><dt>${esc(l)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></section></div>
        <aside class="r19-detail-summary"><dl>${summary.map(([l,v,g])=>`<div${g?' class="r19-outstanding"':''}><dt>${esc(l)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl><section class="r19-document-notes"><h3>Notes</h3><p>${esc(notesText||'No notes recorded.').replaceAll('\n','<br>')}</p></section></aside></div>`;
      const pageTitle=body.closest('.srp-page')?.querySelector('.srp-page-head h1');if(pageTitle)pageTitle.textContent=note?(noteKinds[d.kind]||'Credit or Debit Note'):'Vendor Invoice';
      $('[data-doc-back]',body).onclick=back;
      $$('[data-doc-action]',body).forEach(button=>{const run=actions[Number(button.dataset.docAction)]?.[1];button.onclick=()=>run&&run(button)});
      $('[data-doc-original]',body)?.addEventListener('click',()=>body.dataset.docSourceSide==='customer'?openInvoiceDetails(body.dataset.docSourceId):openDocumentView('bill',body.dataset.docSourceId));
      body.dataset.ready='true';
    },{module:note?(side==='customer'?'Receivables':'Payables'):(returnOptions.module||'Payables'),route:`document-view:${type}:${id}`,cache:false,back:()=>back(),backLabel:note?'Notes':'Vendor invoices'});
  }

