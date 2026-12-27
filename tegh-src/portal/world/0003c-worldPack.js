  // P2b: the worldwide pack, for a company with a country other than Canada that is not on the India edition (as
  // outsideCanada() decided before P2b; the India pack is registered first). Its values are the worldwide branches.
  teghCountryPacks.register({id:'WORLD',matches:()=>{let co=null;try{co=companyAccess(authCache)}catch{}return !!co?.country&&!countryIsCanada(co.country)},
    blocksScreen:title=>caOnly(title),emptyTaxCodesNote:true,setupGifiCopy:'',
    setupTaxCodesCopy:'Set up the taxes you charge and pay (VAT, sales tax…), their rates, regions and GL accounts.'
  });
