  // R137: Tax Codes. A code (picked on invoices, vendor invoices and expenses)
  // holds one or more named taxes, each with its own rate and GL accounts. A
  // code linked to a province is the default for customers in that province.
  // R137: tax code picker for vendor invoices and expenses (tax-code mode).
  // R138: bank posting screens in tax-code mode offer the company's tax codes
  // ("CODE:<id>", tax included in the bank amount) instead of GST/PST choices.
  function taxCodeLabel(c){return `${c.code} · ${c.name}${/%/.test(c.name||'')?'':` (${taxRatePctText(c.totalRateMpct)}%)`}`}
