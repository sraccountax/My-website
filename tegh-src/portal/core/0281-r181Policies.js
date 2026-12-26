  // R181: each company's rate rule, learned from its workspace ('dated' = rates by date).
  const r181Policies=new Map();
  function r181NotePolicy(w){try{const id=w?.organization?.id;if(id)r181Policies.set(String(id),w.organization.fx?.policy||'current')}catch{}}
