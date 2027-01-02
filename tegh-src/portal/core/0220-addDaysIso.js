  function addDaysIso(value,days){const parts=String(value||todayIso()).split('-').map(Number),dateValue=new Date(Date.UTC(parts[0],parts[1]-1,parts[2]+Number(days||0)));return dateValue.toISOString().slice(0,10)}
  function centsFromInput(value){const cents=decimalTextToCents(value);if(!Number.isFinite(cents))throw Error('Enter a valid amount.');return cents} // R231 V-67
  // R232 V-70: a number field takes "1e3" as a valid number, so the form passed its check and the amount was then refused
  // with no message. The field now says so before the form is sent, and a refusal that reaches no handler is shown.
  const V70_MESSAGE='Enter the amount as digits, for example 1000.00.';
  document.addEventListener('input',event=>{const field=event.target;if(!(field instanceof HTMLInputElement)||field.type!=='number')return;if(/[eE]/.test(field.value)){field.setCustomValidity(V70_MESSAGE);field.dataset.v70='1'}else if(field.dataset.v70){field.setCustomValidity('');delete field.dataset.v70}},true);
  window.addEventListener('unhandledrejection',event=>{if(event.reason?.message==='Enter a valid amount.'){event.preventDefault();toast('Amount not accepted',V70_MESSAGE,'error')}});
  function isoLocal(value){const d=value instanceof Date?new Date(value):new Date(`${String(value||'')}T12:00:00`);if(Number.isNaN(d.getTime()))return'';return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
  function dateShift(value,days){const d=new Date(`${value}T12:00:00`);d.setDate(d.getDate()+days);return isoLocal(d)}
