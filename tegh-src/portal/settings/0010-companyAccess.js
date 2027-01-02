  const companyAccess = a => (a?.companies||[]).find(c=>c.id===companyId())||(a?.companies||[])[0]||null;
