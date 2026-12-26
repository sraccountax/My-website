  function assistInterpretationReady(interpretation={},parameters={}){
    if(interpretation.executionBlocked)return false;
    if(!interpretation.needsClarification)return true;
    if(!interpretation.canResolveWithPeriod)return false;
    return !!(parameters.asOf||parameters.start&&parameters.end||parameters.from&&parameters.to||parameters.preset);
  }
  function assistPlanMayReview(steps,index){
    return Number.isInteger(index)&&index>=0&&index<steps.length&&steps.slice(0,index).every(step=>step.status==='completed');
  }
  function assistPlanStepNeedsCommit(request){
    return /^(?:(?:please|can you|could you)\s+)*(?:post|pay|delete|void|finalize|reconcile|match|save|create)\b/i.test(String(request||'').trim());
  }
  function assistTable(headers,rows){
    return `<div class="srp-table-wrap" tabindex="0"><table class="srp-table tegh-assist-result-table"><thead><tr>${headers.map(label=>`<th scope="col">${esc(label)}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.map(row=>`<tr>${row.map(value=>`<td>${esc(value??'—')}</td>`).join('')}</tr>`).join(''):`<tr><td colspan="${headers.length}">No records in this result.</td></tr>`}</tbody></table></div>`;
  }
  function assistResultMarkup(payload={}){
    const data=payload.data||payload,currency=data.currency||data.account?.currency||companyAccess(authCache)?.currency||baseCur(),rows=Array.isArray(data.rows)?data.rows:[],renderer=String(payload.renderer||''),period=assistPeriodLabel(data),amount=value=>Number.isFinite(Number(value))?money(Number(value),currency):'Unavailable';
    let content='';
    if(renderer==='reconciliation_proposals')return assistReconciliationMarkup(data);
    if(renderer==='financial_statement')content=assistTable(['Account','Name','Type','Amount'],rows.map(row=>[row.code,row.name,titleCasePhrase(row.type),amount(row.amountCents)]));
    else if(renderer==='trial_balance')content=assistTable(['Account','Name','Debit','Credit'],rows.map(row=>[row.code,row.name,amount(row.debitCents),amount(row.creditCents)]));
    else if(['aging','due_items'].includes(renderer))content=assistTable(['Customer / vendor','Document','Document date','Due date','Days overdue','Balance'],rows.map(row=>[row.party,row.number,row.documentDate,row.dueDate,row.daysOverdue??'—',amount(row.balanceCents)]));
    else if(renderer==='payment_history')content=assistTable(['Payment date','Vendor','Document','Reference','Amount'],rows.map(row=>[row.paymentDate,row.vendor,row.documentNumber,row.reference,money(row.amountCents,row.currency||currency)]));
    else if(renderer==='payroll_register')content=assistTable(['Pay date','Period','Status','Employees','Gross pay'],(data.runs||[]).map(row=>[row.payDate,`${row.periodStart} to ${row.periodEnd}`,titleCasePhrase(row.status),(row.items||[]).length,amount(row.grossPayCents)]));
    else if(renderer==='payroll_readiness')content=assistTable(['Check','Result'],[['Payroll settings',data.settingsReady?'Set up':'Needs setup'],['Active employees',data.activeEmployeeCount],['Draft pay runs',data.draftRunCount],['Ready for review',data.ready?'Yes':'Needs setup']]);
    else if(renderer==='cash_flow')content=assistTable(['Activity','Cash movement'],Object.entries(data.sections||{}).map(([name,value])=>[titleCasePhrase(name),amount(value)]))+assistTable(['Date','Description','Activity','Amount'],(data.activities||[]).map(row=>[row.date,row.memo,titleCasePhrase(row.activity),amount(row.amountCents)]));
    else if(renderer==='cash_forecast')content=assistTable(['Period','Opening','Inflows','Outflows','Closing'],(data.points||[]).map(row=>[row.label||`${row.periodStart} to ${row.periodEnd}`,amount(row.openingCents),amount(row.inflowsCents),amount(row.outflowsCents),amount(row.closingCents)]))+`<p>${esc(data.planningNotice||'Forecast values are planning estimates.')}</p>`;
    else if(renderer==='duplicate_candidates')content=assistTable(['Possible copies','First date','Last date','Combined amount'],rows.map(row=>[row.count,row.firstDate,row.lastDate,amount(row.combinedCents)]));
    else if(renderer==='report_explanation')content=`<p>${esc(data.message||data.explanation||'Open a report with its period and filters before asking for an explanation.')}</p>${data.verifiedReport?assistResultMarkup(data.verifiedReport):''}`;
    else content=`<p>${esc(data.message||payload.message||'This result can be reviewed in its normal workspace. Use Open workflow below to continue.')}</p>`;
    const totals=Object.entries(data.totals||{}).filter(([,value])=>typeof value==='number');
    if(totals.length)content+=assistTable(['Total','Amount'],totals.map(([name,value])=>[titleCasePhrase(name.replace(/Cents$/,'')),amount(value)]));
    if(data.totalCents!==undefined)content+=`<p><b>Total: ${esc(amount(data.totalCents))}</b></p>`;
    const summary=assistPlainSummary(renderer,data,currency),nice=assistNicePeriod(data)||period;
    if(summary)return `${nice?`<p class="tegh-assist-period" data-assist-period>${esc(nice)}</p>`:''}<div class="tegh-assist-answer" data-tone="${summary.tone}"><p class="tegh-assist-headline">${esc(summary.text)}</p>${summary.detail?`<p class="tegh-assist-detail">${esc(summary.detail)}</p>`:''}</div><details class="tegh-assist-details"><summary>See the details</summary>${data.basisNotice?`<p class="srp-note">${esc(data.basisNotice)}</p>`:''}${content}</details>`;
    return `${nice?`<p class="tegh-assist-period" data-assist-period>${esc(nice)}</p>`:''}${data.basisNotice?`<p class="srp-note">${esc(data.basisNotice)}</p>`:''}${content}`;
  }
