  async function invokeQuickAction(actionId,options={}){
    if(quickActionInvoking)return false;quickActionInvoking=true;
    try{
      const catalogue=await getQuickActionCatalogue(),item=catalogue.find(row=>row.action_id===actionId);
      if(!item){toast('Quick Action unavailable','This destination is not available for your role, company, or current bookkeeping mode.','error');return false}
      const opened=await navigateRegisteredAction(item.action_id);if(!opened){toast('Quick Action unavailable','This registered destination is not supported by this Tegh build.','error');return false}
      api('agent/learning-signal',{method:'POST',json:{type:'quick_action_used',actionId}}).catch(()=>{});window.dispatchEvent(new CustomEvent('tegh:quick-action-opened',{detail:{actionId,source:options.source||'quick-actions'}}));return true;
    }catch(error){toast('Quick Action did not open',userFacingError(error),'error');return false}
    finally{quickActionInvoking=false}
  }
