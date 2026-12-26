  function assistReconciliationChoices(data={}){
    const proposals=Array.isArray(data.matchProposals)?data.matchProposals:Array.isArray(data.proposals)?data.proposals:[];
    const matches=proposals.map(item=>({...item,decision:item.decision||{kind:'match',bankTransactionIds:item.bankTransactionIds||[],journalEntryIds:item.journalEntryIds||[]}}));
    const postings=(data.postCandidates||[]).flatMap(group=>(group.candidates||[]).map(item=>({...item,bankRows:[group.transaction],bookRows:[{date:item.documentDate,description:[item.party,item.reference].filter(Boolean).join(' · '),amountCents:item.amountCents}],bankTotalCents:group.transaction?.amountCents,bookTotalCents:item.amountCents})));
    return [...matches,...postings];
  }
