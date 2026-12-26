  // R183: sort Match and Post bank lines. Ties keep the server's order (date, then statement order), so lines entered by
  // hand sit with the statement lines of the same day.
  function r183SortBank(rows,sort,statusOf){
    const index=new Map(rows.map((x,i)=>[x,i])),dir=sort?.dir===-1?-1:1,key=sort?.key||'date';
    const val=x=>key==='date'?String(x.date||''):key==='amount'?Number(x.amountCents||0):key==='status'?statusOf(x):String(x.description||'').toLowerCase();
    return [...rows].sort((a,b)=>{const va=val(a),vb=val(b);const c=typeof va==='number'?va-vb:String(va).localeCompare(String(vb),'en-CA',{numeric:true});return c?c*dir:(index.get(a)-index.get(b))});
  }
  // R183: Download on the Bank Transaction Report. Uses the complete server report (every filtered row); when that report
  // cannot be prepared, says why (with the support reference) and offers the rows shown on screen as CSV.
  async function r183BankReportDownload(body,format,{params,fallback}){
    const page=body.closest('.srp-page'),P=window.TeghProfessionalOutput;let popup=null;
    try{
      if(!page?.teghSealedReport)throw Object.assign(Error('not ready'),{r183NotReady:true});
      if(format==='print')popup=window.open('','_blank');
      await P.exportTableView(page,{format,scope:'filtered',columns:'chosen',popup});
      toast('Download ready',`Bank Transaction Report · ${format==='xlsx'?'Excel':format.toUpperCase()}`,'success');return;
    }catch(error){
      popup?.close();
      let reason=error.r183NotReady?'':userFacingError(error),reference=error.requestId||'';
      if(error.r183NotReady){try{await api('professional-output/v5990/bank-transactions',{params,noCache:true});reason='The complete report is still loading. Try again in a moment.'}catch(e){reason=userFacingError(e);reference=e.requestId||''}}
      const scrim=document.createElement('div');scrim.className='srp-modal-scrim';scrim.innerHTML=`<section class="srp-modal r182-modal r183-dl" role="dialog" aria-modal="true" aria-labelledby="r183-dl-title"><header class="r182-modal-head"><div><h2 id="r183-dl-title">The full report could not be prepared</h2><p>${esc(reason)}</p>${reference?`<p class="srp-note">Support reference: <code>${esc(reference)}</code></p>`:''}</div></header><div class="r182-review-body"><p>You can download the ${fallback.count} line${fallback.count===1?'':'s'} shown on this screen as CSV now, or try the full report again.</p></div><footer class="r182-modal-foot r182-review-foot"><button type="button" class="srp-btn secondary" data-r183-close>Close</button><button type="button" class="srp-btn secondary" data-r183-retry>Try again</button><button type="button" class="srp-btn" data-r183-csv>Download CSV of these lines</button></footer></section>`;
      document.body.append(scrim);document.body.classList.add('srp-modal-open');const close=()=>{scrim.remove();if(!document.querySelector('.srp-modal-scrim'))document.body.classList.remove('srp-modal-open')};
      $('[data-r183-close]',scrim).onclick=close;$('[data-r183-csv]',scrim).onclick=()=>{fallback.download();close()};$('[data-r183-retry]',scrim).onclick=()=>{close();r183BankReportDownload(body,format,{params,fallback})};$('[data-r183-csv]',scrim).focus();
    }
  }
