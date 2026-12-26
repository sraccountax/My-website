  /* R214: inventory workspace (loaded on demand) and its server reports. */
  let inventoryModulePromise=null;
  function openInventory(tab='items'){
    const run=()=>window.TeghInventory.open({...nativeAPARAdapter(),setPageReportOutput},tab);
    if(window.TeghInventory)return run();
    if(!inventoryModulePromise)inventoryModulePromise=new Promise((resolve,reject)=>{const sc=document.createElement('script');sc.src='/assets/tegh-inventory-r214.js?v=5990-r226-premium';sc.async=true;sc.onload=()=>window.TeghInventory?resolve():reject(new Error('Inventory did not initialize.'));sc.onerror=()=>reject(new Error('Inventory could not be loaded.'));document.head.append(sc)}).catch(e=>{inventoryModulePromise=null;throw e});
    inventoryModulePromise.then(run).catch(e=>toast('Inventory unavailable',userFacingError(e,'Reload and try again.'),'error'));
  }
