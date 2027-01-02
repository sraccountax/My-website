  function nativeAgentDefaultPeriod(){const value=new Date;value.setUTCDate(1);value.setUTCMonth(value.getUTCMonth()-1);return value.toISOString().slice(0,7)}
