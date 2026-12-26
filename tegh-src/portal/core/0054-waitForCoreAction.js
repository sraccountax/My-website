  function waitForCoreAction(phrases,timeout=2200){
    const content=coreContent(),existing=findByText(content,phrases);if(existing)return Promise.resolve(existing);
    return new Promise(resolve=>{let timer=0;const observer=new MutationObserver(()=>{const found=findByText(coreContent(),phrases);if(found)done(found)}),done=value=>{observer.disconnect();clearTimeout(timer);resolve(value)};observer.observe($('.stage')||document.body,{subtree:true,childList:true});timer=setTimeout(()=>done(null),timeout)});
  }
