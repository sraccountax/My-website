  /** The animated "start with a bank statement" card on Home, until the first statement is imported or it is dismissed. */
  async function r157ShowBankStart(force=false){
    const page=customPage?.dataset?.srpPage||'';if(!['dashboard','guided-bookkeeping'].includes(page)||r157Locked())return;
    const state=r157Cache.companyId===companyId()&&r157Cache.state?r157Cache.state:await loadOnboarding();if(!state?.required||!state.complete)return;
    // Tegh Assist offers its tour once, the first time Home opens after onboarding is finished.
    if(!state.tourDone&&!force&&!$('[data-r157-tour]')){let offered='';try{offered=localStorage.getItem(`tegh-r157-tour-offered:${companyId()}`)||''}catch{}if(!offered){try{localStorage.setItem(`tegh-r157-tour-offered:${companyId()}`,'1')}catch{}openTeghTour();return}}
    let dismissed='';try{dismissed=localStorage.getItem(`tegh-r157-bank-start:${companyId()}`)||''}catch{}if(dismissed==='dismissed')return;
    const w=await workspace().catch(()=>null);if(!w||(w.bankTransactions||[]).length)return;
    const host=customPage;if(!host||$('[data-r157-bank-start]',host))return;
    const box=document.createElement('section');box.className='r157-bank-start';box.dataset.r157BankStart='1';
    box.innerHTML=`<div class="r157-bank-anim" aria-hidden="true"><span class="r157-doc"></span><span class="r157-arrow"></span><span class="r157-bank">${r157Icon('banks')}</span></div><div><small>Your next step</small><h2>Start with a bank statement import</h2><p>Upload a PDF, CSV or Excel statement. Tegh reads each line and suggests where it belongs; you approve every posting.</p></div><div class="r157-bank-actions"><button type="button" class="srp-btn r157-pulse" data-r157-bank-go>Import a statement →</button><button type="button" class="r157-link" data-r157-bank-hide>Not now</button></div>`;
    const anchor=$('.srp-page-body,.srp-page-content',host)||host;anchor.insertBefore(box,anchor.firstChild);
    $('[data-r157-bank-go]',box).onclick=r157StartBankImport;$('[data-r157-bank-hide]',box).onclick=()=>{try{localStorage.setItem(`tegh-r157-bank-start:${companyId()}`,'dismissed')}catch{}box.remove()};
  }
