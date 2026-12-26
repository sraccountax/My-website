  function termsChoice(days=30){
    const n=Number(days??30),known=[0,7,15,30,45,60],value=known.includes(n)?String(n):'custom';
    return {value,custom:value==='custom'?String(n):''};
  }
  function paymentTermsOptions(selected='30'){
    const options=[['0','Due on Receipt'],['7','Net 7'],['15','Net 15'],['30','Net 30'],['45','Net 45'],['60','Net 60'],['custom','Custom']];
    return options.map(([value,label])=>`<option value="${value}" ${String(selected)===value?'selected':''}>${label}</option>`).join('');
  }
