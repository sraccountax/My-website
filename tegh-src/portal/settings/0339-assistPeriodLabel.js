  function assistPeriodLabel(data={}){
    const period=data.period||{},asOf=data.asOf||period.asOf,start=period.start||data.start||data.from||data.periodStart,end=period.end||data.end||data.to||data.periodEnd;
    return asOf?`As of ${asOf}`:start&&end?`${start} to ${end}`:'';
  }
