  function gifiStatementForType(type){return ['asset','liability','equity'].includes(String(type||''))?'Balance Sheet':'Income Statement'}
