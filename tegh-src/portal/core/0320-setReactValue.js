  function setReactValue(input,value){const proto=input instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;const setter=Object.getOwnPropertyDescriptor(proto,'value')?.set;setter?.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}))}
  function enhanceCorePartyDropdowns(root=document){
    const scoped=[];if(root.matches?.('.stage > .content[data-page="invoice"],.stage > .content[data-page="customer"],.stage > .content[data-page="payables"],form'))scoped.push(root);root.querySelectorAll?.('.stage > .content[data-page="invoice"],.stage > .content[data-page="customer"],.stage > .content[data-page="payables"],form').forEach(node=>scoped.push(node));
    const roots=[...scoped.filter(node=>node.matches?.('.stage > .content[data-page="invoice"],.stage > .content[data-page="customer"],.stage > .content[data-page="payables"]')||(node.matches?.('form')&&!node.closest('.srp-page,.sr-gate,.srt-panel')))];
    const forms=[...new Set(roots.map(node=>node.tagName==='FORM'?node:$('form',node)).filter(Boolean))];
    forms.forEach(form=>{
      const text=(form.textContent||'').toLowerCase(),labels=$$('label',form);
      if(/invoice date|customer invoice/.test(text)){
        const label=labels.find(node=>/\bcustomer\b/i.test(node.textContent||'')&&$('select',node));
        const select=label&&$('select',label);if(select)wireQuickEntityOption(select,'customer',{selectionKey:'invoiceCustomer'});
      }
      if(/vendor/.test(text)&&/(?:bill date|vendor bill|vendor invoice)/.test(text)){
        const label=labels.find(node=>/\bvendor\b/i.test(node.textContent||'')&&$('select',node));
        const select=label&&$('select',label);if(select)wireQuickEntityOption(select,'vendor',{selectionKey:'billVendor'});
      }
    });
  }
  function setReactChecked(input,value){
    if(!input)return;
    const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'checked')?.set;
    if(setter)setter.call(input,!!value);else input.checked=!!value;
    input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));
  }
