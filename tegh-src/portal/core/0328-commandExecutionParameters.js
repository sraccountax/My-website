  // Keep navigation context separate from the action's strictly validated payload.
  function commandExecutionParameters(action,source={}){
    const values={...source},properties=action?.parameter_schema?.properties||{},result={};
    values.accountId??=values.bankAccountId;
    values.periodStart??=values.period?.start;
    values.periodEnd??=values.period?.end;
    values.bankTransactionIds??=values.targetIds;
    for(const [name,definition] of Object.entries(properties)){
      let value=values[name];if(value===undefined||value===null||value==='')continue;
      if(definition.type==='array'){if(!Array.isArray(value))throw new Error(`${titleCasePhrase(name)} must come from a selected record list.`);value=[...new Set(value.map(String))]}
      if(definition.type==='integer'){value=Number(value);if(!Number.isSafeInteger(value))throw new Error(`${titleCasePhrase(name)} must be a whole number.`)}
      if(definition.type==='boolean'&&typeof value!=='boolean')throw new Error(`${titleCasePhrase(name)} must be Yes or No.`);
      if(definition.enum&&!definition.enum.includes(value))throw new Error(`${titleCasePhrase(name)} is not an available choice.`);
      if(definition.minimum!==undefined&&value<definition.minimum||definition.maximum!==undefined&&value>definition.maximum)throw new Error(`${titleCasePhrase(name)} is outside the permitted range.`);
      result[name]=value;
    }
    for(const [from,to] of [['periodStart','periodEnd'],['start','end'],['from','to']])if(result[from]&&result[to]&&result[from]>result[to])throw new Error('The start date must be on or before the end date.');
    return result;
  }
