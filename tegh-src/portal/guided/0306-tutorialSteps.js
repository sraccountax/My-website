  const tutorialSteps=[
    {eyebrow:'Step 1',title:'Create or Confirm the Company',/* R225: read when shown, so it follows the selected company */get text(){return outsideCanada()?'Start with the business or client file. Confirm fiscal year-end, Start of Books, base currency and sales tax settings.':'Start with the business or client file. Confirm fiscal year-end, Start of Books, base currency and GST/HST or PST settings.'},icon:'01',action:'company-create',actionLabel:'Add or Review Company'},
    {eyebrow:'Step 2',title:'Import COA & Opening Balances',text:'Import or review the Chart of Accounts and opening balances before entering day-to-day transactions. Positive amounts are debits; negative amounts are credits.',icon:'02',action:'opening-balances',actionLabel:'Open COA & Opening Balances'},
    {eyebrow:'Step 3',title:'Add Customers, Vendors & Products',text:'Create the master records you will use repeatedly for sales, purchases and services.',icon:'03',action:'customers',actionLabel:'Start With Customers'},
    {eyebrow:'Step 4',title:'Enter Day-to-Day Bookkeeping',text:'Create customer invoices, vendor invoices and expense vouchers. Save drafts until entries are ready to post.',icon:'04',action:'customer-invoice',actionLabel:'Create Customer Invoice'},
    {eyebrow:'Step 5',title:'Import and Review the Bank',text:'Import bank statements, match receipts and payments, categorize remaining lines and post reviewed transactions.',icon:'05',action:'bank-import',actionLabel:'Import Bank Statement'},
    {eyebrow:'Step 6',title:'Reconcile the Bank',text:'Complete bank reconciliation after book-side transactions have been posted and matched.',icon:'06',action:'bank-reconcile',actionLabel:'Open Bank Reconciliation'},
    {eyebrow:'Step 7',title:'Set Up Payroll If Needed',text:'Add employees, calculate and review pay runs, and record remittances paid outside Tegh. Quick Calculation remains available for temporary calculations.',icon:'07',action:'payroll',actionLabel:'Open Payroll'},
    {eyebrow:'Step 8',title:'Review the Books and Reports',get text(){return !outsideCanada()?'Use Posted Day Book, Trial Balance, financial statements, tax reports and GIFI before period-end.':'Use Posted Day Book, Trial Balance, financial statements and tax reports before period-end.'},icon:'08',action:'reports',actionLabel:'Open Reports'}
  ];
  function tutorialStorageKey(){return `tegh-tutorial-complete-${authCache?.user?.id||authCache?.user?.email||'account'}`}
  function welcomeStorageKey(){return `tegh-welcome-complete-v211-${authCache?.user?.id||authCache?.user?.email||'account'}`}
  function openTutorial(startIndex=0,showWelcome=true){
    $('.srp-tutorial-scrim')?.remove();let index=Math.max(0,Math.min(tutorialSteps.length-1,Number(startIndex)||0));
    const scrim=document.createElement('div');scrim.className='srp-tutorial-scrim srp-bookkeeping-guide-scrim';scrim.setAttribute('role','dialog');scrim.setAttribute('aria-modal','true');scrim.setAttribute('aria-label','Tegh Bookkeeping Guide');
    const finish=()=>{localStorage.setItem(tutorialStorageKey(),'1');if(showWelcome)localStorage.setItem(welcomeStorageKey(),'1');scrim.remove()};
    const openStep=step=>{localStorage.setItem(tutorialStorageKey(),'1');if(showWelcome)localStorage.setItem(welcomeStorageKey(),'1');scrim.remove();if(step.action==='company-create'&&customPage?.dataset.srpPage==='company-create')return;runBookkeepingWorkflowAction(step.action)};
    const render=()=>{const step=tutorialSteps[index];scrim.innerHTML=`<section class="srp-tutorial srp-bookkeeping-guide"><header><div class="srp-tutorial-brand"><span>T</span><div><small>Tegh Bookkeeping Guide</small><b>Follow the books in order</b></div></div><button type="button" data-skip>Skip for now</button></header><main><div class="srp-tutorial-visual"><i>${esc(step.icon)}</i><span></span><span></span><span></span></div><div class="srp-tutorial-copy"><small>${esc(step.eyebrow)}</small><h2>${esc(step.title)}</h2><p>${esc(step.text)}</p><button type="button" class="srp-btn secondary srp-guide-open-step" data-open-step>${esc(step.actionLabel||'Open This Step')} →</button><div class="srp-tutorial-progress">${tutorialSteps.map((_,i)=>`<i class="${i<=index?'active':''}"></i>`).join('')}</div></div></main><footer><button class="srp-btn secondary" type="button" data-prev ${index===0?'disabled':''}>Previous</button><span>${index+1} of ${tutorialSteps.length}</span><button class="srp-btn" type="button" data-next>${index===tutorialSteps.length-1?'Finish Guide':'Next'}</button></footer></section>`;$('[data-skip]',scrim).onclick=finish;$('[data-prev]',scrim).onclick=()=>{index--;render()};$('[data-next]',scrim).onclick=()=>{if(index===tutorialSteps.length-1)finish();else{index++;render()}};$('[data-open-step]',scrim).onclick=()=>openStep(step);setTimeout(()=>$('[data-next]',scrim)?.focus(),0)};
    document.body.append(scrim);render();
  }

  const guidedChoices=[
    ['customer-invoice','CI','Create a Customer Invoice','Add or choose a customer, prepare the invoice, then save a draft or post it.'],
    ['customer-payment','CR','Accept a Customer Payment','Post a receipt to an open invoice and match it to the bank statement.'],
    ['receivables','AR','Go to Receivables','Review customers, invoices, receipts, ledgers, ageing, and the customer trial balance.'],
    ['vendor-bill','VB','Enter a Vendor Invoice','Choose a vendor, apply its default terms, then save a draft or post the vendor invoice.'],
    ['vendor-payment','VP','Make a Vendor Payment','Post a payment against an open vendor invoice and match the bank line later.'],
    ['payables','AP','Go to Payables','Review vendors, vendor invoices, payments, ledgers, ageing, and the vendor trial balance.'],
    ['bank-import','BI','Import a Bank Statement','Open Banking, preview a statement, import it, and review each transaction.'],
    ['bank-expense','EX','Book an Expense From the Bank','Select an imported withdrawal, choose its expense account, and post it once.'],
    ['banking','BS','Go to Banking','Open the Banking dashboard for accounts, statement review, and reconciliation.'],
    ['bookkeeping-tour','TG','Start a Guided Bookkeeping Tour','Follow Tegh AI through company setup, daily records, banking, GL review, and reports.']
  ];
  function openWelcomeScreen(initialChoosing=false){
    $('.srp-welcome-scrim')?.remove();
    const scrim=document.createElement('div');scrim.className='srp-welcome-scrim';scrim.setAttribute('role','dialog');scrim.setAttribute('aria-modal','true');scrim.setAttribute('aria-label','Choose how you want to use Tegh');
    const complete=(mode,next)=>{setExperienceMode(mode);localStorage.setItem(welcomeStorageKey(),'1');scrim.remove();next?.()};
    scrim.innerHTML=`<section class="srp-welcome tegh-experience-choice"><button class="srp-welcome-close" type="button" aria-label="Close Welcome">×</button><div class="srp-welcome-tegh"><span class="srp-tegh-orb"><i></i><i></i><b>T</b></span><small>Welcome to Tegh</small><h2>How would you like to keep your books?</h2><p>You can change this presentation later. Guided and Full Accounting use the same double-entry General Ledger and company records underneath.</p></div><div class="tegh-experience-options"><button type="button" data-owner><span>For business owners</span><b>Guided</b><small>Simple bookkeeping with Tegh guidance.</small><em>Start Guided →</em></button><button type="button" data-accountant><span>For accounting professionals</span><b>Full Accounting</b><small>Complete professional accounting workspace.</small><em>Open Full Accounting →</em></button></div></section>`;
    $('[data-owner]',scrim).onclick=()=>complete('owner',openGuidedBookkeeping);/* R225: Guided is for Canadian companies only */if(!guidedAllowed()){const o=$('[data-owner]',scrim);o.hidden=true;o.disabled=true;const note=document.createElement('p');note.className='srp-note';note.dataset.r225GuidedNote='';note.textContent=guidedBlockedNote();$('.tegh-experience-options',scrim).after(note)}$('[data-accountant]',scrim).onclick=()=>complete('accountant',()=>openTutorial(0,false));$('.srp-welcome-close',scrim).onclick=()=>complete('accountant',openDashboard);
    document.body.append(scrim);
  }

  function openTutorialHub(){
    showPage('tutorial-hub','Bookkeeping Guide','Follow the bookkeeping workflow, choose guided work with Tegh AI, or replay the first-time guide.',async body=>{
      body.innerHTML=`<section class="srp-tutorial-hub-hero"><span class="srp-tegh-orb"><i></i><i></i><b>T</b></span><div><small>Tegh AI · Your AI Bookkeeping Guide</small><h2>Bookkeeping Guide</h2><p>Learn the setup-to-reporting sequence, open the dedicated Bookkeeping Workflow workspace, or ask Tegh AI to guide one task at a time.</p></div></section><section class="srp-tutorial-hub-grid"><button type="button" data-work-tegh><b>Work With Tegh AI</b><span>Choose a bookkeeping task and keep Tegh AI beside you until it is complete.</span><em>Choose Guided Work →</em></button><button type="button" data-explore><b>Open Bookkeeping Workflow</b><span>Open the dedicated workflow workspace for direct links from company setup through reports.</span><em>Open Workflow →</em></button><button type="button" data-replay><b>Replay the Bookkeeping Guide</b><span>Review the recommended bookkeeping order from company creation and opening balances through reporting.</span><em>Start Guide →</em></button></section>`;
      $('[data-work-tegh]',body).onclick=()=>openWelcomeScreen(true);
      $('[data-explore]',body).onclick=openBookkeepingWorkspace;
      $('[data-replay]',body).onclick=()=>openTutorial(0,false);
    },{module:'My account',back:()=>openSettingsCategory('help'),backLabel:'Help'});
  }
  async function maybeOpenTutorial(){
    if(tutorialQueued)return;tutorialQueued=true;
    try{await auth();setTimeout(()=>{if(!['dashboard','company-create'].includes(customPage?.dataset.srpPage||''))return;const mode=experienceMode();if(!mode){openWelcomeScreen(false);return}if(mode!=='owner'&&!localStorage.getItem(tutorialStorageKey()))openTutorial(0,true)},650)}catch{}
  }

