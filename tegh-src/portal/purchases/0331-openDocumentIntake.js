  async function openDocumentIntake(options={}){
    try{return (await nativeAPARModule()).openDocumentIntake(nativeAPARAdapter(),options)}
    catch(error){toast('Document Intake unavailable',userFacingError(error),'error')}
  }
  async function openCollectionDrafts(options={}){
    try{return (await nativeAPARModule()).openCollectionDrafts(nativeAPARAdapter(),options)}
    catch(error){toast('Collection Drafts unavailable',userFacingError(error),'error')}
  }

