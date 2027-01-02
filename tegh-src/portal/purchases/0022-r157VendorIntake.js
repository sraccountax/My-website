  // R157: a Document Intake section on a new vendor invoice. The file goes through Document Intake's own upload and
  // in-browser reading; its review screen then opens this form again with the fields filled in.
  function r157VendorIntake(page){
    if($('[data-r157-vendor-intake]',page))return;const title=String($('.srp-page-head h1',page)?.textContent||'');if(!/^New Vendor/i.test(title))return;
    const body=$('.srp-page-body',page);if(!body)return;
    const box=document.createElement('section');box.className='r157-intake-inline';box.dataset.r157VendorIntake='1';
    box.innerHTML=`<span class="r157-intake-icon" aria-hidden="true">${r157Icon('upload')}</span><div><h3>Read this invoice from a file <span class="r157-beta-badge">Beta</span></h3><p>Upload the vendor’s PDF or a photo. Document Intake reads it in your browser and fills this form for you to review. <b>Check every field against the document before you save.</b></p></div><label class="srp-btn secondary r157-intake-pick">Choose a file<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp" hidden data-r157-intake-file></label>`;
    // Directly above the vendor invoice fields (the form may finish drawing just after the page event).
    const place=()=>{const form=$('[data-r151-form]',body);if(form&&box.nextElementSibling!==form){form.parentElement.insertBefore(box,form);return true}return !!form};
    if(!place()){body.appendChild(box);let tries=0;const retry=()=>{if(!place()&&++tries<20)setTimeout(retry,150)};setTimeout(retry,150)}
    $('[data-r157-intake-file]',box).onchange=async event=>{const file=event.target.files?.[0];if(!file)return;
      toast('Reading the invoice','Document Intake is reading the file in your browser. Review what it found, then choose Create vendor invoice.','success');
      await openDocumentIntake();
      for(let i=0;i<60;i++){const form=$('[data-native-document-upload]');if(form){const type=form.elements.namedItem('documentType');if(type)type.value='vendor_bill';const input=form.elements.namedItem('file');const dt=new DataTransfer();dt.items.add(file);input.files=dt.files;form.requestSubmit();return}await new Promise(resolve=>setTimeout(resolve,250))}
      toast('Document Intake not ready','Open Payables › Document Intake and upload the file there.','error')};
  }
  window.addEventListener('tegh:page-rendered',event=>{const {id,page}=event.detail||{};if(!page)return;if(R157_BETA_NOTES[id])r157BetaNotice(page,id);if(id==='vendor-document')r157VendorIntake(page)});
