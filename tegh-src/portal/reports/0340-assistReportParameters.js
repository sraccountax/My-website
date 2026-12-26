  function assistReportParameters(context={}){
    const route=String(context.route||context.screen||''),reportId=({'financial-profit-loss':'report.profit_loss','profit-loss':'report.profit_loss','financial-balance-sheet':'report.balance_sheet','balance-sheet':'report.balance_sheet','financial-trial-balance':'report.trial_balance','trial-balance':'report.trial_balance','cash-flow':'report.cash_flow','ar-aging':'report.ar_aging','ap-aging':'report.ap_aging'})[route],range=context.dateRange||{};
    if(!reportId||!range.from)return null;
    return ['report.balance_sheet','report.ar_aging','report.ap_aging'].includes(reportId)?{reportId,asOf:range.to||range.from}:{reportId,mode:'custom',start:range.from,end:range.to||range.from};
  }
