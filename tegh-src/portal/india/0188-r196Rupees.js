  // R196: short India set-up screens. GST: tick the rates you charge, confirm once; Tegh saves and approves the rules and
  // creates the GST codes. Payroll: tick EPF, ESIC and Professional Tax, confirm once; pay heads; then add employees with a pay table (R197).
  // Everything goes through India Masters and India Payroll, which keep every advanced option.
  function r196Rupees(v){const t=String(v??'').replace(/[,\s₹]/g,'');return t}
  // R198: Tax Set-up, laid out like Payroll Set-up: tax heads first (GST rates; TDS and TCS sections: standard rows with
  // Tegh's suggested figures and your own rows with a heading you can rename), then who or what each applies to (vendors and
  // customers: PAN and section; products and services: HSN/SAC and GST rate), each from a date.
  function openIndiaGstSetup(){return openIndiaTaxSetup('gst')}
  function openIndiaTaxSetup(focus=''){if(!indiaEdition()){toast('Not available','Tax set-up is available only in India companies.','error');return}showPage('india-tax-setup','Tax Set-up','Set your GST rates and TDS sections once, then give each vendor, customer, product and service its tax details. Tegh applies them on every invoice.',async body=>{
    const st={adding:{tds:0,tcs:0},editing:null,filter:{vendor:'',customer:'',item:''}};
    const inr=v=>v===null||v===undefined||v===''?'':Number(v).toLocaleString('en-IN');
    const draw=async()=>{
      const keep=window.scrollY;
      let s;try{s=await api('india/setup/tax',{noCache:true})}catch(error){body.innerHTML=`<section class="srp-card"><p class="srp-note" role="alert">${esc(userFacingError(error))}</p></section>`;return}
      const g=s.gst;
      // 1. GST rates.
      const have=new Map(g.rates.map(r=>[r.rate,r])),own=g.rates.filter(r=>!r.fixed);
      const gstRow=(rate,note,checked)=>{const h=have.get(rate);return `<label class="r196-option${h?' is-set':''}"><input type="checkbox" name="rate" value="${esc(rate)}"${h||checked?' checked':''}${h?' disabled':''}><span><b>${esc(rate)}%</b><small>${esc(note)}</small>${h?`<em>Set up · codes ${esc(h.codes.slice().sort().join(' and '))}</em>`:''}</span></label>`};
      const ownGst=own.map(r=>`<li class="r197-head" data-r198-label="gst_rate" data-code="${esc(r.ruleCode)}"><b>${esc(r.rate)}%</b>${s.canSetUp?`<input value="${esc(r.label)}" maxlength="120" aria-label="Heading of GST ${esc(r.rate)}%" data-r198-label-name><button type="button" class="srp-btn secondary" data-r198-rename>Rename</button>`:`<span>${esc(r.label)}</span>`}<small>Codes ${esc(r.codes.slice().sort().join(' and '))}</small></li>`).join('');
      const gstCard=`<section class="srp-card r196-setup" data-r198-card="gst"><h3><span class="r196-step${g.rates.length?' is-done':''}">1</span> GST rates</h3>
        ${g.gstin?'':`<p class="srp-notice warning" role="note">Your GSTIN is not saved yet, so GST cannot be charged. <button type="button" class="srp-link" data-r196-details>Add it in Company details</button></p>`}
        <form class="r196-form" data-r196-gst novalidate>
          <fieldset><legend>Standard rates</legend><div class="r196-options">${g.suggestions.map(x=>gstRow(x.rate,x.note,!g.rates.length&&x.checked)).join('')}</div></fieldset>
          ${own.length?`<fieldset><legend>Your own rates</legend><ul class="r198-own">${ownGst}</ul></fieldset>`:''}
          <fieldset><legend>Add a rate</legend><div class="r196-inline"><label>Rate <input name="other" inputmode="decimal" placeholder="e.g. 12" aria-label="Another GST rate in percent" size="6"> %</label><label>Heading <input name="otherLabel" maxlength="120" placeholder="e.g. GST 12% (works contracts)" aria-label="Heading of the new GST rate"></label></div></fieldset>
          <fieldset><legend>GSTR-1</legend><label class="r196-option"><input type="checkbox" name="b2cl"${g.b2clRupees===null?' checked':' checked disabled'}><span><b>B2C (large) invoice limit</b><small>Invoices to unregistered buyers in another state above this amount are listed one by one in GSTR-1.</small></span></label>
            <label class="r196-inline">Limit ₹ <input name="b2clRupees" inputmode="numeric" value="${esc(String(g.b2clRupees??g.b2clSuggestedRupees))}" size="10"${g.b2clRupees===null?'':' disabled'} aria-label="B2C large invoice limit in rupees"></label></fieldset>
          ${uiBlocksOn()?uiField("From ",`<input type="date" name="effectiveFrom" value="${esc(g.effectiveFrom)}" required>`,"r196-inline"):`<label class="r196-inline">From <input type="date" name="effectiveFrom" value="${esc(g.effectiveFrom)}" required></label>`}
          <label class="r196-confirm"><input type="checkbox" name="confirmed"> I have checked these rates apply to the goods and services I sell and buy.</label>
          <p class="srp-note" data-r196-error role="alert" hidden></p>
          <div class="srp-actions"><button class="srp-btn" type="submit"${s.canSetUp?'':' disabled'}>Create GST codes</button></div>
        </form>
        <p class="srp-note">Your company is in <b>${esc(g.stateName)}</b>. Sales within ${esc(g.stateName)} use CGST + SGST; sales to other states use IGST.</p></section>`;
      // 2 and 3. TDS and TCS sections.
      const secCard=(kind,n)=>{const d=s[kind],set=new Map(d.sections.map(x=>[x.code,x])),sug=kind==='tds'?s.tds.suggestions:[];
        const fixedRows=sug.map(x=>{const h=set.get(x.code);return {code:x.code,label:x.label,rate:h?h.ratePercent:x.rate,single:h?h.singleRupees:x.single,yearly:h?h.yearlyRupees:x.yearly,checked:!!h||(!d.sections.length&&x.checked),set:h,fixed:true}});
        const ownRows=d.sections.filter(x=>!x.fixed).map(x=>({code:x.code,label:x.label,rate:x.ratePercent,single:x.singleRupees,yearly:x.yearlyRupees,checked:true,set:x,fixed:false}));
        const row=r=>`<tr data-r198-row data-code="${esc(r.code)}"${r.set?' class="is-set"':''}>
            <td><input type="checkbox" data-f="use"${r.checked?' checked':''}${r.set?' disabled':''} aria-label="Use section ${esc(r.code)}"></td>
            <td><b>${esc(r.code)}</b>${r.set?`<em>${r.set.status==='active'?'Set up':'Draft'} from ${esc(date(r.set.effectiveFrom))}${r.set.noPanPercent?` · no PAN ${esc(r.set.noPanPercent)}%`:''}</em>`:''}</td>
            <td>${r.fixed?esc(r.label):s.canSetUp?`<span class="r198-label" data-r198-label="${kind}_section" data-code="${esc(r.code)}"><input value="${esc(r.label)}" maxlength="120" aria-label="Heading of ${esc(r.code)}" data-r198-label-name><button type="button" class="srp-btn secondary" data-r198-rename>Rename</button></span>`:esc(r.label)}</td>
            <td><input data-f="rate" value="${esc(r.rate)}" inputmode="decimal" size="4" aria-label="${esc(r.code)} rate in percent"> %</td>
            <td><input data-f="single" value="${esc(inr(r.single))}" inputmode="numeric" size="8" placeholder="—" aria-label="${esc(r.code)}: TDS when one invoice is above, in rupees"></td>
            <td><input data-f="yearly" value="${esc(inr(r.yearly))}" inputmode="numeric" size="9" placeholder="—" aria-label="${esc(r.code)}: TDS when the year is above, in rupees"></td>
</tr>`;
        const newRows=Array.from({length:st.adding[kind]},(_,i)=>`<tr data-r198-row data-new="${i}"><td><input type="checkbox" data-f="use" checked aria-label="Use the new section"></td>
            <td><input data-f="code" size="9" maxlength="30" placeholder="e.g. ${kind==='tds'?'194A':'206C(1)'}" aria-label="New section code"></td><td><input data-f="label" maxlength="120" placeholder="${kind==='tds'?'e.g. Interest other than bank':'e.g. Sale of scrap'}" aria-label="Heading of the new section"></td>
            <td><input data-f="rate" inputmode="decimal" size="4" aria-label="New section rate in percent"> %</td><td><input data-f="single" inputmode="numeric" size="8" placeholder="—" aria-label="New section: one invoice above, in rupees"></td><td><input data-f="yearly" inputmode="numeric" size="9" placeholder="—" aria-label="New section: the year above, in rupees"></td></tr>`).join('');
        const any=fixedRows.length||ownRows.length||st.adding[kind];
        return `<section class="srp-card r196-setup" data-r198-card="${kind}"><h3><span class="r196-step${d.sections.length?' is-done':''}">${n}</span> ${kind==='tds'?'TDS sections <small>(deducted from vendor invoices)</small>':'TCS sections <small>(collected on sales)</small>'}</h3>
          ${kind==='tcs'?'<p class="srp-note">Most businesses do not collect TCS (TCS on sale of goods, 206C(1H), ended on 31 March 2025). Add a section only if it applies to you.</p>':'<p class="srp-note">Tegh deducts TDS when one invoice, or the vendor\'s total for the financial year, is above the limit. Leave a limit empty if it does not apply.</p>'}
          <form class="r196-form" data-r198-sections="${kind}" novalidate>
          ${any?`<div class="srp-table-wrap"><table class="srp-table r198-sections" data-no-select-bar><thead><tr><th>Use</th><th>Section</th><th>Heading</th><th>Rate</th><th>One invoice above ₹</th><th>Year above ₹</th></tr></thead><tbody>${fixedRows.map(row).join('')}${ownRows.map(row).join('')}${newRows}</tbody></table></div>`:''}
          <div class="srp-actions"><button type="button" class="srp-btn secondary" data-r198-add="${kind}"${s.canSetUp?'':' disabled'}>+ Add section</button></div>
          ${any?`${kind==='tds'?`<label class="r196-option"><input type="checkbox" name="noPan" checked><span><b>Vendors without a PAN</b><small>Deduct <input name="noPanPercent" value="${esc(s.tds.noPanPercent)}" size="4" inputmode="decimal" aria-label="Rate for vendors without a PAN"> % instead (section 206AA).</small></span></label>`:''}
          <label class="r196-inline">From <input type="date" name="effectiveFrom" value="${esc(s.effectiveFrom)}" required><small>To change a rate or limit that is set up, choose a later date.</small></label>
          <label class="r196-confirm"><input type="checkbox" name="confirmed"> I have checked these rates and limits apply to my company.</label>
          <p class="srp-note" data-r198-error role="alert" hidden></p>
          <div class="srp-actions"><button class="srp-btn" type="submit"${s.canSetUp?'':' disabled'}>Save ${kind.toUpperCase()} sections</button></div>`:''}
          </form></section>`};
      // 4 and 5. Who or what each applies to.
      const secLabel=(kind,code)=>{const x=s[kind].sections.find(y=>y.code===code);return code?`${code}${x?' · '+x.label:''}`:'—'};
      const gstLabel=code=>{const x=g.rates.find(r=>r.ruleCode===code);return code?(x?x.label:code):'—'};
      const filterBox=(k,n)=>n>12?`<label class="r198-filter">Find <input type="search" value="${esc(st.filter[k])}" data-r198-filter="${k}" aria-label="Find by name"></label>`:'';
      const match=(k,name)=>!st.filter[k]||name.toLowerCase().includes(st.filter[k].toLowerCase());
      const partyTable=(entity,list,kind)=>{const opts=sel=>`<option value="">None</option>${s[kind].sections.map(x=>`<option value="${esc(x.code)}"${x.code===sel?' selected':''}>${esc(x.code+' · '+x.label)}</option>`).join('')}`;
        if(!list.length)return `<p class="srp-note">No ${entity==='vendor'?'vendors':'customers'} yet. Add them under ${entity==='vendor'?'Payables › Create Vendor':'Receivables › Customers'}; they then appear here.</p>`;
        return `${filterBox(entity,list.length)}<div class="srp-table-wrap"><table class="srp-table r198-parties" data-r198-parties="${entity}"><thead><tr><th>Name</th><th>PAN</th><th>${kind.toUpperCase()} section</th><th>From</th><th></th></tr></thead><tbody>${list.filter(p=>match(entity,p.name)).map(p=>st.editing===entity+':'+p.id
          ?`<tr data-r198-party="${esc(p.id)}" class="is-editing"><td>${esc(p.name)}</td><td><input data-f="pan" value="${esc(p.pan)}" maxlength="10" size="11" autocapitalize="characters" placeholder="ABCDE1234F" aria-label="PAN of ${esc(p.name)}"></td><td><select data-f="section" aria-label="${kind.toUpperCase()} section of ${esc(p.name)}">${opts(p.section)}</select></td><td><input type="date" data-f="from" value="${esc(p.effectiveFrom?s.today:s.effectiveFrom)}" aria-label="From"></td><td><div class="r198-act"><button type="button" class="srp-btn" data-r198-save>Save</button><button type="button" class="srp-btn secondary" data-r198-cancel>Cancel</button></div></td></tr>`
          :`<tr data-r198-party="${esc(p.id)}"><td>${esc(p.name)}</td><td>${esc(p.pan||'—')}</td><td>${esc(secLabel(kind,p.section))}</td><td>${p.effectiveFrom?esc(date(p.effectiveFrom)):'—'}</td><td><button type="button" class="srp-btn secondary" data-r198-edit="${esc(entity+':'+p.id)}"${s.canManage?'':' disabled'}>Edit</button></td></tr>`).join('')}</tbody></table></div>`};
      const itemTable=()=>{if(!s.items.length)return '<p class="srp-note">No products or services yet. Add them under Payables › Products and Services; they then appear here.</p>';
        const opts=sel=>`<option value="">None</option>${g.rates.map(r=>`<option value="${esc(r.ruleCode)}"${r.ruleCode===sel?' selected':''}>${esc(r.label)}</option>`).join('')}`;
        return `${filterBox('item',s.items.length)}<div class="srp-table-wrap"><table class="srp-table r198-items"><thead><tr><th>Name</th><th>HSN / SAC</th><th>GST rate</th><th>From</th><th></th></tr></thead><tbody>${s.items.filter(p=>match('item',p.name)).map(p=>st.editing==='item:'+p.id
          ?`<tr data-r198-item="${esc(p.id)}" class="is-editing"><td>${esc(p.name)}</td><td><input data-f="hsn" value="${esc(p.hsnSac)}" maxlength="8" size="9" inputmode="numeric" placeholder="${p.kind==='service'?'e.g. 998314':'e.g. 8471'}" aria-label="HSN or SAC of ${esc(p.name)}"></td><td><select data-f="gst" aria-label="GST rate of ${esc(p.name)}">${opts(p.gstRate)}</select></td><td><input type="date" data-f="from" value="${esc(p.effectiveFrom?s.today:s.effectiveFrom)}" aria-label="From"></td><td><div class="r198-act"><button type="button" class="srp-btn" data-r198-save>Save</button><button type="button" class="srp-btn secondary" data-r198-cancel>Cancel</button></div></td></tr>`
          :`<tr data-r198-item="${esc(p.id)}"><td>${esc(p.name)}</td><td>${esc(p.hsnSac||'—')}</td><td>${esc(gstLabel(p.gstRate))}</td><td>${p.effectiveFrom?esc(date(p.effectiveFrom)):'—'}</td><td><button type="button" class="srp-btn secondary" data-r198-edit="${esc('item:'+p.id)}"${s.canManage?'':' disabled'}>Edit</button></td></tr>`).join('')}</tbody></table></div>`};
      body.innerHTML=`${s.canSetUp?'':'<p class="srp-notice" role="note">Only the Company Owner or an Admin confirms GST rates and TDS sections, because they approve tax rates. You can still set the details of vendors, customers, products and services.</p>'}
        ${gstCard}${secCard('tds',2)}${secCard('tcs',3)}
        <section class="srp-card r196-setup" data-r198-card="parties"><h3><span class="r196-step${s.vendors.some(v=>v.section)?' is-done':''}">4</span> Vendors and customers</h3>
          <p class="srp-note">PAN and section for each. A change applies from the date you give; earlier invoices keep what applied then.</p>
          <h4>Vendors</h4>${partyTable('vendor',s.vendors,'tds')}
          ${s.tcs.sections.length?`<h4>Customers</h4>${partyTable('customer',s.customers,'tcs')}`:''}</section>
        <section class="srp-card r196-setup" data-r198-card="items"><h3><span class="r196-step${s.items.some(i=>i.gstRate)?' is-done':''}">5</span> Products and services</h3>
          <p class="srp-note">HSN (goods) or SAC (services) code and GST rate. A new invoice line for the item takes this rate; you can still change it on the line.</p>${itemTable()}
          <details class="r196-more"><summary>More options</summary><p>Cess, reverse charge, ITC classes, lower-deduction certificates and every other India detail are in India Masters.</p><button type="button" class="srp-btn secondary" data-r196-masters>Open India Masters</button></details></section>`;
      window.scrollTo(0,keep);
      $('[data-r196-details]',body)?.addEventListener('click',()=>openCompanyDetails());$('[data-r196-masters]',body).onclick=()=>openIndiaMasters('rules');
      // GST form.
      const f=$('[data-r196-gst]',body),err=$('[data-r196-error]',f);
      f.onsubmit=async e=>{e.preventDefault();err.hidden=true;
        const rates=$$('input[name=rate]:checked:not(:disabled)',f).map(i=>i.value);const other=String(f.other.value||'').trim().replace('%','');if(other)rates.push({rate:other,label:f.otherLabel.value.trim()});
        const b2cl=f.b2cl.checked&&!f.b2cl.disabled?r196Rupees(f.b2clRupees.value):'';
        if(!rates.length&&!b2cl){err.textContent='Tick a rate that is not set up yet, or add a rate.';err.hidden=false;return}
        if(!f.confirmed.checked){err.textContent='Tick "I have checked these rates" to confirm them.';err.hidden=false;return}
        const button=f.querySelector('button[type=submit]');button.disabled=true;
        try{const r=await api('india/setup/gst',{method:'POST',json:{rates:rates.length?rates:g.rates.slice(0,1).map(x=>x.rate),effectiveFrom:f.effectiveFrom.value,b2clRupees:b2cl,confirmed:true}});
          invalidateWorkspaceState();toast('GST codes ready',r.rates.map(x=>`${x.rate}%: ${x.codes.join(' and ')}`).join(' · '),'success');await draw()}
        catch(error){err.textContent=userFacingError(error);err.hidden=false;button.disabled=false}};
      // Headings of your own rates and sections.
      $$('[data-r198-rename]',body).forEach(b=>b.onclick=async()=>{const box=b.closest('[data-r198-label]');const card=b.closest('.srp-card');const out=$('[data-r198-error],[data-r196-error]',card);
        try{await api('india/setup/tax-label',{method:'POST',json:{category:box.dataset.r198Label,code:box.dataset.code,label:$('[data-r198-label-name]',box).value}});toast('Heading saved','','success');await draw()}
        catch(error){if(out){out.textContent=userFacingError(error);out.hidden=false}else toast('Not saved',userFacingError(error),'error')}});
      // Sections.
      $$('[data-r198-add]',body).forEach(b=>b.onclick=()=>{st.adding[b.dataset.r198Add]++;draw().then(()=>$(`[data-r198-sections="${b.dataset.r198Add}"] tr[data-new] [data-f=code]`,body)?.focus())});
      $$('[data-r198-sections]',body).forEach(sf=>sf.onsubmit=async e=>{e.preventDefault();const kind=sf.dataset.r198Sections,out=$('[data-r198-error]',sf);out.hidden=true;
        const rows=$$('tr[data-r198-row]',sf).filter(tr=>$('[data-f=use]',tr).checked).map(tr=>({code:tr.dataset.code||$('[data-f=code]',tr).value,label:$('[data-f=label]',tr)?.value||'',ratePercent:$('[data-f=rate]',tr).value.trim(),singleRupees:r196Rupees($('[data-f=single]',tr).value),yearlyRupees:r196Rupees($('[data-f=yearly]',tr).value)}));
        if(!rows.length){out.textContent='Tick at least one section.';out.hidden=false;return}
        if(rows.some(r=>!r.code.trim()||r.ratePercent==='')){out.textContent='Each ticked section needs a code and a rate.';out.hidden=false;return}
        if(!sf.confirmed.checked){out.textContent='Tick "I have checked these rates and limits" to confirm them.';out.hidden=false;return}
        const button=sf.querySelector('button[type=submit]');button.disabled=true;
        try{const r=await api('india/setup/sections',{method:'POST',json:{kind,rows,effectiveFrom:sf.effectiveFrom.value,confirmed:true,noPanPercent:sf.noPan?.checked?sf.noPanPercent.value:''}});
          st.adding[kind]=0;invalidateWorkspaceState();const changed=r.sections.filter(x=>x.rule.status!=='unchanged').length;
          toast(`${kind.toUpperCase()} sections saved`,changed?`${changed} section${changed===1?'':'s'} saved and approved. Now give each ${kind==='tds'?'vendor':'customer'} its section.`:'Nothing changed.','success');await draw()}
        catch(error){out.textContent=userFacingError(error);out.hidden=false;button.disabled=false}});
      // Vendors, customers, products and services.
      $$('[data-r198-edit]',body).forEach(b=>b.onclick=()=>{st.editing=b.dataset.r198Edit;draw().then(()=>$('tr.is-editing input',body)?.focus())});
      $$('[data-r198-cancel]',body).forEach(b=>b.onclick=()=>{st.editing=null;draw()});
      $$('[data-r198-save]',body).forEach(b=>b.onclick=async()=>{const tr=b.closest('tr');b.disabled=true;
        try{if(tr.dataset.r198Party!==undefined){const entity=tr.closest('[data-r198-parties]').dataset.r198Parties;await api('india/setup/party',{method:'POST',json:{entity,id:tr.dataset.r198Party,pan:$('[data-f=pan]',tr).value.trim().toUpperCase(),section:$('[data-f=section]',tr).value,effectiveFrom:$('[data-f=from]',tr).value}})}
          else await api('india/setup/item',{method:'POST',json:{id:tr.dataset.r198Item,hsnSac:$('[data-f=hsn]',tr).value.trim(),gstRate:$('[data-f=gst]',tr).value,effectiveFrom:$('[data-f=from]',tr).value}});
          st.editing=null;toast('Saved','','success');await draw()}
        catch(error){b.disabled=false;toast('Not saved',userFacingError(error),'error')}});
      $$('[data-r198-filter]',body).forEach(i=>i.oninput=()=>{st.filter[i.dataset.r198Filter]=i.value;clearTimeout(i._t);i._t=setTimeout(()=>draw().then(()=>{const n=$(`[data-r198-filter="${i.dataset.r198Filter}"]`,body);if(n){n.focus();n.setSelectionRange(n.value.length,n.value.length)}}),250)});
    };
    await draw();
    if(focus&&focus!=='gst')$(`[data-r198-card="${focus}"]`,body)?.scrollIntoView({block:'start'});
  },{module:'My account'})}
  function openIndiaPayrollSetup(){if(!indiaEdition()){toast('Not available','Payroll set-up is available only in India companies.','error');return}showPage('india-payroll-setup','Payroll Set-up','Set your pay heads once, then each employee\'s pay. Tegh works out every head in each monthly pay run.',async body=>{
    // R197: pay heads (fixed and your own) and each employee's pay as amounts (monthly, annual, semi-monthly, bi-weekly) or
    // percentages of Basic Pay, Dearness Pay, Dearness Allowance or gross pay, with a live monthly preview.
    const st={editing:null,changeRules:false,adding:null};
    const inr=v=>Number(v||0).toLocaleString('en-IN'),m=c=>money(Number(c||0),'INR');
    const BASIS={monthly:'Monthly',annual:'Annual',semi_monthly:'Semi-monthly',bi_weekly:'Bi-weekly'};
    const draw=async()=>{
      body.innerHTML='<section class="srp-card r196-setup"><p class="srp-note">Loading…</p></section>';
      let s;try{s=await api('india/setup/payroll',{noCache:true})}catch(error){body.innerHTML=`<section class="srp-card"><p class="srp-note" role="alert">${esc(userFacingError(error))}</p></section>`;return}
      const sg=s.suggestions,epf=s.epf.employee,epfEr=s.epf.employer,esic=s.esic.employee,esicEr=s.esic.employer,pt=s.pt;
      const summary=[epf?`EPF: employee ${esc(epf.ratePercent)}% and employer ${esc(epfEr?.ratePercent??'')}%, on wages up to ₹${esc(inr(epf.limitRupees))}`:'',esic?`ESIC: employee ${esc(esic.ratePercent)}% and employer ${esc(esicEr?.ratePercent??'')}% of gross, when gross is ₹${esc(inr(esic.limitRupees))} or less`:'',pt?`Professional Tax: ₹${esc(inr(pt.amountRupees))} a month`:''].filter(Boolean);
      const rulesForm=`<form class="r196-form" data-r196-payroll novalidate>
          <fieldset><legend>Statutory deductions that apply</legend>
            <label class="r196-option"><input type="checkbox" name="epf"${epf||!s.done?' checked':''}><span><b>EPF (Provident Fund)</b><small>Employee <input name="epfEe" value="${esc(epf?.ratePercent??sg.epf.employeePercent)}" size="4" inputmode="decimal" aria-label="EPF employee percent">% and employer <input name="epfEr" value="${esc(epfEr?.ratePercent??sg.epf.employerPercent)}" size="4" inputmode="decimal" aria-label="EPF employer percent">% of PF wages, counting wages up to ₹<input name="epfCap" value="${esc(String(epf?.limitRupees??sg.epf.ceilingRupees))}" size="7" inputmode="numeric" aria-label="EPF wage ceiling in rupees"></small></span></label>
            <label class="r196-option"><input type="checkbox" name="esic"${esic||!s.done?' checked':''}><span><b>ESIC (State Insurance)</b><small>Employee <input name="esicEe" value="${esc(esic?.ratePercent??sg.esic.employeePercent)}" size="4" inputmode="decimal" aria-label="ESIC employee percent">% and employer <input name="esicEr" value="${esc(esicEr?.ratePercent??sg.esic.employerPercent)}" size="4" inputmode="decimal" aria-label="ESIC employer percent">% of gross pay, only when gross is ₹<input name="esicLimit" value="${esc(String(esic?.limitRupees??sg.esic.limitRupees))}" size="7" inputmode="numeric" aria-label="ESIC wage limit in rupees"> or less</small></span></label>
            <label class="r196-option"><input type="checkbox" name="pt"${pt?' checked':''}><span><b>Professional Tax (${esc(s.stateName)})</b><small>₹<input name="ptAmount" value="${esc(String(pt?.amountRupees??sg.pt.amountRupees))}" size="6" inputmode="numeric" aria-label="Professional Tax per month in rupees"> a month for each employee it applies to. Check your state's slab.</small></span></label>
          </fieldset>
          ${uiBlocksOn()?uiField("From ",`<input type="date" name="effectiveFrom" value="${esc(s.effectiveFrom)}" required>`,"r196-inline"):`<label class="r196-inline">From <input type="date" name="effectiveFrom" value="${esc(s.effectiveFrom)}" required></label>`}
          <label class="r196-confirm"><input type="checkbox" name="confirmed"> I have checked these rates and limits apply to my company.</label>
          <p class="srp-note" data-r196-error role="alert" hidden></p>
          <div class="srp-actions"><button class="srp-btn" type="submit"${s.canSetUp?'':' disabled'}>Save</button>${s.done?'<button class="srp-btn secondary" type="button" data-r196-cancel-rules>Cancel</button>':''}</div>
          ${s.canSetUp?'':'<p class="srp-note">Only the Company Owner or an Admin sets these, because they approve EPF, ESIC and Professional Tax rates.</p>'}
        </form>`;
      const heads=s.heads||[],earn=heads.filter(h=>['earning','reimbursement'].includes(h.kind)),ded=heads.filter(h=>h.kind==='deduction'),emp=heads.filter(h=>h.kind==='employer_contribution');
      const statKey=h=>({'EPF-EE':'epf','ESIC-EE':'esic'})[h.rule]||(String(h.rule||'').startsWith('PT-')?'pt':'');
      const headRow=h=>`<li class="r197-head" data-r197-head="${esc(h.id)}">${h.editable?`<input value="${esc(h.name)}" aria-label="Heading of ${esc(h.name)}" maxlength="80" data-r197-head-name><button type="button" class="srp-btn secondary" data-r197-rename="${esc(h.id)}">Rename</button><button type="button" class="srp-btn secondary" data-r197-remove="${esc(h.id)}">Remove</button>`:`<span>${esc(h.name)}</span><small>${h.calculation==='rule'?'Statutory':h.key?'Standard':'From India Masters'}</small>`}</li>`;
      const addRow=kind=>st.adding===kind?`<li class="r197-head r197-head-new"><input placeholder="${kind==='earning'?'e.g. House Rent Allowance':'e.g. Canteen'}" aria-label="New ${kind==='earning'?'allowance':'deduction'} heading" maxlength="80" data-r197-new-name><button type="button" class="srp-btn" data-r197-add-save="${kind}">Add</button><button type="button" class="srp-btn secondary" data-r197-add-cancel>Cancel</button></li>`:'';
      const headsCard=`<section class="srp-card r196-setup"><h3><span class="r196-step${heads.length?' is-done':''}">2</span> Pay heads</h3>
          <div class="r197-heads"><div><h4>Earnings <small>(make up gross pay)</small></h4><ul>${earn.map(headRow).join('')}${addRow('earning')}</ul>${st.adding==='earning'?'':'<button type="button" class="srp-btn secondary" data-r197-add="earning"'+(s.canManage?'':' disabled')+'>+ Add allowance</button>'}</div>
            <div><h4>Deductions</h4><ul>${ded.map(headRow).join('')}${addRow('deduction')}</ul>${st.adding==='deduction'?'':'<button type="button" class="srp-btn secondary" data-r197-add="deduction"'+(s.canManage?'':' disabled')+'>+ Add deduction</button>'}</div></div>
          ${emp.length?`<p class="srp-note">Paid by the company, not deducted: ${esc(emp.map(h=>h.name).join(', '))}.</p>`:''}<p class="srp-note" data-r197-head-error role="alert" hidden></p></section>`;
      // Employee pay table.
      const ofOpts=(h,sel,wages)=>{const opts=s.of.filter(o=>wages?['basic','basic_da','basic_dp_da'].includes(o.key):(o.key!=='gross'||!['earning','reimbursement'].includes(h.kind)));return opts.map(o=>`<option value="${esc(o.key)}"${o.key===sel?' selected':''}>${esc(o.label)}</option>`).join('')};
      const modes=h=>[...(h.calculation==='rule'?[['rule','As per rule']]:[]),...(h.calculation==='entered'?[['entered','Enter each month']]:[]),...(h.calculation==='percent'?[['default','As set in India Masters']]:[]),['amount','Amount'],['percent','% of']];
      const ed=st.editing,isNew=ed==='new',e=isNew?{name:'',dateOfJoining:todayIso(),pan:'',epf:!!epf,esic:!!esic,pt:!!pt,rows:[]}:s.employees.find(x=>x.id===ed);
      const rowFor=(h,rows)=>{const r=rows.find(x=>x.componentId===h.id);if(r)return r;const d=modes(h)[0][0];return{componentId:h.id,mode:d,basis:'monthly',of:h.rule==='EPF-EE'?'basic_da':(h.key==='basic'?'':'basic')}};
      const payRow=(h,r)=>{const sk=statKey(h),hide=sk&&!e[sk];return `<div class="r197-row" data-r197-row="${esc(h.id)}" data-kind="${esc(h.kind)}"${hide?' hidden':''}${sk?` data-stat="${sk}"`:''}>
          <span class="r197-name">${esc(h.name)}</span>
          <select data-f="mode" aria-label="How ${esc(h.name)} is worked out">${modes(h).map(([v,l])=>`<option value="${v}"${v===r.mode?' selected':''}>${l}</option>`).join('')}</select>
          <input data-f="value" inputmode="decimal" aria-label="${esc(h.name)} amount or percent" value="${esc(r.mode==='percent'?(r.percent||''):(r.amount||''))}" placeholder="${r.mode==='percent'?'%':'₹'}">
          <select data-f="basis" aria-label="${esc(h.name)} amount is">${Object.entries(BASIS).map(([v,l])=>`<option value="${v}"${v===(r.basis||'monthly')?' selected':''}>${l}</option>`).join('')}</select>
          <select data-f="of" aria-label="${esc(h.name)} is a percentage of">${ofOpts(h,r.of||(h.rule==='EPF-EE'?'basic_da':'basic'),r.mode==='rule'&&h.rule==='EPF-EE')}</select>
          <output data-r197-amount>—</output></div>`};
      const empForm=e?`<form class="r196-form r196-employee r197-employee" data-r196-employee novalidate><h3>${isNew?'Add employee':'Edit '+esc(e.name)}</h3>
          <div class="r196-grid">${uiBlocksOn()?uiField("Name",`<input name="name" value="${esc(e.name)}" required autocomplete="off">`):`<label>Name<input name="name" value="${esc(e.name)}" required autocomplete="off"></label>`}${uiBlocksOn()?uiField("Date of joining",`<input type="date" name="dateOfJoining" value="${esc(e.dateOfJoining)}" required>`):`<label>Date of joining<input type="date" name="dateOfJoining" value="${esc(e.dateOfJoining)}" required></label>`}${isNew?'':`<label>Date of leaving <small>(if left)</small><input type="date" name="dateOfLeaving" value="${esc(e.dateOfLeaving||'')}"></label>`}<label>PAN <small>(optional)</small><input name="pan" value="${esc(e.pan||'')}" maxlength="10" autocapitalize="characters" placeholder="ABCDE1234F"></label><label>Pay from<input type="date" name="salaryFrom" value="${esc(isNew?e.dateOfJoining:todayIso().slice(0,8)+'01')}"></label></div>
          <div class="r196-checks">${epf?`<label><input type="checkbox" name="epf"${e.epf?' checked':''}> EPF</label>`:''}${esic?`<label><input type="checkbox" name="esic"${e.esic?' checked':''}> ESIC</label>`:''}${pt?`<label><input type="checkbox" name="pt"${e.pt?' checked':''}> Professional Tax</label>`:''}
            ${s.employees.length?`<label class="r197-copy">Copy pay from <select name="copyFrom"><option value="">—</option>${s.employees.filter(x=>x.id!==ed).map(x=>`<option value="${esc(x.id)}">${esc(x.employeeCode+' · '+x.name)}</option>`).join('')}</select></label>`:''}</div>
          <p class="srp-note">Enter an amount (monthly, annual, semi-monthly or bi-weekly) or a percentage. Leave a head empty if it does not apply. A change applies to the whole month it falls in.</p>
          <div class="r197-table" data-r197-table><div class="r197-row r197-th"><span>Pay head</span><span>How</span><span>Amount or %</span><span>Per / of</span><span>Monthly</span></div>
            <h4>Earnings</h4>${earn.map(h=>payRow(h,rowFor(h,e.rows))).join('')}<div class="r197-total"><span>Gross pay</span><output data-r197-gross>—</output></div>
            <h4>Deductions</h4>${ded.map(h=>payRow(h,rowFor(h,e.rows))).join('')}<div class="r197-total"><span>Total deductions</span><output data-r197-ded>—</output></div>
            <div class="r197-total r197-net"><span>Net pay</span><output data-r197-net>—</output></div><p class="srp-note" data-r197-er></p></div>
          <p class="srp-note" data-r196-emp-error role="alert" hidden></p>
          <div class="srp-actions"><button class="srp-btn" type="submit">${isNew?'Add employee':'Save'}</button><button class="srp-btn secondary" type="button" data-r196-cancel>Cancel</button></div></form>`:'';
      const list=s.employees.length?`<div class="srp-table-wrap"><table class="srp-table r196-employees"><thead><tr><th>Code</th><th>Name</th><th>Joined</th><th>Pay from</th><th class="num">Gross</th><th class="num">Deductions</th><th class="num">Net (a month)</th><th></th></tr></thead><tbody>${s.employees.map(x=>`<tr><td>${esc(x.employeeCode)}</td><td>${esc(x.name)}${x.dateOfLeaving?` <small>(left ${esc(date(x.dateOfLeaving))})</small>`:''}</td><td>${esc(date(x.dateOfJoining))}</td><td>${esc(x.salaryFrom?date(x.salaryFrom):'—')}</td><td class="num">${x.month?esc(m(x.month.grossCents)):'—'}</td><td class="num">${x.month?esc(m(x.month.deductionsCents)):'—'}</td><td class="num">${x.month?esc(m(x.month.netCents)):(x.problem?'<span class="srp-status warning">Check pay</span>':'—')}</td><td><button type="button" class="srp-btn secondary" data-r196-edit="${esc(x.id)}"${s.canManage?'':' disabled'}>Edit</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="srp-note">No employees yet.</p>';
      body.innerHTML=`<section class="srp-card r196-setup"><h3><span class="r196-step${s.done?' is-done':''}">1</span> Statutory deductions</h3>
          ${s.done&&!st.changeRules?`<ul class="r196-summary">${summary.length?summary.map(x=>`<li>${x}</li>`).join(''):'<li>No EPF, ESIC or Professional Tax.</li>'}</ul><div class="srp-actions"><button class="srp-btn secondary" type="button" data-r196-change-rules${s.canSetUp?'':' disabled'}>Change</button></div>`:rulesForm}</section>
        ${s.done?headsCard:''}
        <section class="srp-card r196-setup"><h3><span class="r196-step${s.employees.length?' is-done':''}">3</span> Employees</h3>
          ${!s.done?'<p class="srp-note">Save step 1 first.</p>':`${list}${empForm||`<div class="srp-actions"><button class="srp-btn${s.employees.length?' secondary':''}" type="button" data-r196-add${s.canManage?'':' disabled'}>Add employee</button></div>`}`}</section>
        <section class="srp-card r196-setup"><h3><span class="r196-step">4</span> Pay</h3><p class="srp-note">Each month, open Pay Runs, choose the month and calculate. Enter Income tax (TDS) and unpaid days there.</p>
          <div class="srp-actions"><button class="srp-btn${s.employees.length?'':' secondary'}" type="button" data-r196-runs${s.employees.length?'':' disabled'}>Open Pay Runs</button><button class="srp-btn secondary" type="button" data-r196-masters>More options (India Masters)</button></div></section>`;
      $('[data-r196-runs]',body).onclick=()=>openIndiaPayroll('runs');$('[data-r196-masters]',body).onclick=()=>openIndiaMasters('records');
      $('[data-r196-change-rules]',body)?.addEventListener('click',()=>{st.changeRules=true;draw()});$('[data-r196-cancel-rules]',body)?.addEventListener('click',()=>{st.changeRules=false;draw()});
      $('[data-r196-add]',body)?.addEventListener('click',()=>{st.editing='new';draw()});$$('[data-r196-edit]',body).forEach(b=>b.onclick=()=>{st.editing=b.dataset.r196Edit;draw()});
      // Pay heads.
      const headErr=$('[data-r197-head-error]',body),headCall=async(route,payload)=>{headErr&&(headErr.hidden=true);try{await api(route,{method:'POST',json:payload});st.adding=null;await draw()}catch(error){if(headErr){headErr.textContent=userFacingError(error);headErr.hidden=false}}};
      $$('[data-r197-add]',body).forEach(b=>b.onclick=()=>{st.adding=b.dataset.r197Add;draw().then(()=>$('[data-r197-new-name]',body)?.focus())});
      $('[data-r197-add-cancel]',body)?.addEventListener('click',()=>{st.adding=null;draw()});
      $$('[data-r197-add-save]',body).forEach(b=>b.onclick=()=>headCall('india/setup/head',{name:$('[data-r197-new-name]',body).value,kind:b.dataset.r197AddSave}));
      $('[data-r197-new-name]',body)?.addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();$('[data-r197-add-save]',body).click()}});
      $$('[data-r197-rename]',body).forEach(b=>b.onclick=()=>headCall('india/setup/head',{id:b.dataset.r197Rename,name:b.closest('[data-r197-head]').querySelector('[data-r197-head-name]').value}));
      $$('[data-r197-remove]',body).forEach(b=>b.onclick=()=>headCall('india/setup/head-remove',{id:b.dataset.r197Remove}));
      // Statutory form.
      const rf=$('[data-r196-payroll]',body);
      if(rf){const err=$('[data-r196-error]',rf);rf.onsubmit=async ev=>{ev.preventDefault();err.hidden=true;
        if(!rf.confirmed.checked){err.textContent='Tick "I have checked these rates and limits" to confirm them.';err.hidden=false;return}
        const button=rf.querySelector('button[type=submit]');button.disabled=true;
        try{const r=await api('india/setup/payroll',{method:'POST',json:{effectiveFrom:rf.effectiveFrom.value,confirmed:true,
            epf:{on:rf.epf.checked,employeePercent:rf.epfEe.value,employerPercent:rf.epfEr.value,ceilingRupees:r196Rupees(rf.epfCap.value)},esic:{on:rf.esic.checked,employeePercent:rf.esicEe.value,employerPercent:rf.esicEr.value,limitRupees:r196Rupees(rf.esicLimit.value)},pt:{on:rf.pt.checked,amountRupees:r196Rupees(rf.ptAmount.value)}}});
          st.changeRules=false;invalidateWorkspaceState();toast('Payroll set up',r.employeesUpdated?`${r.employeesUpdated} employee${r.employeesUpdated===1?'':'s'} updated with the new deductions.`:'Now check the pay heads and add your employees.','success');await draw()}
        catch(error){err.textContent=userFacingError(error);err.hidden=false;button.disabled=false}}}
      // Employee form.
      const ef=$('[data-r196-employee]',body);
      if(ef){
        const err=$('[data-r196-emp-error]',ef),flags=()=>({epf:!!ef.epf?.checked,esic:!!ef.esic?.checked,pt:!!ef.pt?.checked});
        // A new employee is paid from the joining date unless Pay from is changed.
        if(isNew){let own=false;ef.salaryFrom.addEventListener('input',()=>{own=true});const follow=()=>{if(!own)ef.salaryFrom.value=ef.dateOfJoining.value};ef.dateOfJoining.addEventListener('input',follow);ef.dateOfJoining.addEventListener('change',follow)}
        const syncRow=row=>{const mode=$('[data-f=mode]',row).value,h=heads.find(x=>x.id===row.dataset.r197Row),val=$('[data-f=value]',row),basis=$('[data-f=basis]',row),of=$('[data-f=of]',row);
          val.hidden=!['amount','percent'].includes(mode);basis.hidden=mode!=='amount';of.hidden=!(mode==='percent'||(mode==='rule'&&h.rule==='EPF-EE'));val.placeholder=mode==='percent'?'%':'₹';
          if(mode==='rule'&&h.rule==='EPF-EE'&&!['basic','basic_da','basic_dp_da'].includes(of.value))of.value='basic_da'};
        const rows=()=>$$('[data-r197-row]',ef).filter(r=>!r.hidden).map(r=>{const mode=$('[data-f=mode]',r).value,v=$('[data-f=value]',r).value.trim();return{componentId:r.dataset.r197Row,mode,amount:mode==='amount'?r196Rupees(v):'',basis:$('[data-f=basis]',r).value,percent:mode==='percent'?v.replace('%',''):'',of:(mode==='percent'||mode==='rule')&&!$('[data-f=of]',r).hidden?$('[data-f=of]',r).value:''}});
        let timer=0,seq=0;
        const pnote=$('[data-r197-er]',ef);
        const preview=()=>{clearTimeout(timer);timer=setTimeout(async()=>{const my=++seq;const out=$$('[data-r197-amount]',ef);
          // Nothing to work out until an earning has a value.
          if(!rows().some(r=>['earning','reimbursement'].includes(heads.find(h=>h.id===r.componentId)?.kind)&&(r.amount||r.percent))){out.forEach(o=>o.textContent='—');['gross','ded','net'].forEach(k=>$(`[data-r197-${k}]`,ef).textContent='—');pnote.textContent='';return}
          try{const r=await api('india/setup/preview',{method:'POST',json:{...flags(),salaryFrom:ef.salaryFrom.value,rows:rows()}});if(my!==seq)return;
            const by=new Map(r.components.map(c=>[c.componentId,c]));$$('[data-r197-row]',ef).forEach(row=>{const c=by.get(row.dataset.r197Row);$('[data-r197-amount]',row).textContent=c?m(c.amountCents):'—';$('[data-r197-amount]',row).title=c?.basis||''});
            $('[data-r197-gross]',ef).textContent=m(r.grossCents);$('[data-r197-ded]',ef).textContent=m(r.deductionsCents);$('[data-r197-net]',ef).textContent=m(r.netCents);
            const er=r.components.filter(c=>c.kind==='employer_contribution');pnote.textContent=er.length?'Paid by the company: '+er.map(c=>`${c.name} ${m(c.amountCents)}`).join(', ')+'.':''}
          catch(error){if(my!==seq)return;out.forEach(o=>o.textContent='—');['gross','ded','net'].forEach(k=>$(`[data-r197-${k}]`,ef).textContent='—');pnote.textContent='Preview: '+userFacingError(error)}},350)};
        $$('[data-r197-row]',ef).forEach(r=>{syncRow(r);$('[data-f=mode]',r).addEventListener('change',()=>{syncRow(r);preview()})});
        ef.addEventListener('input',ev=>{if(ev.target.closest('[data-r197-table]')||ev.target.name==='salaryFrom')preview()});
        ef.addEventListener('change',ev=>{const n=ev.target.name;if(['epf','esic','pt'].includes(n)){$$(`[data-stat="${n}"]`,ef).forEach(r=>r.hidden=!ev.target.checked);preview()}else if(ev.target.closest('[data-r197-table]'))preview()});
        ef.copyFrom?.addEventListener('change',()=>{const src=s.employees.find(x=>x.id===ef.copyFrom.value);if(!src)return;
          $$('[data-r197-row]',ef).forEach(row=>{const h=heads.find(x=>x.id===row.dataset.r197Row),r=rowFor(h,src.rows);$('[data-f=mode]',row).value=r.mode;$('[data-f=value]',row).value=r.mode==='percent'?(r.percent||''):(r.amount||'');$('[data-f=basis]',row).value=r.basis||'monthly';if(r.of)$('[data-f=of]',row).value=r.of;syncRow(row)});
          ['epf','esic','pt'].forEach(k=>{if(ef[k]){ef[k].checked=!!src[k];$$(`[data-stat="${k}"]`,ef).forEach(r=>r.hidden=!src[k])}});preview()});
        $('[data-r196-cancel]',ef).onclick=()=>{st.editing=null;draw()};ef.name.focus();preview();
        ef.onsubmit=async ev=>{ev.preventDefault();clearTimeout(timer);seq++;/* R226 V-55: no preview after Save */err.hidden=true;const button=ef.querySelector('button[type=submit]');button.disabled=true;
          try{await api('india/setup/employee',{method:'POST',json:{id:isNew?'':e.id,name:ef.name.value,dateOfJoining:ef.dateOfJoining.value,dateOfLeaving:ef.dateOfLeaving?.value||'',pan:ef.pan.value.trim().toUpperCase(),salaryFrom:ef.salaryFrom.value,...flags(),rows:rows()}});
            toast(isNew?'Employee added':'Employee saved',isNew?`${ef.name.value} is ready for the next pay run.`:'','success');st.editing=null;await draw()}
          catch(error){err.textContent=userFacingError(error);err.hidden=false;button.disabled=false}};
      }
    };
    await draw();
  },{module:'Payroll'})}
  // IN-5: India payroll (salary structures, pay runs, payslips, registers). India only.
  /* R220: one payroll for every country. Earnings make up gross pay, deductions take it to net pay, and employer
     contributions are a cost that does not change net pay.
     R222: each Payroll menu item is its own page (no tab strip). Payroll Set-up lists the employees with their pay basis
     (yearly salary or hourly rate), pay frequency and rate; Salary Structures holds the pay components (category,
     taxable or not, a fixed amount or a percentage of another component). Changes take effect on a date and the earlier
     versions are kept. A draft pay run is a grid where every amount and the hours can be overridden. */
