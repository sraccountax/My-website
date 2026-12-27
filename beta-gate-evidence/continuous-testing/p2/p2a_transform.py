# P2a: move the India edition checks out of shared screens into the India pack. Moves only: each shared site asks the
# active country pack; the India pack returns what the India branch returned before; no pack keeps the shared branch.
import json, os, sys
P = '/home/user/My-website/tegh-src/portal'
def rd(f): return open(os.path.join(P, f), encoding='utf-8').read()
def wr(f, s): open(os.path.join(P, f), 'w', encoding='utf-8').write(s)
def rep(f, old, new, n=1):
    s = rd(f); c = s.count(old)
    assert c == n, (f, c, old[:90])
    wr(f, s.replace(old, new))

# ---------- shared screens ----------
F = 'purchases/0264-openExpenseVouchers.js'
rep(F, "indiaEdition()?'Record an expense manually or book a pending imported withdrawal.':'Record an expense manually or book a pending imported withdrawal with clear GST/HST and PST treatment.'",
       "countryValue('expenseIntro','Record an expense manually or book a pending imported withdrawal with clear GST/HST and PST treatment.')")
rep(F, "${indiaEdition()?'GST':'GST/HST'}", "${countryValue('expenseTaxHeading','GST/HST')}")
rep(F, "${indiaEdition()?'':'<th class=\"srp-money\">PST</th>'}", "${countryValue('expensePstColumn',true)?'<th class=\"srp-money\">PST</th>':''}")
rep(F, "${indiaEdition()?'':`<td class=\"srp-money\">${money(Number(x.payload?.pstCents||0),x.payload?.currency||currency)}</td>`}",
       "${countryValue('expensePstColumn',true)?`<td class=\"srp-money\">${money(Number(x.payload?.pstCents||0),x.payload?.currency||currency)}</td>`:''}")
rep(F, "${indiaEdition()?'':`<td class=\"srp-money\">${money(x.foreignPstCents??(x.pstCents||0),x.currency||currency)}</td>`}",
       "${countryValue('expensePstColumn',true)?`<td class=\"srp-money\">${money(x.foreignPstCents??(x.pstCents||0),x.currency||currency)}</td>`:''}")
rep(F, "${indiaEdition()?'GST on an expense is recorded through a vendor invoice with its GST code; an expense here carries no input tax credit.':'For non-recoverable PST, Tegh includes PST in the expense cost. Recoverable GST/HST and configured recoverable PST post to their tax control accounts.'}",
       "${countryValue('expenseTaxNote','For non-recoverable PST, Tegh includes PST in the expense cost. Recoverable GST/HST and configured recoverable PST post to their tax control accounts.')}")

rep('purchases/0237-purchaseTaxCodeField.js',
    "(indiaEdition()?'Choose the GST code on this bill: CGST and SGST from a supplier in your state, IGST from another state.':'Choose the taxes on this bill, for example GST only for a supplier who charged no PST.')",
    "countryValue('billTaxCodeHint','Choose the taxes on this bill, for example GST only for a supplier who charged no PST.')")

rep('guided/0133-openGuidedCashPosition.js', "indiaEdition()?'Your GST position':'Your sales tax position'", "countryValue('taxSummaryDesc','Your sales tax position')")
F = 'guided/0103-experienceModeUser.js'
rep(F, "function guidedAllowed(){if(indiaEdition())return false;", "function guidedAllowed(){if(countryValue('guidedBlocked',false))return false;")
rep(F, "const where=indiaEdition()?'India companies':(co?.country?`Companies in ${co.country}`:'Companies outside Canada')",
       "const where=countryValue('guidedBlockedWhere','')||(co?.country?`Companies in ${co.country}`:'Companies outside Canada')")

rep('shell/0064-showPage.js', "if(indiaEdition()&&!showPage.inSwept){showPage.inSwept=true;queueMicrotask(()=>inRewrite(document.body))} // R192: wording already on the page before the India observer saw it",
    "countryValue('beforePageShown',null); // R192 (P2a: in the India pack): wording already on the page before the India observer saw it")
