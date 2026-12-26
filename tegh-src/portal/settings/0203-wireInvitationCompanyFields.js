  function wireInvitationCompanyFields(form){
    const search=form.querySelector('[data-invite-company-search]');if(search)search.oninput=()=>{const q=search.value.trim().toLowerCase();form.querySelectorAll('[data-invite-company-row]').forEach(row=>row.hidden=!row.dataset.name.includes(q));};
    if(form.independentWorkspace)form.independentWorkspace.onchange=()=>{form.querySelectorAll('[data-invite-company],[data-invite-role]').forEach(el=>{el.disabled=form.independentWorkspace.checked})};
  }
