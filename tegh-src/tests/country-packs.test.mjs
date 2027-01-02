// Q1 / P2b: the Canada and worldwide packs give every shared screen the same value its Canada / worldwide branch
// gave before P2b. Loads the real source chunks into two sandboxes: "old" has only the India pack (as after P2a),
// "new" has the India, Canada and worldwide packs. Each old expression is the code P2b replaced, word for word.
// usage: node tests/country-packs.test.mjs   (exit code 1 on any difference)
import fs from 'fs';import vm from 'vm';import path from 'path';import {fileURLToPath} from 'url';
const dir=path.join(path.dirname(fileURLToPath(import.meta.url)),'..','portal');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const base=['core/0002a-countryPacks.js','core/0243-ratePctLabel.js','india/0003a-indiaPack.js','canada/0192-canadaCompany.js','canada/0194-outsideCanada.js'];
const packs=['canada/0003b-canadaPack.js','world/0003c-worldPack.js'];
const companies={
  'Canada (ON)':{id:'c1',country:'Canada',province:'ON',edition:''},
  'no country':{id:'c1',country:'',edition:''},
  'United Kingdom':{id:'c1',country:'United Kingdom',edition:''},
  'United States':{id:'c1',country:'United States',edition:''},
  'India (not edition)':{id:'c1',country:'India',edition:''},
  'India edition':{id:'c1',country:'India',edition:'IN'},
  'no company':null
};
function sandbox(withPacks,company){
  const shown=[];
  const ctx={console,Set,Map,String,Number,Object,Array,JSON,RegExp,queueMicrotask,
    authCache:company?{companies:[company]}:{companies:[]},companyId:()=>company?.id||'',selectedCompanyIds:()=>company?[company.id]:[],
    showPage:(id,title)=>{shown.push(id+':'+title)},esc:s=>String(s),$$:()=>[],
    openPayrollHistory:()=>'canada-history',openWorldPayroll:t=>'world-'+t,openIndiaPayroll:t=>'india-'+t,
    INDIA_HIDDEN_ITEMS:new Set(),INDIA_PAYROLL_ITEMS:new Set(),api:()=>null,inRewrite:()=>{}};
  ctx.companyAccess=a=>(a?.companies||[])[0]||null;
  ctx.indiaEdition=()=>{const c=company;return (c?c.edition:'')==='IN'};
  vm.createContext(ctx);
  // the chunks share one scope in the built file; join them the same way
  const rate=withPacks?read('core/0243-ratePctLabel.js'):fs.readFileSync(path.join(dir,'..','tests','fixtures','pre-p2b-0243-ratePctLabel.js'),'utf8'); // before: the file as it was before P2b
  const src=[read(base[0]),rate,read('india/0003a-indiaPack.js'),...(withPacks?packs.map(read):[]),...base.slice(3).map(read)].join('\n')+
    '\n;globalThis.__api={countryValue,countryHook,teghCountryPacks,canadaCompany,outsideCanada,caOnly,countryIsCanada,countryCodeOf,provinceFieldHtml,'+
    (withPacks?'countryScreenBlocked,countryRule,countryCodeRule':'')+'};';
  vm.runInContext(src,ctx);return {...ctx.__api,shown};
}
const worldTax='It can hold one tax or several. Each tax has its own rate and posts to the GL account you choose, so each tax stays separate.';
const cases=[
  ['salesTaxName',o=>o.canadaCompany()?'GST/HST':o.countryValue('salesTaxName','sales tax'),n=>n.countryValue('salesTaxName','sales tax')],
  ['dashboard tile word',o=>o.canadaCompany()?'GST/HST':'Sales tax',n=>n.countryValue('salesTaxTileWord','Sales tax')],
  ['inventory standard',o=>o.canadaCompany()?'Under ASPE Section 3031 and IFRS (IAS 2)':o.countryValue('inventoryStandard','')||'fallback',n=>n.countryValue('inventoryStandard','')||'fallback'],
  ['payroll source',o=>o.canadaCompany()?o.openPayrollHistoryResult:'world',n=>n.countryHook('openPayrollSource')?'canada':'world',true],
  ['review copy has GIFI',o=>o.countryIsCanada(o.companyAccessCountry()),n=>/GIFI/.test(n.countryValue('reviewBooksCopy','x'))],
  ['setup details copy Canadian',o=>o.countryIsCanada(o.companyAccessCountry()),n=>n.countryValue('setupDetailsCopy','x')!=='x'],
  ['tax codes copy worldwide',o=>o.outsideCanada(),n=>n.countryValue('setupTaxCodesCopy','canada')!=='canada'],
  ['GIFI mapping copy hidden',o=>o.outsideCanada(),n=>n.countryValue('setupGifiCopy',', GIFI mapping')===''],
  ['empty tax codes note',o=>o.outsideCanada(),n=>n.countryValue('emptyTaxCodesNote',false)],
  ['tax code intro Canadian',o=>o.countryIsCanada(o.companyAccessCountry()),n=>n.countryValue('taxCodeIntro',worldTax)!==worldTax],
  ['GIFI/CRA menu items shown',o=>o.canadaCompany(),n=>!n.teghCountryPacks.itemOutsidePack('GIFI Report')&&!n.teghCountryPacks.itemOutsidePack('CRA Remittance')],
  ['GIFI report listed',o=>o.canadaCompany(),n=>!n.teghCountryPacks.reportOutsidePack('GIFI Report')&&!n.teghCountryPacks.reportOutsidePack('GST/HST/PST Summary')],
  ...['Tax codes','Tax Code Report','Payroll updates','Sales tax rates','GIFI Report'].map(t=>['screen blocked: '+t,o=>{const r=o.caOnly(t);return r+' '+o.shown.join('|')},n=>{const r=n.countryScreenBlocked(t);return r+' '+n.shown.join('|')}])
];
// form / address rules: the country typed in a form, not the company
const formCountries=['Canada','canada','CA','','United Kingdom','India','US','Ontario?'];
let fails=0,checks=0;
for(const [label,company] of Object.entries(companies)){
  const o=sandbox(false,company),n=sandbox(true,company);
  o.companyAccessCountry=()=>o.companyAccessResult??(company?.country||'Canada');
  for(const [name,oldF,newF,special] of cases){
    let a=oldF(o),b=newF(n);if(special){a=o.canadaCompany()?'canada':'world'}
    checks++;if(String(a)!==String(b)){fails++;console.log(`FAIL ${label} · ${name}: before ${JSON.stringify(a)} after ${JSON.stringify(b)}`)}
    o.shown.length=0;n.shown.length=0;
  }
  if(label==='Canada (ON)')for(const c of formCountries){
    const checksF=[['provincialTax',o.countryIsCanada(c),n.countryRule(c,'provincialTax',false)],['aspe',o.countryIsCanada(c),n.countryRule(c,'aspe',false)],
      ['province field',o.provinceFieldHtml(c,'ON',true,false),n.provinceFieldHtml(c,'ON',true,false)]];
    for(const code of ['CA','ca','','GB','IN','US'])checksF.push(['code '+code,code==='CA',n.countryCodeRule(code,'provincialTax',false)]);
    for(const [k,a,b] of checksF){checks++;if(String(a)!==String(b)){fails++;console.log(`FAIL form "${c}" · ${k}: before ${JSON.stringify(a)} after ${JSON.stringify(b)}`)}}
  }
  // the active pack, for the record
  console.log(`${label}: active pack ${n.teghCountryPacks.active()?.id||'none'}; canadaCompany ${o.canadaCompany()}, outsideCanada ${o.outsideCanada()}`);
}
console.log(`${checks} checks, ${fails} differences`);process.exit(fails?1:0);
