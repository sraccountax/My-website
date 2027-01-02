  function findInvoicePage(){
    const exact=$('.stage > .content[data-page="invoice"]');if(exact&&exact.getClientRects?.().length)return exact;
    return $$('.stage > .content,.stage main.content').find(root=>root.getClientRects?.().length&&/create a customer invoice/i.test(root.textContent||''))||null;
  }
  async function enhanceInvoiceForm(){
    const page=findInvoicePage();if(!page)return;
    page.classList.add('tegh-core-invoice-modern');
    const panel=$('.form-panel',page)||$('.editor',page)||page,labels=$$('label',panel);
    // Customer quick-create and Product/Service selection are native to the
    // React invoice component in 2.8.17.  Do not re-wrap those controls here:
    // a DOM-level change handler can race React and remove a freshly-created
    // option on the next render.
    const templateLabel=labels.find(node=>/invoice template/i.test(node.textContent||'')&&$('select',node));
    const templateSelect=templateLabel&&$('select',templateLabel);
    if(templateLabel&&!templateLabel.querySelector('[data-manage-invoice-templates]')){
      const manage=document.createElement('button');manage.type='button';manage.className='srp-inline-manage-template';manage.dataset.manageInvoiceTemplates='1';manage.textContent='Manage Templates';manage.onclick=()=>openInvoiceTemplates();templateLabel.append(manage);
    }
    const w=await workspace().catch(()=>null),applyTemplateFont=()=>{
      if(!templateSelect)return;const selected=(w?.invoiceTemplates||[]).find(item=>String(item.id)===String(templateSelect.value));
      const preview=$('.invoice-preview',page)||$$('aside,section,article',page).find(node=>/bill to/i.test(node.textContent||'')&&/subtotal/i.test(node.textContent||''));
      if(preview){const font=selected?.fontFamily||'Arial';preview.style.fontFamily=`${font}, Arial, sans-serif`;}
    };
    if(templateSelect&&!templateSelect.dataset.srpTemplateFont){templateSelect.dataset.srpTemplateFont='1';templateSelect.addEventListener('change',applyTemplateFont)}applyTemplateFont();
  }

