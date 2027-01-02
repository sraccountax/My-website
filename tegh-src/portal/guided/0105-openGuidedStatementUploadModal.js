  // R163: in Guided mode a statement is uploaded against its month.
  async function openGuidedStatementUploadModal(){return openGuidedStatements()}

  function guidedAccountGroup(account,incoming){
    const type=account?.type||account?.accountType||'',name=String(account?.name||'').toLowerCase();
    if(type==='expense')return 'Expenses';if(type==='income')return 'Income';if(type==='equity')return 'Owner / Shareholder';if(type==='liability')return /advance|deposit|deferred/.test(name)?'Advances / Deposits':'Loans & Liabilities';if(type==='asset')return /prepaid|advance|deposit/.test(name)?'Advances / Prepaid':'Assets';return incoming?'Other Money In':'Other Money Out';
  }
  function guidedAccountOptions(accounts,incoming,selected=''){
    const groups=new Map();accounts.forEach(a=>{const group=guidedAccountGroup(a,incoming);if(!groups.has(group))groups.set(group,[]);groups.get(group).push(a)});return [...groups.entries()].map(([group,rows])=>`<optgroup label="${esc(group)}">${rows.map(a=>`<option value="${esc(a.id)}" ${a.id===selected?'selected':''}>${esc(guidedPlainAccount(a))}</option>`).join('')}</optgroup>`).join('');
  }
  function guidedReviewDate(value){
    const date=new Date(`${String(value||'')}T12:00:00`);if(Number.isNaN(date.getTime()))return String(value||'');
    return new Intl.DateTimeFormat('en-CA',{month:'short',day:'numeric',year:'numeric'}).format(date);
  }
