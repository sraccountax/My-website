  function openTradeDocuments(options={}){
    const returnModule=options.returnModule||'Reports';
    showPage('report-document-register','Sales & Purchase Document Register','Invoices, vendor bills and their credit and debit notes in one list, with each document checked against its ledger posting.',async body=>{
      if(oneCompanyNotice(body,'The document register reads one company at a time.'))return;
      const a=await auth(),company=companyAccess(a)||{},fiscalEnd=String(company.fiscalYearEnd||'12-31'),home=(await workspace()).organization?.currency||baseCur();
      const period=standardPeriod('fiscal-ytd',fiscalEnd);
      const state={direction:options.direction||'all',status:'all',start:period.start,end:period.end,q:''};
      const openDoc=d=>{if(d.kind==='invoice'||d.kind==='customer_debit_document')return openInvoiceDetails(d.id);if(d.kind==='bill')return openDocumentView('bill',d.id);return openDocumentView('note',d.id,{side:d.direction==='purchase'?'vendor':'customer'})};
      const problems={differs:'Ledger amount differs from the document',missing_entry:'No ledger entry found',no_control_account:'No receivable or payable control account'};
      const render=async()=>{
        body.innerHTML=`<section class="srp-card r213-documents"><form class="srp-report-period" data-r213-filter>
          <label>Direction<select name="direction"><option value="all">Sales and purchases</option><option value="sale">Sales (customers)</option><option value="purchase">Purchases (vendors)</option></select></label>
          <label>Status<select name="status"><option value="all">All</option><option value="draft">Draft</option><option value="paid">Paid</option><option value="void">Void</option></select></label>
          ${uiBlocksOn()?uiField("From",`<input name="start" type="date" required>`):`<label>From<input name="start" type="date" required></label>`}${uiBlocksOn()?uiField("To",`<input name="end" type="date" required>`):`<label>To<input name="end" type="date" required></label>`}
          <label>Search<input name="q" type="search" maxlength="200" placeholder="Number, customer or vendor"></label>
          <button class="srp-btn">Show</button><button type="button" class="srp-btn secondary" data-r213-check>Check postings</button></form>
          <div data-r213-check-result hidden></div><div class="srp-kpis" data-r213-kpis></div><div class="srp-table-wrap" data-r213-table><p>Loading…</p></div></section>`;
        const form=$('[data-r213-filter]',body);Object.entries(state).forEach(([k,v])=>{if(form.elements[k])form.elements[k].value=v});
        form.onsubmit=e=>{e.preventDefault();if(form.elements.start.value>form.elements.end.value){toast('Date Range Is Invalid','The From date must be on or before the To date.','error');return}Object.keys(state).forEach(k=>{if(form.elements[k])state[k]=form.elements[k].value});render()};
        $('[data-r213-check]',body).onclick=async ev=>{const btn=ev.currentTarget,box=$('[data-r213-check-result]',body);btn.disabled=true;try{
          const r=await api('documents/trade/check',{params:{direction:state.direction,start:state.start,end:state.end}});
          const s=r.summary||{},bad=(r.exceptions||[]).filter(x=>problems[x.result]);
          box.hidden=false;box.innerHTML=`<div class="srp-card r213-check ${bad.length?'warn':'ok'}" role="status" data-r213-check-status="${bad.length?'review':'ok'}"><b>${bad.length?`${bad.length} document${bad.length===1?'':'s'} need review`:'Every posted document matches its ledger entry'}</b>
            <p>${esc(`${s.matches||0} match · ${s.not_posted||0} not posted (draft, awaiting approval or void) · ${s.opening_balance||0} opening balances · ${s.carried_by_document||0} debit notes carried by their invoice${s.cash_basis?` · ${s.cash_basis} cash-basis documents (they post when paid)`:""}`)}</p>
            ${bad.length?`<div class="srp-table-wrap"><table class="srp-table"><thead><tr><th>Document</th><th>Problem</th><th class="num">Expected (${esc(home)})</th><th class="num">Posted (${esc(home)})</th></tr></thead><tbody>${bad.map(x=>`<tr><td>${esc(x.number)}</td><td>${esc(problems[x.result])}</td><td class="num">${x.expectedCents==null?'':esc(money(x.expectedCents,home))}</td><td class="num">${x.postedCents==null?'':esc(money(x.postedCents,home))}</td></tr>`).join('')}</tbody></table></div>`:''}</div>`;
        }catch(error){toast('Check unavailable',userFacingError(error,'The check did not run.'),'error')}finally{btn.disabled=false}};
        const table=$('[data-r213-table]',body);
        let data;try{data=await api('documents/trade',{params:{...state}})}catch(error){table.innerHTML=`<p class="srp-error">${esc(userFacingError(error,'The documents could not be loaded.'))}</p>`;return}
        if(!body.isConnected)return;
        const docs=data.documents||[],sum=(dir,key)=>docs.filter(d=>d.direction===dir&&!['draft','void'].includes(d.status)).reduce((t,d)=>t+Number(d[key]||0),0);
        $('[data-r213-kpis]',body).innerHTML=[['Documents',String(docs.length)],...(state.direction!=='purchase'?[['Sales, net of credit notes',money(sum('sale','totalCents'),home)],['Owed by customers',money(sum('sale','balanceCents'),home)]]:[]),...(state.direction!=='sale'?[['Purchases, net of credit notes',money(sum('purchase','totalCents'),home)],['Owed to vendors',money(sum('purchase','balanceCents'),home)]]:[])].map(([l,v])=>`<div class="srp-kpi"><small>${esc(l)}</small><b>${esc(v)}</b></div>`).join('');
        table.innerHTML=docs.length?`<table class="srp-table"><thead><tr><th>Date</th><th>Document</th><th>Type</th><th>Customer / Vendor</th><th>Status</th><th class="num">Total (Transaction Currency)</th><th>Transaction Currency</th><th>Rate to Home</th><th class="num">Total (${esc(home)})</th><th class="num">Outstanding (${esc(home)})</th></tr></thead><tbody>${docs.map((d,i)=>`<tr class="r213-${esc(d.direction)}"><td>${esc(date(d.date))}</td><td><button type="button" class="srp-link" data-r213-open="${i}">${esc(d.number)}</button></td><td>${esc(d.kindLabel)}${d.originalNumber?` <small>for ${esc(d.originalNumber)}</small>`:''}</td><td>${esc(d.party)}</td><td>${esc(d.displayStatus)}</td><td class="num">${esc(money(d.foreignTotalCents,d.currency))}</td><td>${esc(d.currency)}</td><td>${esc(d.rate)}</td><td class="num">${esc(money(d.totalCents,home))}</td><td class="num">${esc(money(d.balanceCents,home))}</td></tr>`).join('')}</tbody></table>`:'<p>No documents in this period.</p>';
        $$('[data-r213-open]',body).forEach(b=>b.onclick=()=>openDoc(docs[Number(b.dataset.r213Open)]));
        setPageReportOutput(body,{route:'report-document-register',params:{start:state.start,end:state.end,...(state.status!=='all'?{status:state.status}:{}),...(state.q?{q:state.q}:{})}});
      };
      await render();
    },{module:returnModule,route:'report-document-register'});
  }
