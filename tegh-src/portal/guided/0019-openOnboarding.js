  function openOnboarding(options={}){
    showPage('onboarding','Set up your company','',async body=>{
      const [authState,state]=await Promise.all([auth(),loadOnboarding(true)]),access=companyAccess(authState)||{},company=access.name||'your company',canEdit=['owner','admin'].includes(String(access.role||''));
      if(!state?.required){body.innerHTML=`<section class="r157-onb r157-onb-done"><header class="r157-onb-hero"><div class="r157-orb" aria-hidden="true"><i></i><i></i><b>T</b></div><div><small>Onboarding · ${esc(company)}</small><h1>This company is set up</h1><p>It was created before guided onboarding, so nothing here is locked. The setup screens are always in Settings.</p></div></header><div class="r157-onb-revisit">${['chart','tax','banks','imports','team'].map(key=>`<button type="button" data-onb-revisit="${key}">${r157Icon(key)}<b>${esc(R157_STEPS[key].title)}</b></button>`).join('')}<button type="button" data-onb-tour>${r157Icon('spark')}<b>Take the Tegh tour</b></button></div></section>`;r157WireRevisit(body);return}
      const order=state.order||Object.keys(R157_STEPS),steps=state.steps||{},d=state.detected||{};
      let current=options.step&&order.includes(options.step)?options.step:(r157FocusStep&&order.includes(r157FocusStep)?r157FocusStep:(order.find(key=>steps[key]?.status!=='complete')||order[order.length-1]));
      const render=()=>{
        const s=r157Cache.state||state,st=s.steps||steps,det=s.detected||d,done=Number(s.doneCount||0),total=Number(s.totalCount||order.length),pct=Math.round(done/total*100);
        body.innerHTML=`<section class="r157-onb" data-r157-onboarding data-complete="${s.complete?'1':'0'}">
          <header class="r157-onb-hero"><div class="r157-orb" aria-hidden="true"><i></i><i></i><b>T</b></div>
            <div class="r157-onb-intro"><small>Onboarding · ${esc(company)}</small><h1>${s.complete?'Your books are ready':'Let’s set up your books'}</h1><p>${s.complete?'Every step is complete and all of Tegh is unlocked.':'Six short steps. Work through them in any order and mark each one complete when you are happy with it. The rest of Tegh unlocks when all six are done.'}</p></div>
            <div class="r157-ring" style="--p:${pct}" role="img" aria-label="${done} of ${total} steps complete"><b>${done}<span>/${total}</span></b><small>steps complete</small></div></header>
          ${options.blocked&&!s.complete?`<p class="r157-blocked" role="status">${r157Icon('lock')}<span><b>${esc(options.blocked)}</b> opens once setup is finished. Complete the steps below, or mark them complete.</span></p>`:''}
          ${!canEdit&&!s.complete?`<p class="r157-blocked" role="status">${r157Icon('lock')}<span>Only the company owner or an admin can complete setup. Ask them to finish it; Tegh unlocks for everyone when they do.</span></p>`:''}
          <div class="r157-onb-grid">
            <ol class="r157-steps" aria-label="Setup steps">${order.map((key,i)=>{const ok=st[key]?.status==='complete';return `<li><button type="button" data-onb-step="${key}" class="${key===current?'active':''} ${ok?'done':''}" aria-current="${key===current?'step':'false'}"><span class="r157-step-num">${ok?r157Icon('check'):i+1}</span><span class="r157-step-text"><b>${esc(R157_STEPS[key].title)}</b><small>${ok?'Complete':'To do'}</small></span></button></li>`}).join('')}</ol>
            <div class="r157-panel" data-onb-panel>${s.complete?r157FinishedPanel():r157StepPanel(current,st,det,order,canEdit)}</div>
          </div></section>`;
        $$('[data-onb-step]',body).forEach(button=>button.onclick=()=>{current=button.dataset.onbStep;r157FocusStep=current;render();$('[data-onb-panel]',body)?.scrollIntoView({block:'nearest',behavior:'smooth'})});
        wire(st,det);
      };
      const wire=(st,det)=>{
        const panel=$('[data-onb-panel]',body);if(!panel)return;
        $('[data-onb-tour]',panel)?.addEventListener('click',()=>openTeghTour());
        $('[data-onb-bank-start]',panel)?.addEventListener('click',()=>r157StartBankImport());
        $('[data-onb-toggle]',panel)?.addEventListener('click',async event=>{const button=event.currentTarget;button.disabled=true;
          try{const complete=button.dataset.onbToggle==='complete',result=await r157SetStep(current,complete,button.dataset.method||'');
            if(complete&&!result.finished){const next=order.find(key=>result.onboarding.steps[key]?.status!=='complete');if(next)current=next}
            r157FocusStep=current;render();if(result.finished)r157Celebrate(body)}
          catch(error){toast('Step not updated',userFacingError(error),'error');button.disabled=false}});
        $('[data-onb-next]',panel)?.addEventListener('click',()=>{const i=order.indexOf(current);current=order[Math.min(order.length-1,i+1)];r157FocusStep=current;render()});
        $('[data-onb-prev]',panel)?.addEventListener('click',()=>{const i=order.indexOf(current);current=order[Math.max(0,i-1)];r157FocusStep=current;render()});
        $$('[data-onb-import]',panel).forEach(button=>button.onclick=()=>{r157FocusStep='imports';openDataImport(button.dataset.onbImport)});
        $$('[data-onb-option]',panel).forEach(button=>button.onclick=async()=>{
          const option=button.dataset.onbOption;r157FocusStep=current;
          if(current==='company')return openCompanyDetails();
          if(current==='chart'&&option==='import')return openDataImport('chart_of_accounts');
          if(current==='chart'&&option==='manual')return openChartOfAccounts();
          if(current==='chart'&&option==='template'){button.disabled=true;try{const result=await api('onboarding/chart-template',{method:'POST',json:{}});r157Cache.state=result.onboarding;r157Apply();toast('Standard chart added',`${result.created} accounts and the Business Chequing and Credit Card accounts were added. Review them on the Chart of Accounts screen.`,'success');render()}catch(error){toast('Template not applied',userFacingError(error),'error');button.disabled=false}return}
          if(current==='tax'&&option==='manual')return openTaxCodes();
          if(current==='tax'&&option==='template'){button.disabled=true;try{const result=await api('tax-codes',{method:'POST',json:{action:'seed-canada'}});await loadOnboarding(true);toast('Canadian tax codes added',`${(result.created||[]).length} codes were added. Review the rates and GL accounts on the Tax Codes screen.`,'success');render()}catch(error){toast('Starter codes not added',userFacingError(error),'error');button.disabled=false}return}
          if(current==='tax'&&option==='import'){$('[data-onb-tax-import]',panel).hidden=false;$('[data-onb-tax-file]',panel).click();return}
          if(current==='banks')return openFinancialAccounts();
          if(current==='team'&&option==='users')return openUsers();
          if(current==='team'&&option==='templates')return openInvoiceTemplates();
        });
        const file=$('[data-onb-tax-file]',panel);if(file){let rows=[];
          $('[data-onb-tax-template]',panel).onclick=()=>{const url=URL.createObjectURL(new Blob([r157TaxTemplateCsv()],{type:'text/csv'})),a=document.createElement('a');a.href=url;a.download='Tegh-Tax-Codes-Template.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
          file.onchange=async()=>{const f=file.files?.[0];if(!f)return;const out=$('[data-onb-tax-preview]',panel);try{rows=r157TaxRows(await f.text());const codes=new Set(rows.map(r=>String(r.code||'').toUpperCase()));
            out.innerHTML=`<p><b>${esc(f.name)}</b>: ${rows.length} tax row${rows.length===1?'':'s'} in ${codes.size} code${codes.size===1?'':'s'}. Check them, then import.</p><div class="r157-table-wrap"><table><thead><tr><th>Code</th><th>Name</th><th>Region</th><th>Tax</th><th>Rate %</th><th>Sales GL</th><th>Purchase GL</th></tr></thead><tbody>${rows.slice(0,30).map(r=>`<tr><td>${esc(r.code)}</td><td>${esc(r.name||'')}</td><td>${esc(r.region||'')}</td><td>${esc(r.taxName)}</td><td>${esc(r.ratePercent)}</td><td>${esc(r.salesAccountCode||'')}</td><td>${esc(r.purchaseAccountCode||'')}</td></tr>`).join('')}</tbody></table></div><button type="button" class="srp-btn" data-onb-tax-commit>Import ${codes.size} tax code${codes.size===1?'':'s'}</button>`;
            $('[data-onb-tax-commit]',out).onclick=async event=>{event.currentTarget.disabled=true;try{const result=await api('onboarding/tax-import',{method:'POST',json:{rows}});r157Cache.state=result.onboarding;r157Apply();toast('Tax codes imported',`${result.created.length} imported${result.failed.length?`; not imported: ${result.failed.map(x=>`${x.code} (${x.error})`).join('; ')}`:''}.`,result.failed.length?'warning':'success');render()}catch(error){toast('Tax codes not imported',userFacingError(error),'error');event.currentTarget.disabled=false}}}
          catch(error){out.innerHTML=`<p class="r157-error">${esc(userFacingError(error))}</p>`}file.value=''}}
      };
      render();
    },{back:null,route:'onboarding'});
  }
