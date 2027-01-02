  // R192: screens built for Canadian rules (CRA payroll, provincial tax codes, GIFI) are not opened in an India company,
  // whichever way they are reached (search, links, Tegh Assist); the page says where the India equivalent is.
  // R220 W-07: GIFI and CRA remittance records are Canadian (CRA T2 / source deductions). Outside Canada they are hidden,
  // and the standard GIFI codes are not written to the accounts of a company in another country.
  function canadaCompany(){const c=companyAccess(authCache);return !c||countryIsCanada(c.country||'Canada')}
