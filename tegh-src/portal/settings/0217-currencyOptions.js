  function currencyOptions(w,selected=baseCur()){return (w.companyCurrencies||[]).map(x=>`<option value="${esc(x.code)}" ${x.code===selected?'selected':''}>${esc(x.code)}</option>`).join('')}

