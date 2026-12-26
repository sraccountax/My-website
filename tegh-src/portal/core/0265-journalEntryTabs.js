  // R187: one Journal Entry menu. Its tabs choose the kind of entry; each tab is the screen that already did that job.
  function journalEntryTabs(view){
    const tab=(key,label)=>`<button type="button" class="${view===key?'active':''}" data-journal-view="${key}" aria-pressed="${view===key}">${label}</button>`;
    return `<nav class="srp-segmented r187-je-tabs" aria-label="Kind of journal entry" data-r187-je-tabs>${tab('manual','Journal')}${tab('expense','Expense voucher')}${tab('transfer','Interbank transfer')}${tab('bulk','Import')}${tab('recurring','Recurring')}</nav>`;
  }
  function openJournalEntry(view='manual'){
    if(view==='expense')return openExpenseVouchers();
    if(view==='transfer')return openInterbankJournal();
    return openManualJournals(null,['manual','bulk','recurring'].includes(view)?view:'manual');
  }
