  function setNativeSelectValue(select,value,notify=true){
    const setter=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value')?.set;
    if(setter)setter.call(select,value);else select.value=value;
    if(notify){select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}))}
  }
