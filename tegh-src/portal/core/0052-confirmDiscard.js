  function confirmDiscard(form,message='Cancel editing? All unsaved changes will be lost.'){
    const dirty=form?.dataset.srpDirty==='1';
    return !dirty||window.confirm(message);
  }
  function hasCancelControl(form){
    return $$('button',form).some(button=>button.type==='reset'||button.hasAttribute('data-cancel')||button.hasAttribute('data-close-override')||button.hasAttribute('data-srp-cancel-edit')||/^cancel$/i.test((button.textContent||'').trim()));
  }
  function findByText(root, phrases){
    const wanted=(Array.isArray(phrases)?phrases:[phrases]).map(p=>String(p||'').trim().toLowerCase()).filter(Boolean);
    const nodes=$$('button,a,[role="button"]',root||document).filter(node=>!node.disabled&&!node.closest('[hidden]')&&!node.closest('.srp-core-backbar'));
    return nodes.find(node=>wanted.includes((node.textContent||'').trim().toLowerCase()))
      ||nodes.find(node=>{const text=(node.textContent||'').trim().toLowerCase();return wanted.some(phrase=>text.includes(phrase))})
      ||null;
  }
  function clickByText(root, phrases){
    const node=findByText(root,phrases);if(!node)return false;node.click();return true;
  }
  function waitFor(check,timeout=3200){
    const started=performance.now();return new Promise(resolve=>{const poll=()=>{let value=null;try{value=check()}catch{}if(value)return resolve(value);if(performance.now()-started>=timeout)return resolve(null);setTimeout(poll,35)};poll()});
  }
  function coreContent(){return $('.stage > .content,.stage main.content')}
