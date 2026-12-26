import sys
d = sys.argv[1]
p = d + '/assets/tegh-portal-v5990.js'
s = open(p).read()

def sub(a, b):
    global s
    assert s.count(a) == 1, (a[:70], s.count(a))
    s = s.replace(a, b)

page = r"""  /* R214: inventory workspace (loaded on demand) and its server reports. */
  let inventoryModulePromise=null;
  function openInventory(tab='items'){
    const run=()=>window.TeghInventory.open({...nativeAPARAdapter(),setPageReportOutput},tab);
    if(window.TeghInventory)return run();
    if(!inventoryModulePromise)inventoryModulePromise=new Promise((resolve,reject)=>{const sc=document.createElement('script');sc.src='/assets/tegh-inventory-r214.js?v=5990-r214-inventory';sc.async=true;sc.onload=()=>window.TeghInventory?resolve():reject(new Error('Inventory did not initialize.'));sc.onerror=()=>reject(new Error('Inventory could not be loaded.'));document.head.append(sc)}).catch(e=>{inventoryModulePromise=null;throw e});
    inventoryModulePromise.then(run).catch(e=>toast('Inventory unavailable',userFacingError(e,'Reload and try again.'),'error'));
  }
  function openInventoryReport(key){
    const meta={'inventory-valuation':['Inventory Valuation','Quantity, cost and carrying value of each stocked item at a date, with the LIFO reserve for LIFO companies.',true],'inventory-movements':['Inventory Movement History','Every receipt, sale, return, adjustment, count variance, transfer and write-down in a period.',false],'inventory-cogs':['Cost of Goods Sold and Gross Margin','Cost of each item sold against its sales amount, by invoice and customer.',false]}[key];
    if(!meta)return;
    showPage(`report-${key}`,meta[0],meta[1],async body=>{
      if(oneCompanyNotice(body,'Inventory reports read one company at a time.'))return;
      const a=await auth(),company=companyAccess(a)||{},period=standardPeriod('fiscal-ytd',String(company.fiscalYearEnd||'12-31'));
      const st={start:period.start,end:period.end,asOf:todayIso()};
      const render=()=>{
        body.innerHTML=`<section class="srp-card"><form class="srp-report-period" data-r214-inv-report>${meta[2]?`<label>As of<input name="asOf" type="date" value="${esc(st.asOf)}" required></label>`:`<label>From<input name="start" type="date" value="${esc(st.start)}" required></label><label>To<input name="end" type="date" value="${esc(st.end)}" required></label>`}<button class="srp-btn">Show</button></form><div class="srp-table-wrap"><p>Loading…</p></div></section>`;
        $('[data-r214-inv-report]',body).onsubmit=e=>{e.preventDefault();const f=e.currentTarget;['start','end','asOf'].forEach(k=>{if(f.elements[k])st[k]=f.elements[k].value});render()};
        setPageReportOutput(body,{route:`report-${key}`,params:meta[2]?{asOf:st.asOf}:{start:st.start,end:st.end}});
      };
      render();
    },{module:'Reports',route:`report-${key}`});
  }
"""
sub("  function openWorkspaceReport(kind,initialContext='Reports'){\n", page + "  function openWorkspaceReport(kind,initialContext='Reports'){\n")
sub("['Fixed Assets',()=>openAdvancedWorkspace('assets')],", "['Fixed Assets',()=>openAdvancedWorkspace('assets')],['Inventory',()=>openInventory()],")
sub("    {group:'Payables and Expenses',name:'Payable Ageing',",
    "    {group:'Inventory',name:'Inventory Valuation',desc:'Quantity, cost and carrying value at a date; LIFO reserve for LIFO companies.',action:()=>openInventoryReport('inventory-valuation')},\n"
    "    {group:'Inventory',name:'Inventory Movement History',desc:'Every stock movement in a period.',action:()=>openInventoryReport('inventory-movements')},\n"
    "    {group:'Inventory',name:'Cost of Goods Sold and Gross Margin',desc:'Cost and margin of each item sold, by invoice and customer.',action:()=>openInventoryReport('inventory-cogs')},\n"
    "    {group:'Payables and Expenses',name:'Payable Ageing',")
sub("    openTradeDocuments, // R213\n", "    openTradeDocuments, // R213\n    openInventory,openInventoryReport, // R214\n")
open(p, 'w').write(s)
print('ok')
