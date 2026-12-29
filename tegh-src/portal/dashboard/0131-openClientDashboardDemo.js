  // Stage 5: the demo is shown in the viewer's country (their open company's country, else the browser's region):
  // currency, realistic amounts, the name of the sales tax and made-up local names. The figures stay sample figures.
  const R240_DEMO_COUNTRIES={
    CA:{label:'Canada',currency:'CAD',scale:1,company:'Cedar & Co. (Sample)',tax:'GST/HST you owe',late:['Northwind Physio','Harbourfront Dental'],bills:'Metro Hydro, Bayview Property Management'},
    IN:{label:'India',currency:'INR',scale:60,company:'Cedar & Co. Pvt Ltd (Sample)',tax:'GST you owe',taxDetail:'Output GST less input tax credit, from your books',late:['Lotus Physiotherapy','Seaview Dental Clinic'],bills:'City Power Supply, Hillside Property Services'},
    GB:{label:'United Kingdom',currency:'GBP',scale:0.55,company:'Cedar & Co. Ltd (Sample)',tax:'VAT you owe',taxDetail:'Output VAT less input VAT, from your books',late:['Northwind Physio','Harbourside Dental'],bills:'Riverside Energy, Bayview Property Management'},
    US:{label:'United States',currency:'USD',scale:0.73,company:'Cedar & Co. LLC (Sample)',tax:'Sales tax you owe',taxDetail:'Sales tax collected, from your books',late:['Northwind Physical Therapy','Harbor Dental'],bills:'Metro Power, Bayview Property Management'},
    AU:{label:'Australia',currency:'AUD',scale:1.1,company:'Cedar & Co. Pty Ltd (Sample)',tax:'GST you owe',taxDetail:'GST collected less GST credits, from your books',late:['Northwind Physio','Harbourside Dental'],bills:'Metro Energy, Bayview Property Management'},
    EU:{label:'Eurozone',currency:'EUR',scale:0.68,company:'Cedar & Co. (Sample)',tax:'VAT you owe',taxDetail:'Output VAT less input VAT, from your books',late:['Northwind Physio','Harbour Dental'],bills:'City Energy, Bayview Property Management'}
  };
  const R240_EURO=new Set(['AT','BE','CY','DE','EE','ES','FI','FR','GR','HR','IE','IT','LT','LU','LV','MT','NL','PT','SI','SK']);
  function r240DemoCountry(){
    const pick=code=>R240_DEMO_COUNTRIES[code]?code:R240_EURO.has(code)?'EU':'';
    let co=null;try{co=companyAccess(authCache)}catch{}
    const fromCompany=co?.country?pick(countryCodeOf(co.country)):'';if(fromCompany)return fromCompany;
    const region=String((navigator.languages||[navigator.language||''])[0]||'').split('-')[1]||'';
    return pick(region.toUpperCase())||'CA';
  }
  function r240LocaliseDemo(sample,code){
    const c=R240_DEMO_COUNTRIES[code]||R240_DEMO_COUNTRIES.CA;if(code==='CA')return sample;
    // Amounts are scaled and rounded to whole units so the sample reads naturally in that currency.
    const round=x=>Math.round(x*c.scale/100)*100;
    const walk=v=>Array.isArray(v)?v.map(walk):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,(k==='cents'||/Cents$/.test(k))&&typeof x==='number'?round(x):walk(x)])):v;
    const out=walk(sample);
    out.company={...out.company,name:c.company,currency:c.currency};
    (out.headline?.bankAccounts||[]).forEach(a=>{a.currency=c.currency});
    if(out.headline?.bankAccounts?.length)out.headline.bankBalanceCents=out.headline.bankAccounts.reduce((a,x)=>a+x.bookBalanceCents,0);
    if(out.profit?.trend){out.profit.trend=out.profit.trend.map(round);out.profit.ytdCents=out.profit.trend[out.profit.trend.length-1];if(out.headline)out.headline.netIncomeYtdCents=out.profit.ytdCents;out.profit.expenseCents=out.profit.incomeCents-out.profit.ytdCents}
    if(out.cash?.weeks?.length){const f=out.cash.weeks.filter(w=>w.forecast);const low=f.reduce((a,w)=>w.balanceCents<a.balanceCents?w:a,f[0]);out.cash.minimumProjectedCents=low.balanceCents;out.cash.minimumProjectedDate=low.weekEnding}
    if(out.receivables?.buckets?.length){out.receivables.agingTotalCents=out.receivables.buckets.reduce((a,b)=>a+b.cents,0);if(out.headline)out.headline.receivablesCents=out.receivables.agingTotalCents}
    if(out.expenses?.items?.length){if(out.profit)out.expenses.totalCents=out.profit.expenseCents;const rest=out.expenses.items.find(x=>x.other);if(rest)rest.cents=out.expenses.totalCents-out.expenses.items.filter(x=>!x.other).reduce((a,x)=>a+x.cents,0)}
    if(out.receivables)out.receivables.lateParties=c.late.slice();
    (out.todo||[]).forEach(t=>{if(t.icon==='tax'){t.title=c.tax;if(c.taxDetail)t.detail=c.taxDetail}if(t.route==='aged-ar')t.detail=`${c.late[0]}, ${c.late[1]} and 1 more`;if(t.route==='bills')t.detail=c.bills});
    return out;
  }
  function openClientDashboardDemo(){showPage('client-dashboard-demo','Client Dashboard Demo','What a client sees on their Tegh dashboard, with sample figures. Nothing here opens or changes a company.',async body=>{
    if(authCache?.user?.platformRole!=='platform_owner'){body.innerHTML='<section class="srp-card"><p>The client dashboard demo is for the platform owner.</p></section>';return}
    body.innerHTML=`<div class="r178-demo"><div class="r178-demo-bar"><span class="r178-demo-tag">Demo · sample figures</span><div class="r177-seg" role="group" aria-label="Show the dashboard of"><button type="button" data-r178-kind="established" aria-pressed="true">An established business</button><button type="button" data-r178-kind="new" aria-pressed="false">A brand-new business</button></div><label class="r240-demo-country">Country <select data-r240-country>${Object.entries(R240_DEMO_COUNTRIES).map(([code,c])=>`<option value="${code}">${esc(c.label)} (${c.currency})</option>`).join('')}</select></label><button type="button" class="srp-btn secondary" data-r178-replay>Replay</button><button type="button" class="srp-btn" data-r178-present>Present full screen</button></div><div class="r178-stage" data-r178-stage><header class="r178-client-head"><div><small data-r240-company>Cedar &amp; Co. (Sample)</small><h2 data-r178-greeting></h2></div><span class="r178-demo-tag">Sample company</span></header><div data-r178-dash role="status" aria-live="polite">Loading the demo…</div></div></div>`;
    await Promise.all([window.TeghLoadFeature('charts-r177'),window.TeghLoadFeature('skeleton-r177'),window.TeghLoadFeature('dashboard-demo-r178')]);await window.TeghLoadFeature('dashboard-r177');
    const stage=$('[data-r178-stage]',body),host=$('[data-r178-dash]',body),hour=new Date().getHours();
    $('[data-r178-greeting]',body).textContent=`${hour<12?'Good morning':hour<18?'Good afternoon':'Good evening'}, Priya`;
    host.removeAttribute('role');host.removeAttribute('aria-live');
    let kind='established',view=null,country=r240DemoCountry();const countrySel=$('[data-r240-country]',body);countrySel.value=country;
    const companyLabel=()=>{$('[data-r240-company]',body).textContent=(R240_DEMO_COUNTRIES[country]||R240_DEMO_COUNTRIES.CA).company};companyLabel();
    const draw=()=>{view?.destroy?.();view=window.TeghDashboard177.render(host,{
      api:()=>new Promise(resolve=>setTimeout(()=>resolve(r240LocaliseDemo(window.TeghDashboardDemo.sample(kind),country)),650)),
      open:route=>toast('Demo only',`In a client’s own account this opens ${R178_DEMO_LABELS[route]||'the matching page'}.`,'info'),
      useClassic:()=>toast('Demo only','Clients can switch to the classic dashboard and back at any time.','info')
    })};
    $$('[data-r178-kind]',body).forEach(button=>button.onclick=()=>{kind=button.dataset.r178Kind;$$('[data-r178-kind]',body).forEach(b=>b.setAttribute('aria-pressed',String(b===button)));draw()});
    $('[data-r178-replay]',body).onclick=draw;
    countrySel.onchange=()=>{country=countrySel.value;companyLabel();draw()};
    const present=$('[data-r178-present]',body);
    present.onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await stage.requestFullscreen()}catch{toast('Full screen is not available','Use your browser’s full-screen key instead (F11, or Control-Command-F on a Mac).','warning')}};
    const onFull=()=>{present.textContent=document.fullscreenElement===stage?'Exit full screen':'Present full screen'};document.addEventListener('fullscreenchange',onFull);
    draw();
  },{module:'My account',route:'client-dashboard-demo'})}
  function openDashboard177(){
    setTimeout(()=>r157ShowBankStart(),1400);cancelCoreRouting();collapseOther(null);activeModule='';coreModule='';dashboardOpened=true;
    showPage('dashboard','Dashboard','',async body=>{mountCompanyFeed();
      const [a]=await Promise.all([auth(),window.TeghLoadFeature('charts-r177'),window.TeghLoadFeature('skeleton-r177')]);await window.TeghLoadFeature('dashboard-r177');
      const page=body.closest('.srp-page'),firstName=String(a.user?.displayName||a.user?.name||'').trim().split(/\s+/)[0],hour=new Date().getHours();
      $('.srp-page-head h1',page).textContent=`${hour<12?'Good morning':hour<18?'Good afternoon':'Good evening'}${firstName?', '+firstName:''}`;
      $('.srp-page-head p',page).textContent='Here is what your books show today.';
      body.classList.add('r177-dashboard-body');
      window.TeghDashboard177.render(body,{
        api:route=>api(route),
        open:(route,opts)=>{const go=R177_ROUTES[route];if(go)go(opts);else toast('Not available yet','This shortcut is not connected yet.','warning')},
        useClassic:()=>{r177SetDashboardChoice('classic');openDashboard(true)}
      });
      /* R225: the new dashboard shows the Tegh brief too, under the three summary cards (same brief and links as the classic dashboard). */
      {const kp=$('.r177-kpis',body);if(kp&&!$('[data-r225-brief-host]',body)){const h=document.createElement('section');h.className='r177-card r225-brief-host';h.dataset.r225BriefHost='';kp.after(h);void mountDashboardBrief(body,h).then(()=>{if(!$('[data-r144-brief]',h))h.remove()})}}
    },{module:'Dashboard',route:'dashboard',cache:false});
  }
  function openDashboard(afterAuth=false){/* R228 V-60: on a slow device the sign-in details or the onboarding state can arrive after the person has opened another screen (Upload Statement); do not cover it with the Dashboard. */const mark=showPage.seq||0,away=()=>homeOpenedAway(mark);if(!authCache&&!afterAuth){auth().then(()=>{if(!away())experienceMode()==='owner'?openGuidedBookkeeping():openDashboard(true)},()=>{if(!away())openDashboard(true)});return}if(onboardingGate(()=>{if(!away())experienceMode()==='owner'&&!afterAuth?openGuidedBookkeeping():openDashboard(afterAuth)}))return;if(r177UseNewDashboard())return openDashboard177();setTimeout(()=>r157ShowBankStart(),1400);cancelCoreRouting();collapseOther(null);activeModule='';coreModule='';dashboardOpened=true;showPage('dashboard','Dashboard','',async body=>{mountCompanyFeed();
    const [w,a]=await Promise.all([workspaceSummary(),auth()]);
    if(!w?.summary||['bankBalanceCents','unpaidInvoicesCents','payableSubledgerCents','taxPayableCents','transactionsToReview'].some(key=>!Number.isFinite(Number(w.summary[key]))||w.summary[key]===null))throw Error('Current balances are unavailable. Retry to load verified figures.');
    const currency=w.organization?.currency||baseCur(),summary=w.summary,today=todayIso(),page=body.closest('.srp-page');
    let quick=[],quickLoading=true;const quickScope=clientScopeKey(),quickTask=selectedQuickActions({hydrate:true});
    const quickMarkup=()=>`${quick.map((item,index)=>`<button type="button" role="listitem" data-sites-quick="${index}" aria-keyshortcuts="Control+Alt+${(index+1)%10}" title="Ctrl+Alt+${(index+1)%10} · ${esc(item.label)}" class="${esc(quickActionTone(item.module))}"><span class="r19-shortcut-icon" aria-hidden="true">${window.TeghReferenceUI?.icon(item.module)||'＋'}</span><span class="r157-quick-label"><strong>${esc(dashboardFriendlyShortcut(item))}</strong>${index<10?`<small class="r157-quick-key" aria-hidden="true">${r157ModifierKeys()}<kbd>${(index+1)%10}</kbd></small>`:''}</span></button>`).join('')||(quickLoading?'<p>Loading your shortcuts...</p>':'<p>Use Edit shortcuts to choose your usual destinations.</p>')}`;
    // R125: plain titles first; the accounting term stays underneath for accountants.
    const plural=(n,one,many)=>`${Number(n).toLocaleString('en-CA')} ${Number(n)===1?one:many}`,ytd=summary.netIncomeYtdCents==null?null:Number(summary.netIncomeYtdCents),overdueIn=Number(summary.overdueInvoicesCents||0);
    const kpis=[{label:'Money in the bank',term:'Cash at bank',value:summary.bankBalanceCents,note:Number(summary.bankBalanceCents)<0?'Below zero in your books: check for deposits not yet recorded':'What your books show today',tone:Number(summary.bankBalanceCents)<0?'bad':'',action:()=>openFinancialAccounts()},
      {label:'Customers owe you',term:'Accounts receivable',value:summary.unpaidInvoicesCents,note:`${plural(Number(summary.openInvoiceCount||0),'unpaid invoice','unpaid invoices')}${overdueIn>0?` · ${money(overdueIn,currency)} overdue`:''}`,tone:overdueIn>0?'warn':'',action:()=>openAgeing('receivable')},
      {label:'You owe suppliers',term:'Accounts payable',value:summary.payableSubledgerCents,note:plural(Number(summary.openBillCount||0),'unpaid bill','unpaid bills'),tone:'',action:()=>openAgeing('payable')},
      {label:ytd!==null&&ytd<0?'Loss this year':'Profit this year',term:'Net profit, year to date',value:ytd===null?null:Math.abs(ytd),note:`${date(summary.periodStart)} – ${date(summary.periodEnd||today)}`,tone:ytd!==null&&ytd<0?'bad':'good',action:()=>openFinancialReport('profit-loss',{start:summary.periodStart,end:summary.periodEnd||today})},
      // R132: sales tax position from the GST/HST (2100/1100) and PST (2110/1110) control accounts.
      ...(()=>{const t=summary.taxSummary;if(!t||!countryValue('salesTaxTile',true))return [];const net=Number(t.gstHstNetCents||0),pst=Number(t.pstPayableCents||0)-Number(t.pstRecoverableCents||0),qst=Number(t.qstPayableCents||0)-Number(t.qstRecoverableCents||0),refund=net<0;const tw=countryValue('salesTaxTileWord','Sales tax');/* R222: the company's own tax name */return [{label:refund?`${tw} refund due`:`${tw} you owe`,term:Number(t.otherTaxAccountCount||0)?`Net ${tw} in 2100/1100 only · other tax accounts in the note above`:`Tax summary · net ${countryValue('salesTaxTileWord','sales tax')}`,value:Math.abs(net),note:`Collected ${money(t.gstHstCollectedCents,currency)} · paid on purchases ${money(t.gstHstRecoverableCents,currency)}${pst?` · PST ${pst<0?'refund ':''}${money(Math.abs(pst),currency)}`:''}${qst?` · QST ${qst<0?'refund ':''}${money(Math.abs(qst),currency)}`:''}${Number(t.otherTaxNetCents||0)?` · other tax accounts ${Number(t.otherTaxNetCents)<0?'refund ':''}${money(Math.abs(Number(t.otherTaxNetCents)),currency)} (see Tax Summary)`:''}`,tone:refund?'good':net>0?'warn':'',tax:true,action:()=>openWorkspaceReport('tax-summary','Dashboard')}]})()];
    // R141: mark figures that use the owner's own GL accounts (Settings → Dashboard Figures).
    {const mappedCards=new Set(summary.customMappedCards||[]);['bank','receivables','payables','profit','tax'].forEach((key,i)=>{if(kpis[i]&&mappedCards.has(key)){kpis[i].term=`${kpis[i].term||''} · your GL mapping`;if(key==='tax')kpis[i].label=kpis[i].label.replace('GST/HST','Sales tax')}})}
    const plainSummary=[ytd===null?'':ytd>=0?`So far this year you’ve made a profit of ${money(ytd,currency)}.`:`So far this year you’ve made a loss of ${money(-ytd,currency)}.`,Number(summary.unpaidInvoicesCents)>0?`Customers owe you ${money(summary.unpaidInvoicesCents,currency)}${overdueIn>0?` (${money(overdueIn,currency)} is overdue)`:''}`:'Nobody owes you money right now',Number(summary.payableSubledgerCents)>0?` and you owe suppliers ${money(summary.payableSubledgerCents,currency)}.`:' and you don’t owe any bills.'].join(' ').replace(/\s+/g,' ').replace(' .','.');
    body.classList.add('r17-dashboard','r19-dashboard');body.dataset.dashboardView='overview';
    const firstName=String(a.user?.displayName||a.user?.name||'').trim().split(/\s+/)[0],hour=new Date().getHours(),greeting=hour<12?'Good morning':hour<18?'Good afternoon':'Good evening';
    $('.srp-page-head h1',page).textContent=`${greeting}${firstName?', '+firstName:''}`;
    page.dataset.r19Greeting='1';
    const headingActions=$('.tegh-page-head-actions',page);
    if(headingActions&&r177DashboardAllowed()){const tryNew=document.createElement('button');tryNew.type='button';tryNew.className='srp-btn secondary';tryNew.dataset.r177TryNew='';tryNew.textContent='Try the new dashboard';tryNew.onclick=()=>{r177SetDashboardChoice('new');openDashboard(true)};headingActions.prepend(tryNew)}if(headingActions){const stamp=document.createElement('time');stamp.className='r19-dashboard-date';stamp.dateTime=new Date().toISOString();stamp.textContent=new Intl.DateTimeFormat('en-CA',{weekday:'short',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'}).format(new Date());headingActions.prepend(stamp)}
    $('.srp-page-head p',page).textContent=`Here’s what’s happening with ${w.organization?.name||'your company'} today. All figures in ${currency}.`;
    body.innerHTML=`<section class="srp-sites-stat-grid" aria-label="Current balances"><div class="r125-dash-intro" role="region" aria-label="Summary"><p class="r125-dash-summary">${esc(plainSummary)}</p><form class="r125-dash-ask" data-dashboard-ask role="search"><label><span class="tegh-assist-sr">Ask Tegh</span><input name="question" placeholder="Ask Tegh anything, e.g. who owes me money?" autocomplete="off" enterkeyhint="go"></label><button type="submit" class="srp-btn">Ask</button></form></div>${kpis.map((item,index)=>`<article class="srp-sites-stat-card" data-dashboard-kpi="${index}" ${item.tone?`data-tone="${item.tone}"`:''}><div><span>${esc(item.label)}</span><button type="button" data-sites-kpi="${index}" aria-label="Open ${esc(item.label)}">↗</button></div><strong>${item.value===null?'—':esc(money(item.value,currency))}</strong><small>${esc(item.note)}</small><em class="r125-term">${esc(item.term)}</em></article>`).join('')}</section>
      <section class="r17-dashboard-charts"><article class="srp-sites-panel r15-dashboard-forecast"><header><div><small>Four-Week Planning Estimate</small><h2>Cash Forecast</h2></div><button type="button" data-sites-forecast>View Forecast →</button></header><strong aria-label="Expected closing cash">—</strong><div data-dashboard-cash-chart role="status">Loading forecast…</div><small data-dashboard-cash-note>Planning estimate</small></article><article class="srp-sites-panel r17-dashboard-profit"><header><div><small data-dashboard-profit-period>Loading posted period…</small><h2>Money In and Out</h2></div><button type="button" data-sites-profit>Full report →</button></header><label>Period<select data-dashboard-months disabled aria-busy="true" title="Loading posted results"><option value="6">Last 6 Months</option><option value="3">Last 3 Months</option><option value="1">This Month</option></select></label><div class="r17-profit-totals" aria-label="Selected period totals">${['Money in','Money out','Profit'].map((label,i)=>`<div><span>${label}</span><b data-dashboard-profit-total="${i}">—</b></div>`).join('')}</div><p class="r125-chart-plain" data-dashboard-profit-plain></p><div class="r17-chart-legend"><span><i class="income"></i>Money in</span><span><i class="expense"></i>Money out</span><span><i class="net"></i>Profit</span></div><div data-dashboard-profit-chart role="status">Loading posted results…</div></article></section>
      <section data-dashboard-slot="widgets" class="tegh-dashboard-widget-slot" aria-label="Additional financial insights"></section>
      <aside class="srp-sites-panel srp-sites-action-panel r17-dashboard-actions" data-dashboard-slot="quick-actions"><header><div><h2>Shortcuts</h2><small class="r157-quick-hint">Keys work on every page</small></div><button type="button" data-edit-quick-actions aria-label="Choose your shortcuts">Edit</button></header><div class="r17-quick-list" role="list" aria-label="Dashboard shortcuts">${quickMarkup()}</div></aside>
      <section class="r17-dashboard-footer r19-attention" aria-labelledby="r19-attention-title"><header><h2 id="r19-attention-title">To Do</h2><button type="button" data-open-bookkeeping-workspace>See all</button></header><div class="r19-task-grid"><button type="button" data-sites-bank-review ${Number(summary.transactionsToReview)>0?'':'hidden'}><span class="r19-task-dot" data-tone="warning" aria-hidden="true"></span><span><b>${esc(plural(Number(summary.transactionsToReview||0),'bank transaction','bank transactions'))}</b> to sort out</span><span aria-hidden="true">›</span></button><button type="button" data-r19-overdue ${overdueIn>0?'':'hidden'}><span class="r19-task-dot" data-tone="danger" aria-hidden="true"></span><span>Customers are late paying <b>${esc(money(overdueIn,currency))}</b>: remind them</span><span aria-hidden="true">›</span></button><button type="button" data-r19-bills ${Number(summary.dueSoonBillCount)>0?'':'hidden'}><span class="r19-task-dot" data-tone="warning" aria-hidden="true"></span><span><b>${esc(plural(Number(summary.dueSoonBillCount||0),'bill','bills'))}</b> due soon</span><span aria-hidden="true">›</span></button>${Number(summary.transactionsToReview)>0||overdueIn>0||Number(summary.dueSoonBillCount)>0?'':'<p class="r125-all-done">You’re all caught up. Nothing needs your attention right now.</p>'}<button type="button" data-r19-close><span class="r19-task-dot" data-tone="neutral" aria-hidden="true"></span><span>Month-end checklist</span><span aria-hidden="true">›</span></button></div><div class="r19-dashboard-meta"><small>Book activity through ${date(w.currentThrough||today)} · Refreshed ${new Intl.DateTimeFormat('en-CA',{hour:'numeric',minute:'2-digit'}).format(new Date())}</small><button type="button" data-dashboard-customize disabled>Customize</button></div></section>`;
    $$('[data-sites-kpi]',body).forEach(button=>button.onclick=()=>kpis[Number(button.dataset.sitesKpi)]?.action());
    $$('[data-sites-quick]',body).forEach(button=>button.onclick=()=>{const item=quick[Number(button.dataset.sitesQuick)];if(item)invokeQuickAction(item.action_id,{source:'dashboard'})});
    void quickTask.then(items=>{if(!body.isConnected||clientScopeKey()!==quickScope)return;quick=items;quickLoading=false;const list=$('.r17-quick-list',body);if(!list)return;list.innerHTML=quickMarkup();$$('[data-sites-quick]',body).forEach(button=>button.onclick=()=>{const item=quick[Number(button.dataset.sitesQuick)];if(item)invokeQuickAction(item.action_id,{source:'dashboard'})});}).catch(error=>{if(!body.isConnected||clientScopeKey()!==quickScope)return;console.warn('Quick Actions catalogue unavailable',error);const list=$('.r17-quick-list',body);if(list)list.innerHTML='<p>Shortcuts could not load. Use Edit to retry.</p>'});
    $('[data-dashboard-ask]',body).onsubmit=event=>{event.preventDefault();const question=String(new FormData(event.currentTarget).get('question')||'').trim();openContextualTeghAssist({trigger:event.submitter,question});event.currentTarget.reset()};
    void mountDashboardBrief(body);
    $('[data-edit-quick-actions]',body).onclick=openQuickActionPicker;$('[data-sites-bank-review]',body).onclick=openBankReview;$('[data-open-bookkeeping-workspace]',body).onclick=openBookkeepingWorkspace;
    $('[data-sites-profit]',body).onclick=()=>openFinancialReport('profit-loss');
    $('[data-r19-overdue]',body).onclick=()=>openAgeing('receivable');
    $('[data-r19-bills]',body).onclick=()=>openBills();
    $('[data-r19-close]',body).onclick=()=>openMonthEndClose();
    const forecastWeeks=Number(teghPreferences().dashboardForecastWeeks||4);$('[data-sites-forecast]',body).onclick=()=>openFlexibleCashForecast({weeks:forecastWeeks});
    // R221 F-05: a role without report access (stock keeper) gets no money figures from the server; the dashboard shows
    // stock work instead of bank, receivable, payable, profit and tax cards, charts and the month-end checklist.
    if(w.financialScope==='restricted'){
      body.dataset.dashboardView='restricted';
      ['.srp-sites-stat-grid','.r17-dashboard-charts','[data-dashboard-slot="widgets"]','[data-r19-close]','[data-dashboard-brief]','.r17-dashboard-brief'].forEach(sel=>$$(sel,body).forEach(node=>node.remove()));
      $('.srp-page-head p',page).textContent=`Stock work for ${w.organization?.name||'your company'}.`;
      const allowed=(menus.Inventory||[]).map(([name])=>name).filter(name=>menuItemAllowed('Inventory',name,companyAccess(authCache))).slice(0,6);
      if(allowed.length){const card=document.createElement('section');card.className='srp-sites-panel r221-stock-home';card.dataset.r221StockHome='';
        card.innerHTML=`<header><div><h2>Inventory</h2><small>Your role works with stock quantities. Money figures are not shown.</small></div></header><div class="r221-stock-list" role="list">${allowed.map(name=>`<button type="button" role="listitem" data-r221-stock="${esc(name)}"><b>${esc(menuItemDisplayName(name,'Inventory'))}</b><small>${esc(moduleItemDescription(name))}</small></button>`).join('')}</div>`;
        body.prepend(card);$$('[data-r221-stock]',card).forEach(button=>button.onclick=()=>invokeMenuAction('Inventory',button.dataset.r221Stock))}
      return;
    }
    if(isConsolidated()){
      $('[data-dashboard-cash-chart]',body).textContent='Select one company to view its forecast.';
      $('[data-dashboard-profit-chart]',body).textContent='Select one company to view its financial insights.';
      $('[data-dashboard-kpi="3"] small',body).textContent='Year To Date posted result';
      $('[data-dashboard-customize]',body).hidden=true;return;
    }
    const insightScope=clientScopeKey(),insightGeneration=++dashboardInsightGeneration,loadDashboardForecast=async retryButton=>{if(retryButton){retryButton.disabled=true;retryButton.textContent='Retrying…'}try{const {forecast:f}=await api('reports/v5600/forecast',{params:forecastWeekParams(today,forecastWeeks)});if(insightGeneration!==dashboardInsightGeneration||insightScope!==clientScopeKey()||!body.isConnected)return;$('.r15-dashboard-forecast>strong',body).textContent=money(f.closingCashCents,f.currency||currency);$('[data-dashboard-cash-chart]',body).innerHTML=dashboardForecastChartMarkup(f);$('[data-dashboard-cash-chart]',body).dataset.ready='true';$('[data-dashboard-cash-chart]',body).removeAttribute('role');$('[data-dashboard-cash-note]',body).textContent=`${forecastWeeks} weeks · Lowest ${money(f.minimumProjectedCashCents,f.currency||currency)} · Forecast generated ${f.generatedAt?formatDateTime(f.generatedAt):'now'} · Planning estimate`}catch(error){if(insightGeneration!==dashboardInsightGeneration||insightScope!==clientScopeKey()||!body.isConnected)return;const host=$('[data-dashboard-cash-chart]',body);host.innerHTML=`<p>Forecast unavailable. ${error?.requestId?`Support reference: <code>${esc(error.requestId)}</code>.`:''}</p><button type="button" class="srp-btn secondary" data-dashboard-forecast-retry>Retry</button>`;const retry=$('[data-dashboard-forecast-retry]',host);retry.onclick=()=>loadDashboardForecast(retry)}};
    void loadDashboardForecast();
    await window.TeghLoadFeature?.('forecast');
  },{module:'Dashboard',route:'dashboard',cache:false});}

  // R125: everyday names for common shortcuts; the destination is unchanged.
  function dashboardFriendlyShortcut(item={}){
    return({'nav.customer_invoice_create':'Bill a customer','invoice.create':'Bill a customer','nav.vendor_invoice_create':'Enter a supplier bill','bill.create':'Enter a supplier bill','nav.bank_import':'Upload bank statement','nav.bank_review':'Match bank transactions','nav.expense_vouchers':'Record an expense','nav.reconciliation':'Reconcile the bank','nav.customer_payments':'Record money received','nav.vendor_payments':'Pay a supplier','nav.customer_create':'Add a customer','nav.vendor_create':'Add a supplier','report.ar_aging':'Who owes me money','report.ap_aging':'What I owe','report.profit_loss':'Profit & loss','nav.payroll_runs':'Run payroll','payroll.run.start':'Run payroll','nav.journal_create':'Journal entry','nav.trial_balance':'Trial balance','report.trial_balance':'Trial balance'})[item.action_id]||item.label;
  }
