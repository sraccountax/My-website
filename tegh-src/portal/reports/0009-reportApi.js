  async function reportApi(route,opt={},arrays=[],objects=[]){
    if(!isConsolidated()||opt.companyId)return api(route,opt);
    const ids=selectedCompanyIds(),results=await Promise.all(ids.map(id=>api(route,{...opt,companyId:id}))),out={...results[0]};
    for(const key of arrays)out[key]=results.flatMap((result,index)=>(result?.[key]||[]).map(item=>({...item,companyId:ids[index],companyShort:coLabel(ids[index]).short,companyName:coLabel(ids[index]).name})));
    for(const key of objects)out[key]=Object.assign({},...results.map(result=>result?.[key]||{}));
    return out;
  }
