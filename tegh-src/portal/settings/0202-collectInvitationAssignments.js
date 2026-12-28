  function collectInvitationAssignments(form){
    if(form.independentWorkspace?.checked)return [];
    const rows=[...form.querySelectorAll('[data-invite-company]:checked')];
    if(!rows.length)throw new Error('Select at least one company.');
    return rows.map(input=>{const role=input.closest('[data-invite-company-row]').querySelector('[data-invite-role]').value;if(!role)throw new Error('Choose a role for every selected company.');return {companyId:input.value,role}});
  }
