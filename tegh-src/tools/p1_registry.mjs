// P1: move the menus table and the direct route table into per-area registrations, without changing any handler.
// Input: the R226 portal file. Output: the transformed file (to be split with @area markers) and a JSON report.
// usage: node p1_registry.mjs <in.js> <out.js> <report.json>
import fs from 'fs';import {createRequire} from 'module';
const require=createRequire(new URL('./node/package.json',import.meta.url));const acorn=require('acorn');
const [inFile,outFile,reportFile]=process.argv.slice(2);const src=fs.readFileSync(inFile,'utf8');
const ast=acorn.parse(src,{ecmaVersion:'latest',sourceType:'script',locations:true});
const text=n=>src.slice(n.start,n.end);const keyOf=p=>p.key.type==='Identifier'?p.key.name:p.key.value;
function walk(n,f,parent){if(!n||typeof n.type!=='string')return;if(f(n,parent)===false)return;for(const k in n){const v=n[k];if(Array.isArray(v))v.forEach(x=>walk(x,f,n));else if(v&&typeof v.type==='string')walk(v,f,n)}}
// 1. The menus declaration, its block, and the push statements right after it.
let menusDecl=null,menusBlock=null;
walk(ast,(n,parent)=>{if(menusDecl)return false;if((n.type==='BlockStatement'||n.type==='Program')&&n.body){for(const s of n.body)if(s.type==='VariableDeclaration'&&s.declarations.length===1&&s.declarations[0].id.name==='menus'&&s.declarations[0].init?.type==='ObjectExpression'){menusDecl=s;menusBlock=n;return false}}});
if(!menusDecl)throw Error('menus not found');
const i0=menusBlock.body.indexOf(menusDecl);const pushes=[];
for(let i=i0+1;i<menusBlock.body.length;i++){const s=menusBlock.body[i];const e=s.expression;
  if(s.type==='ExpressionStatement'&&e?.type==='CallExpression'&&e.callee.type==='MemberExpression'&&e.callee.property.name==='push'&&e.callee.object.type==='MemberExpression'&&e.callee.object.object.name==='menus'){pushes.push({module:e.callee.object.property.value??e.callee.object.property.name,items:e.arguments.map(text),stmt:s})}else break}
const MODULE_AREA={'Dashboard':'dashboard','Receivables':'sales','Payables':'purchases','Payroll':'payroll-world','Banking':'banking','General ledger':'ledger','Inventory':'inventory','Advanced accounting':'advanced','Reports':'reports','My account':'settings'};
const order=menusDecl.declarations[0].init.properties.map(keyOf);
const menuBlocks=[];for(const p of menusDecl.declarations[0].init.properties){const m=keyOf(p);const items=p.value.elements.map(text);
  const extra=pushes.filter(x=>x.module===m).flatMap(x=>x.items);menuBlocks.push({module:m,area:MODULE_AREA[m]||'shell',items:[...items,...extra],original:items.length,pushed:extra.length})}
for(const x of pushes)if(!order.includes(x.module))throw Error('push to unknown module '+x.module);
// 2. The direct route table (the object named direct inside restoreHistoryRoute).
let routeFn=null;walk(ast,n=>{if(routeFn)return false;if(n.type==='FunctionDeclaration'&&n.id?.name==='restoreHistoryRoute'){routeFn=n;return false}});
let directDecl=null;walk(routeFn,n=>{if(directDecl)return false;if(n.type==='VariableDeclaration'&&n.declarations.length===1&&n.declarations[0].id.name==='direct'&&n.declarations[0].init?.type==='ObjectExpression'){directDecl=n;return false}});
if(!directDecl)throw Error('direct not found');
const props=directDecl.declarations[0].init.properties;const last=new Map();props.forEach((p,i)=>last.set(keyOf(p),i));
const dropped=props.map((p,i)=>last.get(keyOf(p))!==i?keyOf(p):null).filter(Boolean);
// The owning area of a route is the area of the function its handler calls first (from the P0 manifest).
const manifest=JSON.parse(fs.readFileSync(new URL('../portal/manifest.json',import.meta.url),'utf8'));const owner={};for(const c of manifest.chunks)for(const d of c.declarations)owner[d]??=c.area;
const routeArea=p=>{const m=text(p.value).match(/=>\s*\(?\s*([A-Za-z_$][\w$]*)\s*\(/);return (m&&owner[m[1]])||'shell'};
const routes={};props.forEach((p,i)=>{if(last.get(keyOf(p))!==i)return;const a=routeArea(p);(routes[a]=routes[a]||[]).push(text(p))});
// 3. Write the new file. Registrations are top-level statements with an @area marker line (the splitter files them).
const ind='  ';let out=src;
const registryCore=`${ind}/* @area core: P1 registries. Areas add their menu items and routes; the shell reads them. */\n${ind}const teghMenuRegistry=(()=>{const items=new Map();return {add(module,list){if(!items.has(module))items.set(module,[]);items.get(module).push(...list)},build(order){const menus={};for(const m of order)menus[m]=items.get(m)||[];for(const [m,list] of items)if(!(m in menus))menus[m]=list;return menus}}})();\n${ind}const teghRouteRegistry=(()=>{const table={};return {add(routes){Object.assign(table,routes)},table(){return table}}})();\n`;
const menuAdds=menuBlocks.map(b=>`${ind}/* @area ${b.area}: ${b.module} menu items (P1 registry) */\n${ind}teghMenuRegistry.add(${JSON.stringify(b.module)},[\n${ind}  ${b.items.join(',\n'+ind+'  ')}\n${ind}]);\n`).join('');
const menusNew=`${ind}/* @area shell: the menus, in the original module order */\n${ind}const menus=teghMenuRegistry.build(${JSON.stringify(order)});`;
const routeAdds=Object.entries(routes).map(([a,list])=>`${ind}/* @area ${a}: routes (P1 registry) */\n${ind}teghRouteRegistry.add({\n${ind}  ${list.join(',\n'+ind+'  ')}\n${ind}});\n`).join('');
// Replace from the end of the file backwards so earlier offsets stay valid.
const edits=[];
edits.push({start:directDecl.start,end:directDecl.end,with:'const direct=teghRouteRegistry.table();'});
const lineStart=pos=>src.lastIndexOf('\n',pos-1)+1;
edits.push({start:lineStart(routeFn.start),end:lineStart(routeFn.start),with:routeAdds});
const menusEnd=pushes.length?pushes[pushes.length-1].stmt.end:menusDecl.end;
edits.push({start:lineStart(menusDecl.start),end:menusEnd,with:registryCore+menuAdds+menusNew});
edits.sort((a,b)=>b.start-a.start);for(const e of edits)out=out.slice(0,e.start)+e.with+out.slice(e.end);
fs.writeFileSync(outFile,out);
const report={menuModules:menuBlocks.map(b=>({module:b.module,area:b.area,items:b.items.length,pushed:b.pushed})),routes:Object.fromEntries(Object.entries(routes).map(([a,l])=>[a,l.length])),routeTotal:props.length,routeKept:Object.values(routes).reduce((s,l)=>s+l.length,0),duplicateKeysDropped:dropped};
fs.writeFileSync(reportFile,JSON.stringify(report,null,1));console.log(JSON.stringify(report));
