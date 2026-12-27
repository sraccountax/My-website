  // R187: an interbank transfer entered as a journal entry. It posts one entry, debit the account the money went to and
  // credit the one it came from, and the server checks both are the company's own bank or credit-card accounts. The
  // statement row in each bank is then matched to this entry in Match and Post, so nothing is posted twice.
  function openInterbankJournal(){
    showPage('interbank-journal','Journal Entry','Record a transfer between two of your own bank or credit-card accounts.',async body=>{
      const w=await workspace(),currency=w.organization?.currency||baseCur(),banks=(w.bankAccounts||[]).filter(b=>b.active!==false&&['bank','credit_card'].includes(b.accountType)&&b.ledgerAccountId&&(b.currency||currency)===currency),origin=companyId();
      const opts=sel=>banks.map(b=>`<option value="${esc(b.id)}" ${sel===b.id?'selected':''}>${esc(b.name)}</option>`).join('');
      body.innerHTML=`${journalEntryTabs('transfer')}<section class="srp-card r187-transfer"><div class="srp-section-title"><div><h2>Interbank transfer</h2><p>Money moved between two of your own accounts. Tegh posts one entry: a debit to the account the money went to and a credit to the account it came from. When each bank's statement is imported, match its line to this entry in Match and Post; do not post it again.</p></div></div>
        ${banks.length<2?`<p class="srp-empty" data-r187-transfer-empty>You need at least two active bank or credit-card accounts in ${esc(currency)} to record a transfer. Add one in Banking › Bank Accounts.</p>`:`<form class="srp-form" data-r187-transfer-form novalidate>
          <label>Date<input type="date" name="date" value="${esc(todayIso())}" max="${esc(todayIso())}" required></label>
          <label>Amount (${esc(currency)})<input name="amount" type="number" step="0.01" min="0.01" inputmode="decimal" required></label>
          <label>From (money leaves)<select name="from" required><option value="">Choose the account</option>${opts('')}</select></label>
          ${uiBlocksOn()?uiField("To (money arrives)",`<select name="to" required><option value="">Choose the account</option>${opts('')}</select>`):`<label>To (money arrives)<select name="to" required><option value="">Choose the account</option>${opts('')}</select></label>`}
          ${uiBlocksOn()?uiField("Memo",`<input name="memo" maxlength="400" placeholder="For example: Move funds to savings" required>`,"full"):`<label class="full">Memo<input name="memo" maxlength="400" placeholder="For example: Move funds to savings" required></label>`}
          <div class="full srp-note" data-r187-transfer-preview aria-live="polite"></div>
          <div class="full srp-actions"><button type="submit" class="srp-btn" data-r187-transfer-post>Post transfer</button></div></form>`}</section>`;
      $$('[data-journal-view]',body).forEach(b=>b.onclick=()=>openJournalEntry(b.dataset.journalView));
      const form=$('[data-r187-transfer-form]',body);if(!form)return;
      const bank=id=>banks.find(b=>b.id===id),cents=()=>Math.round(Number(form.amount.value||0)*100);
      const preview=()=>{const f=bank(form.from.value),t=bank(form.to.value),a=cents(),box=$('[data-r187-transfer-preview]',form);
        if(!f||!t||!(a>0)){box.textContent='Choose both accounts and the amount to see the entry.';return}
        if(f.id===t.id){box.textContent='From and To must be different accounts.';return}
        box.innerHTML=`<table class="srp-table"><thead><tr><th>Account</th><th class="srp-money">Debit</th><th class="srp-money">Credit</th></tr></thead><tbody><tr><td>${esc(t.name)}</td><td class="srp-money">${money(a,currency)}</td><td class="srp-money">—</td></tr><tr><td>${esc(f.name)}</td><td class="srp-money">—</td><td class="srp-money">${money(a,currency)}</td></tr></tbody></table>`};
      form.addEventListener('input',preview);form.addEventListener('change',preview);preview();
      form.onsubmit=async e=>{e.preventDefault();if(!form.reportValidity())return;const f=bank(form.from.value),t=bank(form.to.value),a=cents();
        if(!f||!t||f.id===t.id){toast('Choose two accounts','From and To must be two different accounts.','error');return}
        if(!(a>0)){toast('Enter the amount','The amount must be more than zero.','error');return}
        const btn=$('[data-r187-transfer-post]',form);btn.disabled=true;
        try{const r=await api('journals',{method:'POST',json:{date:form.date.value,memo:form.memo.value.trim(),interbankTransfer:true,lines:[{accountId:t.ledgerAccountId,debitCents:a,creditCents:0,memo:'Transfer from '+f.name},{accountId:f.ledgerAccountId,debitCents:0,creditCents:a,memo:'Transfer to '+t.name}]}});
          if(companyId()!==origin)return;invalidateWorkspaceState('interbank-journal');
          toast(r.approvalRequired?'Waiting for approval':'Transfer posted',r.approvalRequired?'The amount is above the approval limit; another approver posts it.':`${money(a,currency)} from ${f.name} to ${t.name}. Match each bank's statement line to this entry in Match and Post.`,'success');openInterbankJournal()}
        catch(error){toast('Transfer not posted',error.message,'error')}finally{if(btn.isConnected)btn.disabled=false}};
    },{module:'General ledger',route:'interbank-journal'});
  }
