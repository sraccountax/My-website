  function inventoryModuleAllowed(access){return permissionAllowed('inventory.keep',access)||permissionAllowed('inventory.account',access)}
  function openInventoryReport(key){
    const meta={'inventory-valuation':['Inventory Valuation','Quantity, cost and carrying value of each stocked item at a date, with the LIFO reserve for LIFO companies.',true],'inventory-movements':['Inventory Movement History','Every receipt, sale, return, adjustment, count variance, transfer and write-down in a period.',false],'inventory-cogs':['Cost of Goods Sold and Gross Margin','Cost of each item sold against its sales amount, by invoice and customer.',false]}[key];
    if(!meta)return;
    showPage(`report-${key}`,meta[0],meta[1],async body=>{
      if(oneCompanyNotice(body,'Inventory reports read one company at a time.'))return;
      const a=await auth(),company=companyAccess(a)||{},period=standardPeriod('fiscal-ytd',String(company.fiscalYearEnd||'12-31'));
      const st={start:period.start,end:period.end,asOf:todayIso()};
      const render=()=>{
        body.innerHTML=`<section class="srp-card"><form class="srp-report-period" data-r214-inv-report>${meta[2]?`${uiBlocksOn()?uiField("As of",`<input name="asOf" type="date" value="${esc(st.asOf)}" required>`):`<label>As of<input name="asOf" type="date" value="${esc(st.asOf)}" required></label>`}`:`${uiBlocksOn()?uiDateRange({start:st.start,end:st.end}):`${uiBlocksOn()?uiField("From",`<input name="start" type="date" value="${esc(st.start)}" required>`):`<label>From<input name="start" type="date" value="${esc(st.start)}" required></label>`}${uiBlocksOn()?uiField("To",`<input name="end" type="date" value="${esc(st.end)}" required>`):`<label>To<input name="end" type="date" value="${esc(st.end)}" required></label>`}`}`}<button class="srp-btn">Show</button></form><div class="srp-table-wrap"><p>Loading…</p></div></section>`;
        $('[data-r214-inv-report]',body).onsubmit=e=>{e.preventDefault();const f=e.currentTarget;['start','end','asOf'].forEach(k=>{if(f.elements[k])st[k]=f.elements[k].value});render()};
        setPageReportOutput(body,{route:`report-${key}`,params:meta[2]?{asOf:st.asOf}:{start:st.start,end:st.end}});
      };
      render();
    },{module:'Reports',route:`report-${key}`});
  }
