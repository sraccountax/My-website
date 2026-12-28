  function r157StepPanel(key,steps,d,order,canEdit){
    const i=order.indexOf(key),ok=steps[key]?.status==='complete',meta=R157_STEPS[key],det=r157DetectedText(key,d);
    const toggle=!canEdit?'':key==='company'?'<span class="r157-done-chip">'+r157Icon('check')+'Complete</span>':ok?`<span class="r157-done-chip">${r157Icon('check')}Complete</span><button type="button" class="srp-btn secondary" data-onb-toggle="pending">Mark as not complete</button>`:`<button type="button" class="srp-btn r157-complete-btn" data-onb-toggle="complete" data-method="${key==='tax'&&!d.taxCodes?'not_registered':''}">${r157Icon('check')}Mark step ${i+1} complete</button>`;
    return `<article class="r157-step-card" data-onb-current="${key}">
      <header><span class="r157-step-icon">${r157Icon(key)}</span><div><small>Step ${i+1} of ${order.length}</small><h2>${esc(meta.title)}</h2><p>${esc(meta.lead)}</p>${det?`<p class="r157-detected">${r157Icon('info')}${esc(det)}</p>`:''}</div></header>
      <div class="r157-options">${r157OptionCards(key,d)}</div>
      ${key==='tax'?`<div class="r157-tax-import" data-onb-tax-import hidden><input type="file" accept=".csv,text/csv" data-onb-tax-file hidden><p>One row per tax; rows with the same code are the taxes of that code (for example GST and PST). GL codes must already be in the chart of accounts. <button type="button" class="r157-link" data-onb-tax-template>Download the template</button></p><div data-onb-tax-preview></div></div><p class="r157-note">Not registered for sales tax? Mark this step complete; you can add codes later in Settings.</p>`:''}
      ${key==='imports'?'<p class="r157-note">Starting fresh with nothing to bring in? Mark this step complete. Bank statements are imported after setup, from Banking.</p>':''}
      <footer><div class="r157-toggle">${toggle}</div><div class="r157-nav">${i>0?'<button type="button" class="srp-btn secondary" data-onb-prev>Back</button>':''}${i<order.length-1?'<button type="button" class="srp-btn secondary" data-onb-next>Next step →</button>':''}</div></footer>
    </article>`;
  }
  function r157FinishedPanel(){
    return `<article class="r157-step-card r157-finished"><div class="r157-confetti" aria-hidden="true">${Array.from({length:18},(_,i)=>`<i style="--i:${i}"></i>`).join('')}</div>
      <header><span class="r157-step-icon">${r157Icon('check')}</span><div><small>All six steps complete</small><h2>Tegh is unlocked</h2><p>Let Tegh Assist show you around in two minutes: where your money is, how to bill and pay, and where every report lives.</p></div></header>
      <div class="r157-finish-actions"><button type="button" class="srp-btn" data-onb-tour>${r157Icon('spark')}Start the tour with Tegh Assist</button><button type="button" class="srp-btn secondary" data-onb-bank-start>Skip the tour: import a bank statement</button></div></article>`;
  }
  function r157WireRevisit(body){
    $$('[data-onb-revisit]',body).forEach(button=>button.onclick=()=>({chart:openChartOfAccounts,tax:()=>openTaxCodes(),banks:()=>openFinancialAccounts(),imports:()=>openDataImport(),team:openUsers})[button.dataset.onbRevisit]?.());
    $('[data-onb-tour]',body)?.addEventListener('click',()=>openTeghTour());
  }
  function r157Celebrate(body){const card=$('.r157-finished',body);if(card)card.classList.add('r157-pop')}
  /** While setup is in progress, a bar on the setup screens leads back to the onboarding page. */
  function r157ReturnBar(){
    r157LockBadges();let bar=$('[data-r157-return]');const page=customPage?.dataset?.srpPage||'';
    const show=r157Locked()&&page&&page!=='onboarding';
    if(!show){bar?.remove();return}
    const state=r157Cache.state,key=r157FocusStep||(state.order||[]).find(k=>state.steps?.[k]?.status!=='complete')||'chart',i=r157StepIndex(key);
    if(!bar){bar=document.createElement('div');bar.className='r157-return';bar.dataset.r157Return='1';bar.setAttribute('role','region');bar.setAttribute('aria-label','Setup in progress');document.body.appendChild(bar)}
    bar.innerHTML=`<span class="r157-return-dot" aria-hidden="true"></span><span><b>Setting up · Step ${i+1} of ${(state.order||[]).length}</b> ${esc(R157_STEPS[key]?.title||'')} · ${Number(state.doneCount||0)} of ${Number(state.totalCount||6)} complete</span><button type="button" data-r157-back>Back to setup</button>`;
    $('[data-r157-back]',bar).onclick=()=>openOnboarding({step:key});
  }
  // R157: Document Intake and the PDF statement reader are marked Beta, with a reminder to check what they read.
  const R157_BETA_NOTES={
    'document-intake':'Document Intake reads vendor invoices and receipts in your browser. Check every field it fills — vendor, number, dates, amounts, tax and lines — against the document before you rely on it or post.',
    'bank-imports':'The statement reader (PDF converter) is in Beta. Check the imported dates, descriptions and amounts, and the opening and closing balances, against your statement before you post.'
  };