F = 'shell/0097-menuItemAllowed.js'
rep(F, "    if(indiaEdition()&&(INDIA_HIDDEN_ITEMS.has(name)||(module==='Payroll'&&!INDIA_PAYROLL_ITEMS.has(name))))return false;\n",
       "    if(countryValue('hidesMenuItem',false,module,name))return false; // P2a: the active pack hides the items that do not apply\n")
rep(F, "    if((name==='Tax Set-up'||name==='India Masters'||name==='India Home'||name==='India Help'||name==='TDS and TCS')&&!indiaEdition())return false; // IN-2, IN-6\n    if((name==='GST Summary'||name==='GST Returns')&&!indiaEdition())return false; // IN-3, IN-4\n",
       "    if(teghCountryPacks.itemOutsidePack(name))return false; // IN-2, IN-3, IN-4, IN-6 (P2a): a pack's own items only in that pack\n")
rep('shell/0212-installSidebarSearch.js', "indiaEdition()?'IN':'CA',companyId()", "countryValue('edition','CA'),companyId()")

F = 'settings/0221-standardPeriod.js'
rep(F, "const fy=indiaEdition()?'financial year':'fiscal year',F=indiaEdition()?'Financial year':'Fiscal year',d=v=>indiaEdition()?`${v.slice(8,10)}-${v.slice(5,7)}-${v.slice(0,4)}`:v;",
       "const fy=countryValue('yearWord','fiscal year'),F=countryValue('YearWord','Fiscal year'),d=v=>countryValue('periodDate',v,v);")
F = 'settings/0185-openCompanySetup.js'
s = rd(F); a = s.index("    if(indiaEdition()){ // IN-7a"); b = s.index("      return;\n    }\n", a) + len("      return;\n    }\n")
block = s[a:b]
wr(F, s[:a] + "    if(countryValue('renderCompanySetup',false,body))return; // IN-7a (P2a: in the India pack): the India set-up cards\n" + s[b:])
inner = block.split('\n', 1)[1].rsplit("      return;\n    }\n", 1)[0]
assert 'indiaEdition' not in inner and 'canEdit' not in inner and 'access' not in inner
rep('settings/0197-openCompanyDetails.js', "if(indiaEdition())return openIndiaCompanyDetails(targetCompanyId);", "{const packOpen=countryHook('openCompanyDetails');if(packOpen)return packOpen(targetCompanyId)}")

rep('inventory/0277-openProducts.js', "indiaEdition()?'Under Ind AS 2 (and AS 2)':/united states", "countryValue('inventoryStandard','')||(/united states")
s = rd('inventory/0277-openProducts.js'); k = s.index("countryValue('inventoryStandard','')||(/united states"); e = s.index("'Under IFRS (IAS 2)'", k) + len("'Under IFRS (IAS 2)'")
wr('inventory/0277-openProducts.js', s[:e] + ')' + s[e:])
rep('reports/0193-gifiCanadaOnly.js', "if(indiaEdition()||canadaCompany())return false;", "if(countryValue('ownTaxScreens',false)||canadaCompany())return false;")
F = 'reports/0257-openFinancialAccounts.js'
s = rd(F); k = s.index("const subtypes=indiaEdition()?"); arr0 = k + len("const subtypes=indiaEdition()?")
# India array ends at "]]:[[" ; the shared array follows to "]];"
m1 = s.index("]]:[[", arr0); india_arr = s[arr0:m1 + 2]; m2 = s.index("]];", m1); shared = s[m1 + 3:m2 + 2]
wr(F, s[:k] + "const subtypes=countryValue('bankSubtypes'," + shared + ");" + s[m2 + 3:])
rep('reports/0132-dashboardForecastChartMarkup.js',
    "&&!(item.india&&!indiaEdition())&&!(indiaEdition()&&(INDIA_HIDDEN_ITEMS.has(item.name)||item.group==='Payroll'||item.group==='Tax Reports'))",
    "&&!(item.india&&!countryValue('indiaReports',false))&&!countryValue('hidesReport',false,item)")
