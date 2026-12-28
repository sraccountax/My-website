  // P3.1: shared screen building blocks. Each one returns exactly the markup the screens wrote by hand (checked by
  // tests/ui-blocks.test.mjs against the markup copied from the screens), so a screen that switches to a block draws the same
  // thing. Values go through esc(); labels and option lists are markup made by the code.
  /** @param {{start:unknown, end:unknown, required?:boolean, startName?:string, endName?:string}} o @returns {string} From / To date fields */
  const uiDateRange=({start,end,required=true,startName='start',endName='end'})=>`<label>From<input name="${startName}" type="date" value="${esc(start)}"${required?' required':''}></label><label>To<input name="${endName}" type="date" value="${esc(end)}"${required?' required':''}></label>`;
  /** @param {string} options option markup, e.g. periodOptions(fiscalEnd) @param {string} [label] @returns {string} the standard period list */
  const uiPeriodSelect=(options,label='Standard period')=>`<label>${label}<select name="preset">${options}</select></label>`;
  /** @param {string} [text] @returns {string} the submit button of a report filter */
  const uiGenerateButton=(text='Generate Report')=>`<button class="srp-btn">${text}</button>`;
  // P3 (Q6): Site & Release Settings › Shared screen parts decides who sees screens drawn with these blocks. Off = every screen
  // uses its old drawing, without a new package. A server that does not send the setting means everyone.
  /** @returns {boolean} */
  const uiBlocksOn=()=>{const mode=authCache?.site?.screenBlocks??'everyone';return mode==='everyone'||(mode==='owner'&&authCache?.user?.platformRole==='platform_owner')};
  // P3.3: a form field: label text, then the control markup. A required control gets its mandatory dot drawn with the field,
  // exactly as applyRequiredMarkers (core/0049) adds it after drawing (text and dot in one .srp-label-text wrapper), so the
  // label is final from the first paint and later passes find nothing to change (the V-68 race came from such passes). A disabled control gets no dot, as there.
  /** @param {string} label label text (markup made by the code) @param {string} control the input, select or textarea markup @param {string} [cls] label class @returns {string} */
  const uiField=(label,control,cls='')=>{const tag=(control.match(/^<(?:input|select|textarea)\b[^>]*>/)||[''])[0],required=/\srequired\b/.test(tag)&&!/\sdisabled\b/.test(tag);return `<label${cls?` class="${cls}"`:''}>${required?`<span class="srp-label-text">${label}<span class="srp-required-marker" title="Mandatory field" aria-label="Mandatory field">•</span></span>`:label}${control}</label>`};
  // P3.4: the start of a data table and its "no rows" line, exactly as the screens wrote them. Headings are markup made by the
  // code; a heading given as [text, class] gets that class (e.g. srp-money for an amount column).
  /** @param {(string|[string,string])[]} headings @param {string} [tableClass] classes after srp-table @returns {string} */
  const uiTableHead=(headings,tableClass='')=>`<div class="srp-table-wrap"><table class="srp-table${tableClass?' '+tableClass:''}"><thead><tr>${headings.map(h=>Array.isArray(h)?`<th class="${h[1]}">${h[0]}</th>`:`<th>${h}</th>`).join('')}</tr></thead><tbody>`;
  /** @param {number} columns @param {string} text @returns {string} */
  const uiEmptyRow=(columns,text)=>`<tr><td colspan="${columns}" class="srp-empty">${text}</td></tr>`;
  // P3.4: the last button, link or menu summary clicked; a dialog opened from a menu that closes on click puts the focus back there.
  /** @type {HTMLElement|null} */
  let uiLastActivated=null;if(typeof document!=='undefined')document.addEventListener('click',event=>{const t=/** @type {HTMLElement|null} */(event.target instanceof Element?event.target.closest('button,a,summary,[role=button]'):null);if(t)uiLastActivated=t},true);
  // P3.4: dialog behaviour in one place (it was written by hand in 24 dialogs, in at least four versions). Shows the scrim,
  // locks page scrolling, closes on Escape (only the top dialog) and on a click on the backdrop, focuses the first field,
  // and on close removes the listener, releases the scroll lock only when no other dialog is open (repairScrollLock), and
  // puts the focus back where it was (or on the summary of the closed menu that held the button). Returns close().
  /** @param {HTMLElement} scrim @param {{onClose?:()=>void, initialFocus?:string, backdrop?:boolean}} [options] @returns {()=>void} */
  const uiModal=(scrim,{onClose,initialFocus,backdrop=true}={})=>{
    const active=/** @type {HTMLElement|null} */(document.activeElement),prior=active&&active!==document.body?active:uiLastActivated;let closed=false; /* a menu that closes on click leaves the focus on the page: use the button that was clicked */
    const onKey=(/** @type {KeyboardEvent} */event)=>{if(event.key==='Escape'&&[...document.querySelectorAll('.srp-modal-scrim')].pop()===scrim){event.preventDefault();close()}};
    const close=()=>{if(closed)return;closed=true;scrim.remove();document.removeEventListener('keydown',onKey);repairScrollLock();onClose?.();const back=prior?.isConnected?(prior.offsetParent?prior:prior.closest('details')?.querySelector(':scope > summary')):null;/** @type {HTMLElement|null|undefined} */(back)?.focus?.()}; /* a button inside a closed menu cannot take focus: use the menu's summary */
    document.body.append(scrim);document.body.classList.add('srp-modal-open');document.addEventListener('keydown',onKey);
    if(backdrop)scrim.addEventListener('click',event=>{if(event.target===scrim)close()});
    requestAnimationFrame(()=>/** @type {HTMLElement|null} */(scrim.querySelector(initialFocus||'[autofocus],input:not([type=hidden]),select,textarea,button'))?.focus?.());
    return close;
  };
