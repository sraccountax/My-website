  const $ = (s, r=document) => r.querySelector(s);
  const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
  const plainObject = value => !!value&&typeof value==='object'&&!Array.isArray(value);
  // R161: formatters are built once per currency / option set; building one per cell made a 5,000-row register slow.
  const moneyFormats=new Map(),dateFormats=new Map();