rep('dashboard/0131-openClientDashboardDemo.js', "if(!t||indiaEdition())return [];", "if(!t||!countryValue('salesTaxTile',true))return [];")

rep('core/0279-VOID_SOURCE_TYPES.js', "return indiaEdition()?openIndiaPayroll('registers'):openWorldPayroll('register');", "{const packOpen=countryHook('openPayrollRegister');return packOpen?packOpen():openWorldPayroll('register')}")
rep('core/0004-money.js', "const date = value => {if(indiaEdition()){const raw=String(value??'').trim().slice(0,10);if(/^\\d{4}-\\d{2}-\\d{2}$/.test(raw))return `${raw.slice(8,10)}-${raw.slice(5,7)}-${raw.slice(0,4)}`}return displayDate(",
    "const date = value => {const packDate=countryValue('shortDate',undefined,value);if(packDate!==undefined)return packDate;return displayDate(")
F = 'core/0194-outsideCanada.js'
rep(F, "function outsideCanada(){if(indiaEdition())return false;", "function outsideCanada(){if(countryValue('ownTaxScreens',false))return false;")
rep(F, "function caOnly(title){if(!indiaEdition()){", "function caOnly(title){if(!countryValue('ownTaxScreens',false)){")
rep('core/0245-locationFieldsHtml.js', "else if(indiaEdition())country='India'}", "else if(countryValue('defaultCountry',''))country=countryValue('defaultCountry','')}")
rep('core/0247-accountingNotePdf.js', "const gst=codesMode&&indiaEdition()?await api('india/gst/context',{noCache:true}).catch(()=>null):null;",
    "const gst=codesMode&&countryHook('noteTaxContext')?await countryHook('noteTaxContext')():null;")
F = 'core/0373-init.js'
rep(F, "isIndiaEdition:()=>indiaEdition(),", "isIndiaEdition:()=>countryValue('edition','CA')==='IN',")
rep(F, "salesTaxName:()=>canadaCompany()?'GST/HST':indiaEdition()?'GST':'sales tax',", "salesTaxName:()=>canadaCompany()?'GST/HST':countryValue('salesTaxName','sales tax'),")
F = 'core/0011-baseCur.js'
for key in ['company', 'tax', 'banks']:
    s = rd(F); tag = key + ":{title:"; k = s.index(tag); g = s.index("get lead(){return indiaEdition()?", k) + len("get lead(){return indiaEdition()?")
    q1 = s.index("':'", g); india_txt = s[g:q1 + 1]; q2 = s.index("'}", q1 + 3); shared_txt = s[q1 + 2:q2 + 1]
    globals()['lead_' + key] = india_txt
    wr(F, s[:g - len("indiaEdition()?")] + f"countryValue('setupLead_{key}',{shared_txt})" + s[q2 + 1:])
rep('core/0041-openInNewTab.js', "dataset.teghEdition=indiaEdition()?'IN':'CA';", "dataset.teghEdition=countryValue('edition','CA');")
rep('core/0345-commandParameterForm.js', "label=(name==='province'&&indiaEdition()?'State':'')||", "label=(name==='province'&&countryValue('provinceLabel','')||'')||")

