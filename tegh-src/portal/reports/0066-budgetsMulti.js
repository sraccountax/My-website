  // R154: with several companies selected, Budgets lists every company's budgets and builds one Budget versus Actual from
  // the budget chosen for each company (the active one by default). Creating, editing and closing budgets stay per company.
  async function budgetsMulti(body){
    const ids=selectedCompanyIds(),origin=companyId();body.innerHTML='<section class="srp-card"><p>Loading the budgets of the selected companies…</p></section>';
    let books;try{books=await Promise.all(ids.map(id=>api('advanced/workspace',{companyId:id,noCache:true})))}catch(error){body.innerHTML=`<section class="srp-card" role="alert"><h2>Budgets could not be loaded</h2><p>${esc(userFacingError(error))}</p></section>`;return}
    if(companyId()!==origin||!body.isConnected)return;
    const budgets=Object.fromEntries(ids.map((id,i)=>[id,[...(books[i]?.budgets||[])].sort((a,b)=>(b.status==='active')-(a.status==='active')||String(b.periodEnd||'').localeCompare(String(a.periodEnd||'')))]));
    const pick=Object.fromEntries(ids.map(id=>[id,budgets[id][0]?String(budgets[id][0].id):'']));
    const all=ids.flatMap(id=>budgets[id].map(b=>({...b,companyId:id})));
    const render=()=>{
      const chosen=ids.map(id=>budgets[id].find(b=>String(b.id)===pick[id])).filter(Boolean),sum=key=>chosen.reduce((n,b)=>n+Number(b[key]||0),0);
      body.innerHTML=`<section class="srp-card r154-budgets">
        <div class="r154-table-wrap" tabindex="0" role="region" aria-label="Budgets of the selected companies"><table class="srp-table" data-r154-budget-list><thead><tr>${coHead()}<th>Budget</th><th>Start</th><th>End</th><th>Status</th><th class="srp-money">Planned</th><th class="srp-money">Actual</th><th class="srp-money">Variance</th><th>In Budget vs Actual</th></tr></thead><tbody>${all.length?all.map(b=>`<tr>${coCell(b)}<td><b>${esc(b.name)}</b></td><td>${date(b.periodStart)}</td><td>${date(b.periodEnd)}</td><td>${esc(titleCasePhrase(b.status||''))}</td><td class="srp-money">${money(b.plannedCents)}</td><td class="srp-money">${money(b.actualCents)}</td><td class="srp-money">${money(b.varianceCents)}</td><td><label class="r154-pick"><input type="radio" name="pick-${esc(b.companyId)}" value="${esc(b.id)}" data-r154-budget="${esc(b.companyId)}" ${String(b.id)===pick[b.companyId]?'checked':''}> Use for ${esc(coLabel(b.companyId).short)}</label></td></tr>`).join(''):`<tr><td colspan="9" class="srp-empty">None of the selected companies has a budget yet.</td></tr>`}${chosen.length?`<tr class="r154-combined" data-r154-budget-combined>${coHead()?'<td class="r153-co"></td>':''}<td colspan="4"><b>Combined (budgets chosen for Budget vs Actual)</b></td><td class="srp-money"><b>${money(sum('plannedCents'))}</b></td><td class="srp-money"><b>${money(sum('actualCents'))}</b></td><td class="srp-money"><b>${money(sum('varianceCents'))}</b></td><td>${chosen.length} of ${ids.length} companies</td></tr>`:''}</tbody></table></div>
        <p class="srp-note">${ids.filter(id=>!budgets[id].length).map(id=>`${esc(coLabel(id).short)} has no budget. `).join('')}The Budget versus Actual below combines the budget chosen for each company, one line per account and company. To create, edit or close a budget, choose that company in the company selector at the top.</p></section>`;
      $$('[data-r154-budget]',body).forEach(input=>input.onchange=()=>{pick[input.dataset.r154Budget]=input.value;render()});
      const included=ids.filter(id=>pick[id]);
      if(!included.length){setPageReportOutput(body,null);return}
      setPageReportOutput(body,{route:'budget-vs-actual',params:{},companyParams:Object.fromEntries(included.map(id=>[id,{budgetId:pick[id]}]))});
    };
    render();
  }
