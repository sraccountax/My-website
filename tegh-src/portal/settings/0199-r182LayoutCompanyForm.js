  function r182LayoutCompanyForm(body,form,{testMode=false,isPlatformOwner=false}={}){
    const labelOf=name=>form.querySelector(`[name="${name}"]`)?.closest('label')||null;
    const el=(html)=>{const t=document.createElement('template');t.innerHTML=html.trim();return t.content.firstElementChild};
    const section=(key,num,title,note)=>el(`<section class="r182-co-sec" data-r182-sec="${key}"><header><span class="r182-co-num" aria-hidden="true">${num}</span><div><h3>${title}</h3>${note?`<p>${note}</p>`:''}</div></header><div class="r182-co-grid"></div></section>`);
    const panel=(key,title,note)=>el(`<details class="r182-co-sec r182-co-optional" data-r182-sec="${key}"><summary><span><b>${title}</b><small>${note}</small></span></summary><div class="r182-co-grid"></div></details>`);
    const into=(sec,...nodes)=>{const grid=sec.querySelector('.r182-co-grid');nodes.filter(Boolean).forEach(n=>grid.append(n));return sec};
    const actions=form.querySelector('.srp-actions'),coa=labelOf('coaMode'),onboardingNote=form.querySelector('[data-r159-onboarding-note]'),testLabel=form.querySelector('.srp-test-mode-choice');
    form.querySelectorAll('h3').forEach(h=>{if(/address and contact/i.test(h.textContent)){const next=h.nextElementSibling;if(next&&next.tagName==='P')next.remove();h.remove()}});
    const main=el('<div class="r182-co-main"></div>');
    main.append(into(section('business',1,'Business','The name you use and the name on legal documents.'),labelOf('name'),labelOf('legalName'),labelOf('businessType')));
    main.append(into(section('where',2,'Where it operates','Sets the province or state for sales tax, and the time zone for “today”.'),labelOf('country'),form.querySelector('[data-location-province]'),labelOf('timezone')));
    const basisSelect=form.querySelector('[name="accountingBasis"]'),basisLabel=basisSelect?.closest('label');
    const basisCards=el(`<div class="full r182-co-choice" role="radiogroup" aria-label="Accounting basis"><span class="r182-co-choice-title">Accounting basis</span><button type="button" role="radio" data-r182-basis="accrual"><b>Accrual</b><small>Income when you invoice, expenses when billed. Most businesses and all corporations.</small></button><button type="button" role="radio" data-r182-basis="cash"><b>Cash</b><small>Income and expenses when money moves. Some sole proprietors.</small></button></div>`);
    if(basisLabel){basisLabel.classList.add('r182-co-visually-hidden');basisLabel.setAttribute('aria-hidden','true');basisSelect.tabIndex=-1} // V-82: the Accrual/Cash cards are the control; the hidden select is no tab stop
    main.append(into(section('books',3,'Books','The currency, financial year and method the books are kept in.'),form.querySelector('[name="currency"]')?.closest('label'),labelOf('fiscalYearEndDate'),labelOf('booksStartDate'),basisCards,basisLabel));
    const guide=form.querySelector('[data-create-tax-guide]'),guideBox=el('<details class="full r182-co-guide"><summary data-r182-guide-title>What applies here</summary></details>');if(guide)guideBox.append(guide);
    main.append(into(section('tax',4,'Sales tax',''),form.querySelector('.r135-tax-heading'),labelOf('taxRegistered'),form.querySelector('[data-create-tax-number]'),form.querySelector('[data-create-pst]'),form.querySelector('[data-create-pst-rate]'),form.querySelector('[data-create-pst-recover]'),guideBox));
    main.append(into(section('modules',5,'What you will use',''),labelOf('moduleMode'),labelOf('payrollPostingMode')));
    main.append(into(panel('address','Address and contact','Optional · printed on your invoices'),labelOf('addressLine1'),labelOf('addressLine2'),labelOf('city'),labelOf('postalCode'),labelOf('phone'),labelOf('contactEmail')));
    main.append(into(panel('more','More options','Short name, reporting framework'),labelOf('shortName'),labelOf('reportingFramework'),coa));
    if(testLabel&&isPlatformOwner){const t=el('<section class="r182-co-test" data-r182-sec="test"><p><b>Platform owner</b> · a test company holds sample data only and is deleted after four days.</p></section>');t.append(testLabel);main.append(t)}
    const aside=el(`<aside class="r182-co-summary" aria-label="Summary"><h3>New company</h3><dl data-r182-summary></dl><h4>What happens next</h4><ol class="r182-co-next">${testMode?'<li>The test company opens with sample-ready settings.</li><li>It expires automatically after four days.</li>':'<li><b>Chart of accounts</b>: import yours, start from Tegh\'s template, or add accounts by hand.</li><li><b>Sales tax codes</b>: set up for this company.</li><li><b>Opening balances and data</b>: bring in balances, customers and vendors.</li>'}</ol><p class="r182-co-isolation">Each company is a separate set of books. Users, transactions and reports of other companies are not affected.</p><button type="button" class="r182-co-howto" data-r182-howto>How company setup works</button></aside>`);
    if(onboardingNote)onboardingNote.remove();
    const layout=el('<div class="r182-co-layout"></div>');layout.append(main,aside);
    const foot=el('<footer class="r182-co-actions"></footer>');if(actions){[...actions.querySelectorAll('button')].forEach(b=>foot.append(b));actions.remove()}
    const submit=foot.querySelector('button[type="submit"]');if(submit&&!testMode)submit.textContent='Create company';
    form.classList.add('r182-co-form');form.prepend(layout);form.append(foot);
    // Anything not placed above (hidden helpers) stays in the form, out of the way.
    [...form.children].forEach(c=>{if(c!==layout&&c!==foot){c.classList.add('r182-co-leftover');main.append(c)}});
    body.querySelectorAll(':scope > section > p.srp-note, :scope > .srp-card > p.srp-note').forEach(n=>{if(/Default chart is ready immediately/.test(n.textContent))n.remove()});
    // Behaviour: basis cards, payroll posting only with payroll, time zone from the province until chosen, summary.
    const zone=form.querySelector('[name="timezone"]');if(zone)['input','change'].forEach(t=>zone.addEventListener(t,()=>{zone.dataset.r182Picked='1'}));
    const syncBasis=()=>basisCards.querySelectorAll('[data-r182-basis]').forEach(b=>{const on=b.dataset.r182Basis===basisSelect?.value;b.setAttribute('aria-checked',on?'true':'false');b.classList.toggle('on',on)});
    basisCards.querySelectorAll('[data-r182-basis]').forEach(b=>b.onclick=()=>{if(!basisSelect)return;basisSelect.value=b.dataset.r182Basis;basisSelect.dispatchEvent(new Event('change',{bubbles:true}));syncBasis();sync()});
    const sync=()=>{
      const v=n=>form.querySelector(`[name="${n}"]`),country=v('country')?.value||'Canada',code=countryCodeOf(country),prov=String(v('province')?.value||'').toUpperCase();
      if(zone&&!zone.dataset.r182Picked){const want=countryCodeRule(code,'provincialTax',false)?R182_PROVINCE_ZONE[prov]:R182_COUNTRY_ZONE[code];if(want&&[...zone.options].some(o=>o.value===want))zone.value=want}
      const mod=v('moduleMode'),pp=labelOf('payrollPostingMode');if(pp)pp.hidden=!mod||mod.value==='accounting';
      const gt=form.querySelector('[data-r182-guide-title]');if(gt){gt.textContent=countryCodeRule(code,'provincialTax',false)?`What applies in ${prov||'your province'}`:`Sales tax outside Canada`;gt.parentElement.hidden=!form.querySelector('[data-create-tax-guide]')?.innerHTML.trim()}
      const selText=n=>{const e=v(n);return e?.tagName==='SELECT'?(e.selectedOptions[0]?.textContent||''):(e?.value||'')};
      const rows=[['Name',v('name')?.value||'—'],['Location',[prov&&countryCodeRule(code,'provincialTax',false)?prov:selText('province'),countryNameOf(country)].filter(Boolean).join(', ')],['Currency',String(v('currency')?.value||'').toUpperCase()||'—'],['Financial year ends',v('fiscalYearEndDate')?.value?date(v('fiscalYearEndDate').value):'—'],['Books start',v('booksStartDate')?.value?date(v('booksStartDate').value):'—'],['Basis',selText('accountingBasis')],['Modules',selText('moduleMode')],['Sales tax',v('taxRegistered')?.checked?`Registered${v('taxNumber')?.value?` · ${v('taxNumber').value}`:''}`:'Not registered']];
      const dl=aside.querySelector('[data-r182-summary]');dl.innerHTML=rows.map(([k,val])=>`<div><dt>${esc(k)}</dt><dd>${esc(val)}</dd></div>`).join('')};
    form.addEventListener('input',sync);form.addEventListener('change',()=>setTimeout(sync,0));syncBasis();sync();
    aside.querySelector('[data-r182-howto]').onclick=()=>{try{openTutorialHub()}catch{try{maybeOpenTutorial()}catch{}}};
  }