# ---------- the pack interface (core) and the India pack ----------
wr('core/0002a-countryPacks.js', """  // P2a: country packs. A pack is {id, matches(), items:Set, ...values}. Shared screens ask the active pack with
  // countryValue(key, fallback, ...args): a function value is called with args, any other value is returned as it is;
  // with no active pack, or a pack without the key, the shared fallback is used. Shared code makes no country check itself.
  const teghCountryPacks=(()=>{const packs=[];return{
    register(pack){packs.push(pack);return pack},
    active(){return packs.find(pack=>pack.matches())||null},
    list(){return packs.slice()},
    // a menu item that belongs to a pack is shown only while that pack is active
    itemOutsidePack(name){const owner=packs.find(pack=>pack.items?.has(name));return !!owner&&owner!==this.active()}
  }})();
  function countryHook(key){const pack=teghCountryPacks.active();return pack&&typeof pack[key]==='function'?pack[key]:null} // the pack's own function, for openers whose result is returned
  function countryValue(key,fallback,...args){const pack=teghCountryPacks.active();if(!pack||!(key in pack))return fallback;const value=pack[key];return typeof value==='function'?value(...args):value}
""")
wr('india/0003a-indiaPack.js', """  // P2a: the India edition pack. Each value is what the India branch of a shared screen returned before P2a.
  teghCountryPacks.register({id:'IN',matches:()=>indiaEdition(),
    items:new Set(['Tax Set-up','India Masters','India Home','India Help','TDS and TCS','GST Summary','GST Returns']),
    edition:'IN',defaultCountry:'India',provinceLabel:'State',salesTaxName:'GST',yearWord:'financial year',YearWord:'Financial year',
    ownTaxScreens:true,guidedBlocked:true,guidedBlockedWhere:'India companies',indiaReports:true,salesTaxTile:false,expensePstColumn:false,
    expenseIntro:'Record an expense manually or book a pending imported withdrawal.',expenseTaxHeading:'GST',
    expenseTaxNote:'GST on an expense is recorded through a vendor invoice with its GST code; an expense here carries no input tax credit.',
    billTaxCodeHint:'Choose the GST code on this bill: CGST and SGST from a supplier in your state, IGST from another state.',
    taxSummaryDesc:'Your GST position',inventoryStandard:'Under Ind AS 2 (and AS 2)',
    setupLead_company:""" + lead_company + """,setupLead_tax:""" + lead_tax + """,setupLead_banks:""" + lead_banks + """,
    bankSubtypes:()=>""" + india_arr + """,
    hidesMenuItem:(module,name)=>INDIA_HIDDEN_ITEMS.has(name)||(module==='Payroll'&&!INDIA_PAYROLL_ITEMS.has(name)),
    hidesReport:item=>INDIA_HIDDEN_ITEMS.has(item.name)||item.group==='Payroll'||item.group==='Tax Reports',
    shortDate:value=>{const raw=String(value??'').trim().slice(0,10);if(/^\\d{4}-\\d{2}-\\d{2}$/.test(raw))return `${raw.slice(8,10)}-${raw.slice(5,7)}-${raw.slice(0,4)}`;return undefined},
    periodDate:v=>`${v.slice(8,10)}-${v.slice(5,7)}-${v.slice(0,4)}`,
    beforePageShown:()=>{if(!showPage.inSwept){showPage.inSwept=true;queueMicrotask(()=>inRewrite(document.body))}},
    noteTaxContext:()=>api('india/gst/context',{noCache:true}).catch(()=>null),
    openPayrollRegister:()=>openIndiaPayroll('registers'),
    openCompanyDetails:targetCompanyId=>openIndiaCompanyDetails(targetCompanyId),
    renderCompanySetup:body=>{
""" + inner + """      return true;
    }
  });
""")

m = json.load(open(os.path.join(P, 'manifest.json')))
files = [c['file'] for c in m['chunks']]
i = files.index('core/0002-_.js'); m['chunks'].insert(i + 1, {'file': 'core/0002a-countryPacks.js', 'area': 'core', 'declarations': ['teghCountryPacks', 'countryHook', 'countryValue']})
files = [c['file'] for c in m['chunks']]
i = files.index('india/0003-indiaEdition.js'); m['chunks'].insert(i + 1, {'file': 'india/0003a-indiaPack.js', 'area': 'india', 'declarations': []})
json.dump(m, open(os.path.join(P, 'manifest.json'), 'w'), indent=1, ensure_ascii=False); open(os.path.join(P, 'manifest.json'), 'a').write('\n')
print('done')
