  // R187: every customer, vendor and General Ledger account drop-down ends with "+ Add new …". Choosing it opens a short
  // form; the new record is created through the normal service (same checks, audit and permissions as the full screens)
  // and is selected in that drop-down. Lists that only offer certain account types (expense or asset for a bill line,
  // for example) only offer those types for the new account. Bank and payment-account lists are left alone: a new bank
  // account is added in Banking › Bank Accounts.
  const R187_ADD='__tegh_add_new__';
  const R187_SKIP=/^(bankAccountId|paymentAccountId|paidFromAccountId|transferTarget|accountSubtype|accountingBasis|currency|from|to|taxCode|taxCodeId|status|preset|type|kind|documentType|province|country)$/;
  function r187QuickAddKind(select){
    if(!(select instanceof HTMLSelectElement)||select.multiple||select.dataset.r187NoAdd!==undefined)return '';
    const name=String(select.name||select.dataset.name||'');if(R187_SKIP.test(name))return '';
    const label=(select.closest('label')?.textContent||select.getAttribute('aria-label')||'').toLowerCase(),first=String(select.options[0]?.textContent||'').toLowerCase();
    if(/customer/i.test(name))return 'customer';if(/vendor|supplier/i.test(name))return 'vendor';
    if(/party/i.test(name)){if(/vendor|supplier/.test(label+' '+first))return 'vendor';if(/customer/.test(label+' '+first))return 'customer';return ''}
    const coded=[...select.options].filter(o=>o.value&&o.value!==R187_ADD&&/^\s*\d{3,6}\s*[·\-–]\s*\S/.test(o.textContent||'')).length;
    if(coded>=2||(coded>=1&&/account/i.test(name)))return 'account';
    return '';
  }
  function r187QuickAddCanWrite(kind){const role=String(companyAccess(authCache)?.role||'');if(!role||role==='viewer')return false;return kind==='account'?['owner','admin','editor','bookkeeper'].includes(role):true}
  function r187EnhanceSelect(select){
    const kind=r187QuickAddKind(select);if(!kind||!r187QuickAddCanWrite(kind)||isConsolidated?.())return;
    // Drop-downs already wired with their own "+ Add New …" (the invoice editor, for example) keep theirs.
    if([...select.options].some(o=>o.value===R187_ADD||/^__create_/.test(o.value)))return;
    // Records added from another drop-down on this page stay available when a screen redraws its lists.
    const have=new Set([...select.options].map(o=>o.value));
    if(kind==='customer'||kind==='vendor')for(const e of quickCreatedEntities[kind]||[])if(e?.id&&!have.has(e.id)){const o=document.createElement('option');o.value=e.id;o.textContent=e.name;select.append(o)}
    if(kind==='account'){const types=new Set([...select.options].map(o=>r187AccountTypes.get(o.value)).filter(Boolean));for(const a of r187CreatedAccounts)if(!have.has(a.id)&&types.has(a.type)){const o=document.createElement('option');o.value=a.id;o.textContent=a.label;select.append(o)}}
    const option=document.createElement('option');option.value=R187_ADD;option.textContent=kind==='customer'?'+ Add new customer…':kind==='vendor'?'+ Add new vendor…':'+ Add new GL account…';option.dataset.r187Add=kind;
    const placeholder=select.options[0]&&select.options[0].value==='';if(placeholder)select.options[0].after(option);else select.append(option);
    select.dataset.r187Prev=select.value===R187_ADD?'':select.value;
  }
  const r187AccountTypes=new Map(),r187CreatedAccounts=[];
