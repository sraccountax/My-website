  function r157StartBankImport(){
    try{localStorage.setItem(`tegh-r157-bank-start:${companyId()}`,'opened')}catch{}
    if(experienceMode()==='owner')openGuidedStatementUploadModal();else openBankImports();
  }

