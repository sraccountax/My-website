  const isConsolidated = () => selectedCompanyIds().length>1;
  // R153: with several companies selected, reports load each company and label every line with its short name (Company Details › Short Name).
  const coLabel=id=>{const company=(authCache?.companies||[]).find(row=>String(row.id)===String(id));return {short:String(company?.shortName||company?.name||'Company'),name:String(company?.name||'')}};
  const coHead=()=>isConsolidated()?'<th scope="col" class="r153-co" title="Company">Co.</th>':'';
  const coCell=row=>{if(!isConsolidated())return'';const label=coLabel(row?.companyId);return `<td class="r153-co" data-label="Company" title="${esc(label.name||row?.companyName||'')}">${esc(row?.companyShort||label.short)}</td>`};
