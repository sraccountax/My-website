  function bindDirtyForm(form){
    if(!form||form.dataset.srpDirtyBound)return;form.dataset.srpDirtyBound='1';form.dataset.srpDirty='0';
    form.addEventListener('input',()=>form.dataset.srpDirty='1');form.addEventListener('change',()=>form.dataset.srpDirty='1');form.addEventListener('submit',()=>form.dataset.srpDirty='0');
  }
  function submittedControl(event,form){return event?.submitter||$('button[type="submit"],input[type="submit"]',form)||null}
