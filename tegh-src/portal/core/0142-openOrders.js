  function openOrders(kind='sales',id=''){
    const run=()=>window.TeghOrders.open({...nativeAPARAdapter()},kind,id);
    if(window.TeghOrders)return run();
    if(!ordersModulePromise)ordersModulePromise=new Promise((resolve,reject)=>{const sc=document.createElement('script');sc.src='/assets/tegh-orders-r216.js?v=5990-r226-premium';sc.async=true;sc.onload=()=>window.TeghOrders?resolve():reject(new Error('Orders did not initialize.'));sc.onerror=()=>reject(new Error('Orders could not be loaded.'));document.head.append(sc)}).catch(e=>{ordersModulePromise=null;throw e});
    ordersModulePromise.then(run).catch(e=>toast('Orders unavailable',userFacingError(e,'Reload and try again.'),'error'));
  }
