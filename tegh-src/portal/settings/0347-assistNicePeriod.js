  function assistNicePeriod(data={}){
    const period=data.period||{},asOf=data.asOf||period.asOf,start=period.start||data.start||data.from||data.periodStart||data.horizonStart,end=period.end||data.end||data.to||data.periodEnd||data.horizonEnd;
    if(asOf)return `As of ${assistNiceDate(asOf)}`;if(start&&end)return start===end?assistNiceDate(start):`${assistNiceDate(start)} – ${assistNiceDate(end)}`;return '';
  }
