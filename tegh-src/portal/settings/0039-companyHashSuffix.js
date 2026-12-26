  // R168: the address also names this tab's company (co=), so a copied link or a screen opened in a new tab shows the
  // same company. The server still checks access to that company on every request.
  function companyHashSuffix(){const ids=selectedCompanyIds();return ids.length?`&co=${ids.map(encodeURIComponent).join(',')}`:''}
