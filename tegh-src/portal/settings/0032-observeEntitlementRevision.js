  function observeEntitlementRevision(cid,value){
    if(value===undefined||value===null)return;const key=String(cid||''),revision=String(value),previous=clientEntitlementRevisions.get(key);
    clientEntitlementRevisions.set(key,revision);
    if(previous!==undefined&&previous!==revision){clientEntitlementEpochs.set(key,Number(clientEntitlementEpochs.get(key)||0)+1);clearClientScope();return true}
    // First observation establishes a baseline, not an access change. A later
    // change advances the scope epoch and invalidates all reads above.
    knownClientScope=clientScopeKey();return false;
  }
