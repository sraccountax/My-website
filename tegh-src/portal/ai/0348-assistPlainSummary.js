  // One sentence that answers the question before any table.
  function assistPlainSummary(renderer,data={},currency=baseCur()){
    const m=value=>money(Number(value)||0,currency),t=data.totals||{},rows=Array.isArray(data.rows)?data.rows:[],count=(n,one,many)=>`${n} ${n===1?one:many}`;
    if(renderer==='financial_statement'&&t.netIncomeCents!==undefined){const net=Number(t.netIncomeCents);return {tone:net>=0?'good':'bad',text:net>=0?`You made a profit of ${m(net)}.`:`You made a loss of ${m(-net)}.`,detail:`Money earned ${m(t.incomeCents)} · Costs ${m(t.expenseCents)}`}}
    if(renderer==='financial_statement'&&t.assetsCents!==undefined)return {tone:'neutral',text:`Your business owns ${m(t.assetsCents)} and owes ${m(t.liabilitiesCents)}.`,detail:`What’s left for the owners (equity): ${m(t.equityCents)}`};
    if(renderer==='trial_balance')return {tone:Number(t.differenceCents||0)===0?'good':'bad',text:Number(t.differenceCents||0)===0?'Your books balance: debits equal credits.':`Your books are out of balance by ${m(Math.abs(t.differenceCents))}.`,detail:`Debits ${m(t.debitCents)} · Credits ${m(t.creditCents)}`};
    if(renderer==='aging'){const receivable=data.type==='receivable',open=Number(t.openCents||0),overdue=Number(t.overdueCents||0);if(!rows.length)return {tone:'good',text:receivable?'Nobody owes you money right now.':'You don’t owe any bills right now.'};return {tone:overdue>0?'warn':'good',text:receivable?`Customers owe you ${m(open)} in total.`:`You owe ${m(open)} in total.`,detail:overdue>0?`${m(overdue)} of that is overdue · ${count(rows.length,'open invoice','open invoices')}`:`Nothing is overdue · ${count(rows.length,'open invoice','open invoices')}`}}
    if(renderer==='due_items'){const receivable=data.type==='receivable';if(!rows.length)return {tone:'good',text:receivable?'No customer payments are due in this period.':'No bills are due in this period.'};return {tone:'neutral',text:receivable?`${count(rows.length,'invoice','invoices')} worth ${m(data.totalCents)} should be paid to you in this period.`:`${count(rows.length,'bill','bills')} worth ${m(data.totalCents)} ${rows.length===1?'is':'are'} due in this period.`}}
    if(renderer==='payment_history')return rows.length?{tone:'neutral',text:`You paid suppliers ${m(data.totalCents)} in this period.`,detail:count(rows.length,'payment','payments')}:{tone:'neutral',text:'No supplier payments in this period.'};
    if(renderer==='cash_flow'){const net=Number(data.netChangeCents||0);return {tone:net>=0?'good':'bad',text:net>=0?`Your cash went up by ${m(net)} in this period.`:`Your cash went down by ${m(-net)} in this period.`,detail:`From day-to-day business ${m(data.sections?.operating)} · Investing ${m(data.sections?.investing)} · Financing ${m(data.sections?.financing)}`}}
    if(renderer==='cash_forecast'){const low=Number(data.minimumProjectedCashCents??data.closingCashCents??0);return {tone:low<0?'bad':'good',text:`You’re expected to have about ${m(data.closingCashCents)} in the bank by ${assistNiceDate(data.horizonEnd)}.`,detail:low<0?`Warning: cash may drop below zero (lowest point ${m(low)}).`:`Lowest expected balance: ${m(low)}. This is an estimate based on open invoices and bills.`}}
    if(renderer==='payroll_readiness')return {tone:data.ready?'good':'warn',text:data.ready?'Payroll is ready to run.':'Payroll needs setting up before you can run it.',detail:`${count(Number(data.activeEmployeeCount||0),'active employee','active employees')} · ${count(Number(data.draftRunCount||0),'draft pay run','draft pay runs')}`};
    if(renderer==='duplicate_candidates')return rows.length?{tone:'warn',text:`Found ${count(rows.length,'possible duplicate','possible duplicates')} in your bank lines.`}:{tone:'good',text:'No duplicate bank lines found.'};
    return null;
  }
  const assistFriendlyLabels={accountId:'Bank account',account:'Account',customerId:'Customer',vendorId:'Supplier',customer:'Customer',vendor:'Supplier',periodStart:'From',periodEnd:'To',start:'From',end:'To',from:'From',to:'To',asOf:'As of',name:'Name',email:'Email',phone:'Phone',billingAddress:'Billing address',province:'Province',address:'Address',defaultTermsDays:'Payment terms (days)',currency:'Currency',invoiceDetails:'What are you billing for?',billDetails:'What did you buy?',amount:'Amount',date:'Date',memo:'Note',businessEvent:'What happened?',invoice:'Invoice',bill:'Bill',tax:'Tax',reportId:'Report',budgetId:'Budget'};
  const assistHiddenFields=new Set(['mode','preset','count','unit','comparison','bucketUnit','scenarioId','resultSetId','selectionFilter','decisions','lines','employees','runId','period']);
  // Short, plain hint for an action, instead of the technical registry description.
  function assistActionHint(action={}){
    const label=String(action.plain_label||action.label||'').replace(/^(?:Open|Run|Show)\s+/i,'');
    if(action.financial_commit||action.execution_class==='authorized')return 'You review and confirm before anything is saved.';
    if(action.action_type==='navigation')return `Opens ${label}.`;
    if(action.action_type==='prepare')return 'Starts a draft for you to check and save.';
    return `Shows ${label.toLowerCase()} here.`;
  }
  // Internal automation entries are not things a person asks for.
  function assistHiddenAction(action={},question=''){
    const id=String(action.action_id||'');
    if(/^native_agent\.(?:finding_|scan_refresh)/.test(id)||['bank.transactions.select','nav.guided_home'].includes(id))return true;
    if(/^native_agent\.run_/.test(id)&&!/\bagents?\b/i.test(question))return true;
    return false;
  }
