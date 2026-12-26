  function enhanceCoreForms(root=document){
    const forms=[];if(root.matches?.('form'))forms.push(root);root.querySelectorAll?.('form').forEach(form=>forms.push(form));forms.filter(form=>!form.closest('.srp-page,.sr-gate,.srt-panel')&&!form.dataset.srpSafety).forEach(form=>{
      const text=(form.textContent||'').toLowerCase();if(!/(invoice|customer|bill|vendor|expense|employee|pay run|journal|account|company)/.test(text))return;
      form.dataset.srpSafety='1';bindDirtyForm(form);$$('button[type="submit"]',form).forEach(button=>{const label=(button.textContent||'').trim();if(/^(issue|post|finali[sz]e)|record.*post/i.test(label))button.textContent=/payroll|pay run/.test(text)?'Record and Post Pay Run':'Record and Post';if(/save draft/i.test(label))button.textContent='Save as Draft'});
      if(hasCancelControl(form))return;const submit=form.querySelector('button[type="submit"]');if(!submit)return;
      const button=document.createElement('button');button.type='button';button.className='btn btn-secondary srp-cancel-edit';button.dataset.srpCancelEdit='1';button.textContent='Cancel';button.onclick=()=>{if(!confirmDiscard(form))return;form.reset();form.dataset.srpDirty='0';const module=moduleFromCorePage()||activeModule;if(module)moduleDashboard(module)};(submit.parentElement||form).append(button);
    });
  }

