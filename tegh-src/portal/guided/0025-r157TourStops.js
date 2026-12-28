  // ---------------------------------------------------------------------------------------------------------------
  // R157: the Tegh Assist tour, offered when onboarding finishes (and any time from Settings › Onboarding). It points
  // at the real menu items, then ends with the call to import the first bank statement.
  // ---------------------------------------------------------------------------------------------------------------
  function r157TourStops(){
    const guided=experienceMode()==='owner',visible=el=>!!el&&el.getClientRects().length>0,nav=label=>[...$$(`.sidebar .srp-nav-parent[data-srp-label="${label}"]`),...$$(`[data-top-module="${label}"]`)].find(visible)||$$('.sidebar button,.sidebar a').find(el=>visible(el)&&String(el.textContent||'').trim().toLowerCase().startsWith(String(moduleDisplayName(label)).toLowerCase()));
    return [
      {target:()=>nav('Dashboard'),title:guided?'Home is your daily view':'The Dashboard is your daily view',text:'Money in the bank, who owes you, what you owe and profit so far, worked out from your books. Your Shortcuts sit here too, with a keyboard key for each (Ctrl+Alt+1 to 0).'},
      {target:()=>nav('Banking'),title:'Banking',text:'Upload a bank or card statement (PDF, CSV or Excel), then Match and Post each line to an account. Reconcile Account checks your books against the statement.'},
      {target:()=>nav('Receivables'),title:guided?'Money In':'Receivables',text:'Create customers and invoices, record payments and credit notes, and see who is late paying in Receivable Ageing.'},
      {target:()=>nav('Payables'),title:guided?'Money Out':'Payables',text:'Enter vendor invoices (Document Intake, in Beta, can read them from a PDF), pay suppliers and see what is due in Payable Ageing.'},
      ...(guided?[]:[{target:()=>nav('General ledger'),title:'General Ledger',text:'Journal entries, expense vouchers and the Day Book: every posting with its debits and credits.'}]),
      {target:()=>nav('Reports'),title:'Reports',text:'Profit and Loss, Balance Sheet, Trial Balance, Cash Flow, General Ledger and more. Every report opens for the period you choose and downloads to PDF, Excel or CSV.'},
      {target:()=>$('.topbar .srp-global-search,[data-global-search]'),title:'Search and Ask Tegh',text:'Type a screen, a customer or an invoice number to jump there. Ask questions in plain words, such as “who owes me money?”. Press ? for every keyboard shortcut.'},
      {target:()=>$('.topbar details.r17-profile-menu > summary')||$('.topbar [data-r17-profile]'),title:'Your profile',text:'Switch between Guided and Full Accounting, choose light, dark or system appearance, and sign out.'},
      {target:()=>nav('My account')||$$('.sidebar button').find(el=>visible(el)&&/^settings/i.test(String(el.textContent||'').trim())),title:'Settings',text:'Company details, chart of accounts, tax codes, data import, your team and this onboarding page are all in Settings.'}
    ];
  }
  function openTeghTour(){
    $('[data-r157-tour]')?.remove();if(customPage?.dataset?.srpPage==='onboarding'||!customPage)(experienceMode()==='owner'?openGuidedBookkeeping():openDashboard());
    const stops=r157TourStops();let index=0;
    const layer=document.createElement('div');layer.className='r157-tour';layer.dataset.r157Tour='1';
    layer.innerHTML=`<div class="r157-tour-spot" aria-hidden="true"></div><section class="r157-tour-card" role="dialog" aria-modal="false" aria-labelledby="r157-tour-title"><header><span class="r157-orb small" aria-hidden="true"><i></i><i></i><b>T</b></span><div><small>Tegh Assist · tour</small><h2 id="r157-tour-title"></h2></div><button type="button" class="r157-tour-x" data-tour-close aria-label="Close the tour">×</button></header><p data-tour-text></p><div class="r157-tour-dots" aria-hidden="true"></div><footer><button type="button" class="srp-btn secondary" data-tour-prev>Back</button><span data-tour-count></span><button type="button" class="srp-btn" data-tour-next>Next</button></footer></section>`;
    document.body.appendChild(layer);
    const spot=$('.r157-tour-spot',layer),card=$('.r157-tour-card',layer);
    const finish=(toBank=false)=>{layer.remove();removeEventListener('resize',place);void api('onboarding/tour',{method:'POST',json:{done:true}}).catch(()=>{});if(r157Cache.state)r157Cache.state.tourDone=true;r157ShowBankStart(true);if(toBank)r157StartBankImport()};
    const place=()=>{
      const stop=stops[index];if(!stop){r157TourEnd(layer,finish);return}
      $('#r157-tour-title',layer).textContent=stop.title;$('[data-tour-text]',layer).textContent=stop.text;$('[data-tour-count]',layer).textContent=`${index+1} of ${stops.length}`;
      $('.r157-tour-dots',layer).innerHTML=stops.map((_,i)=>`<i class="${i===index?'on':''}"></i>`).join('');
      $('[data-tour-prev]',layer).disabled=index===0;$('[data-tour-next]',layer).textContent=index===stops.length-1?'Finish':'Next';
      const el=stop.target?.(),r=el?.getBoundingClientRect?.();
      if(r&&r.width>0&&r.height>0){spot.hidden=false;Object.assign(spot.style,{left:`${r.left-6}px`,top:`${r.top-6}px`,width:`${r.width+12}px`,height:`${r.height+12}px`});
        const w=Math.min(360,innerWidth-24),right=r.right+16+w<innerWidth,below=r.bottom+16+220<innerHeight;
        Object.assign(card.style,right?{left:`${r.right+16}px`,top:`${Math.max(12,Math.min(r.top,innerHeight-260))}px`}:{left:`${Math.max(12,Math.min(r.left,innerWidth-w-12))}px`,top:`${below?r.bottom+16:Math.max(12,r.top-240)}px`})}
      else{spot.hidden=true;Object.assign(card.style,{left:`${Math.max(12,(innerWidth-360)/2)}px`,top:`${Math.max(12,innerHeight/2-140)}px`})}
      card.classList.remove('r157-in');void card.offsetWidth;card.classList.add('r157-in');
    };
    $('[data-tour-next]',layer).onclick=()=>{index++;place()};$('[data-tour-prev]',layer).onclick=()=>{index=Math.max(0,index-1);place()};$('[data-tour-close]',layer).onclick=()=>finish(false);
    layer.addEventListener('keydown',event=>{if(event.key==='Escape')finish(false);if(event.key==='ArrowRight'){index++;place()}if(event.key==='ArrowLeft'){index=Math.max(0,index-1);place()}});
    addEventListener('resize',place);setTimeout(()=>{place();$('[data-tour-next]',layer).focus()},450);
  }
  function r157TourEnd(layer,finish){
    $('.r157-tour-spot',layer).hidden=true;const card=$('.r157-tour-card',layer);card.classList.add('r157-tour-final');
    Object.assign(card.style,{left:`${Math.max(12,(innerWidth-420)/2)}px`,top:`${Math.max(12,innerHeight/2-190)}px`});
    card.innerHTML=`<div class="r157-bank-anim" aria-hidden="true"><span class="r157-doc"></span><span class="r157-arrow"></span><span class="r157-bank">${r157Icon('banks')}</span></div><small>Tegh Assist</small><h2 id="r157-tour-title">Start with your bank statement</h2><p>Import last month’s statement for your business account. Tegh reads every line, suggests where each one belongs, and you approve. It is the fastest way to bring your books up to date.</p><footer><button type="button" class="srp-btn secondary" data-tour-later>Later</button><button type="button" class="srp-btn r157-pulse" data-tour-bank>Import a bank statement →</button></footer>`;
    $('[data-tour-bank]',card).onclick=()=>finish(true);$('[data-tour-later]',card).onclick=()=>finish(false);$('[data-tour-bank]',card).focus();
  }
