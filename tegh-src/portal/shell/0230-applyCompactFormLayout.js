  function applyCompactFormLayout(form,kind){
    if(!form)return;form.dataset.teghFormLayout='compact';
    if(['customer','vendor','bill'].includes(kind))form.closest('.srp-page-body')?.querySelector('.srp-register-head')?.remove();
    $$('.r27-field-number,.r27-required,.r27-field-state',form).forEach(node=>node.remove());
    const labels=$$(':scope > label',form);if(!labels.length)return;
    const definitions={
      customer:[['Customer and contact',['name','contactName','email','phone']],['Address',['addressLine1','addressLine2','city','province','postalCode','country']],['Payment settings',['paymentTerms','customTermsDays','openingBalance','openingBalanceDate','status','holdRemarks','releaseRemarks']],['Notes',['notes']]],
      vendor:[['Vendor and contact',['name','contactName','email','phone']],['Address',['addressLine1','addressLine2','city','province','postalCode','country']],['Payment and accounting settings',['paymentTerms','customTermsDays','currency','defaultExpenseAccountId','openingBalance','openingBalanceDate','status']],['Notes',['notes']]],
      bill:[['Vendor and document',['vendorId','productServiceId','quantity','number','billDate','paymentTermsDays','dueDate','currency','categoryAccountId']],['Amount and tax',['taxEntryMode','amount','applyGstHst','applyPst']],['Additional details',['memo']]]
    }[kind]||[];
    const actions=$(':scope > .srp-actions,:scope > .form-actions',form);
    for(const [title,names] of definitions){const selected=labels.filter(label=>{const control=$('input[name],select[name],textarea[name]',label);return control&&names.includes(control.name)});if(!selected.length)continue;const fieldset=document.createElement('fieldset');fieldset.className='tegh-form-section';const legend=document.createElement('legend');legend.textContent=title;fieldset.append(legend,...selected);form.insertBefore(fieldset,actions||null)}
    const guidance=$('[data-bill-date-guidance]',form);if(guidance&&!guidance.closest('details')){const details=document.createElement('details');details.className='r22-inline-help';details.innerHTML='<summary>Date guidance</summary>';guidance.before(details);details.append(guidance)}
  }

