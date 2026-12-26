  function invitationDeliveryText(receipt={}){
    const d=receipt.diagnostic||{},detail=[d.stage&&`Stage: ${d.stage}`,d.smtpCode&&`Code: ${d.smtpCode}`,d.reference&&`Reference: ${d.reference}`,d.nextAction].filter(Boolean).join(' · ');
    return [receipt.deliveryLabel||receipt.deliveryStatus||'Manual review',receipt.message,detail].filter(Boolean).join(' — ');
  }
  function invitationErrorText(error){
    const unknown=!error?.status||error.status>=500||error.outcomeUnknown||error.code==='operation_outcome_unknown';
    return unknown?`Outcome needs verification — retry this same invitation to retrieve its receipt; do not start a new one. ${userFacingError(error)}`:`Not completed — ${userFacingError(error)}`;
  }
