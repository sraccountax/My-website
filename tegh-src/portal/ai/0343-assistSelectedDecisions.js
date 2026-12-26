  function assistSelectedDecisions(choices,indexes,kind){
    const used=new Set(),selected=[];
    for(const index of indexes){const choice=choices[Number(index)],decision=choice?.decision;if(!decision||kind==='match'&&decision.kind!=='match'||kind==='post'&&decision.kind==='match')continue;
      for(const id of decision.bankTransactionIds||[]){if(used.has(String(id)))throw new Error('Choose only one proposal for each bank row. Competing matches cannot both be selected.');used.add(String(id))}
      if(!(decision.bankTransactionIds||[]).length)throw new Error('This proposal no longer has a valid bank selection. Analyze again.');
      selected.push(decision);
    }
    if(!selected.length)throw new Error(kind==='match'?'Select at least one existing-entry match.':'Select at least one create-and-match proposal.');
    return selected;
  }
  function assistDecisionKey(decision={}){
    return JSON.stringify([decision.kind,[...(decision.bankTransactionIds||[])].map(String).sort(),[...(decision.journalEntryIds||[])].map(String).sort(),decision.paymentId||'',decision.invoiceId||'',decision.billId||'',decision.accountId||'',!!decision.applyGstHst,!!decision.applyPst]);
  }
  function assistAuthorizationDeadline(preview={},now=Date.now()){
    let value=String(preview.expiresAt||'');if(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value))value=value.replace(' ','T')+'Z';
    const parsed=Date.parse(value);return Number.isFinite(parsed)?parsed:now+Math.max(0,Number(preview.expiresInSeconds)||0)*1000;
  }
