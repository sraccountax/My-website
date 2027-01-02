const fs=require('fs'),path=require('path'),postcss=require('postcss');
const [base,cur]=process.argv.slice(2);
const RE=new RegExp(fs.readFileSync('restore-state.js','utf8').match(/const RE=\/(.*)\/i;/)[1],'i');
const html=fs.readFileSync('/home/user/My-website/tegh-src/pages/app.html','utf8');
const order=[...html.matchAll(/assets\/([\w.-]+\.css)/g)].map(m=>m[1]);
const L=(r,p)=>r.nodes.find(n=>n.type==='atrule'&&n.name==='layer'&&n.params.trim()===p);
const info=n=>{const props=new Set(),toks=new Set(),sel=[];const w=r=>{sel.push(r.selector);r.each(d=>{if(d.type==='decl')props.add(d.prop.replace(/-(top|right|bottom|left|inline|block|start|end|x|y)+/g,''))});
  r.selectors.forEach(s=>{const last=s.split(/[\s>+~]+/).pop();(last.match(/[.#][\w-]+|\[[\w-]+/g)||[]).forEach(t=>toks.add(t));(last.match(/^[a-z]+/)||[]).forEach(t=>toks.add(t))})};
  if(n.type==='rule')w(n);else n.walkRules(w);return{props,toks,sel:sel.join(' | ')}};
const all=[];
for(const f of order){const bp=path.join(base,f);if(!fs.existsSync(bp))continue;const br=postcss.parse(fs.readFileSync(bp,'utf8'));const bov=L(br,'tegh-overrides.stack');if(!bov)continue;
  const cr=postcss.parse(fs.readFileSync(path.join(cur,f),'utf8'));const ov=L(cr,'tegh-overrides.stack');const keep=new Set(ov?ov.nodes.map(n=>n.toString()):[]);
  bov.nodes.filter(n=>n.type!=='comment').forEach(n=>{const i=info(n);all.push({f,kept:keep.has(n.toString()),state:RE.test(i.sel),...i})})}
const ret=all.filter(u=>!u.kept&&u.state);let extra=new Set();
all.forEach((b,j)=>{if(b.kept||b.state)return;for(let k=0;k<j;k++){const a=all[k];if(a.kept||!a.state)continue;
  if([...a.props].some(p=>b.props.has(p))&&[...a.toks].some(t=>b.toks.has(t))){extra.add(j);break}}});
console.log('units',all.length,'returned',ret.length,'later folded units that may interact',extra.size);
[...extra].slice(0,15).forEach(j=>console.log(' ',all[j].f,all[j].sel.slice(0,140)));
fs.writeFileSync('../l5r/extra.json',JSON.stringify([...extra].map(j=>all[j].sel)));
// closure: keep adding later folded units that interact with any returned unit
const R=new Set(all.map((u,i)=>(!u.kept&&u.state)?i:-1).filter(i=>i>=0));let grew=true;
while(grew){grew=false;all.forEach((b,j)=>{if(b.kept||R.has(j))return;for(const k of R){if(k>=j)continue;const a=all[k];
  if([...a.props].some(p=>b.props.has(p))&&[...a.toks].some(t=>b.toks.has(t))){R.add(j);grew=true;break}}})}
console.log('closure returned',R.size,'still folded',all.filter((u,i)=>!u.kept&&!R.has(i)).length);
fs.writeFileSync('../l5r/closure.json',JSON.stringify([...R].map(i=>all[i].sel)));
