  // R182: add bank transactions by hand (no statement needed), optionally every month. Used by Match and Post and the
  // Bank Transaction Report. Lines are ordinary unposted bank transactions; a later statement line that may be the same
  // transaction is flagged for review on import.
  function r182CloseModal(scrim,previous){scrim.remove();if(!document.querySelector('.srp-modal-scrim,.tegh-import-verification-scrim,.tegh-converter-scrim'))document.body.classList.remove('srp-modal-open');if(previous?.isConnected)previous.focus()}
