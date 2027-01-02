// Put back into tegh-overrides.stack every folded unit whose selectors depend on a state the fold probe never exercised
// (hover, focus, active, open menus/details, modals and scrims, drawers, checked, :has()).
// usage: node restore-state.js BASEDIR CURDIR OUTDIR [--dry]
const fs=require('fs'),path=require('path'),postcss=require('postcss');
const [base,cur,out,dry]=process.argv.slice(2); const EXTRA=new Set(JSON.parse(fs.readFileSync(process.env.LIST||'/dev/null','utf8')||'[]')); fs.mkdirSync(out,{recursive:true});
const RE=/modal-open|scrim|drawer-open|menu-open|:hover|:focus|:active|\[open\]|aria-expanded|aria-pressed|aria-selected|:checked|:has\(|:target|:disabled|\[hidden\]|dialog|popover|\.open\b|-open\b|\.is-|\.active\b|toast|busy/i;
const sels=n=>{const a=[];n.walk?n.walk(r=>{if(r.type==='rule')a.push(r.selector)}):0;if(n.type==='rule')a.push(n.selector);return a.join(' | ')};
const L=(r,p)=>r.nodes.find(n=>n.type==='atrule'&&n.name==='layer'&&n.params.trim()===p);
let tot=0,back=0;const list=[];
for(const f of fs.readdirSync(cur).filter(f=>f.endsWith('.css')).sort()){
  const cs=fs.readFileSync(path.join(cur,f),'utf8'); const bp=path.join(base,f);
  if(!fs.existsSync(bp)){fs.writeFileSync(path.join(out,f),cs);continue}
  const br=postcss.parse(fs.readFileSync(bp,'utf8')),cr=postcss.parse(cs);
  const bov=L(br,'tegh-overrides.stack'); if(!bov){fs.writeFileSync(path.join(out,f),cs);continue}
  const st=L(cr,'tegh-stack'); let ov=L(cr,'tegh-overrides.stack');
  const curOv=new Set(ov?ov.nodes.filter(n=>n.type!=='comment').map(n=>n.toString()):[]);
  const stNodes=st.nodes.filter(n=>n.type!=='comment');
  const newOv=[];
  for(const n of bov.nodes.filter(n=>n.type!=='comment')){
    const s=n.toString();
    if(curOv.has(s)){newOv.push(n.clone());continue}
    const hit=[...stNodes].reverse().find(x=>x.toString()===s && !x.__used);
    if(!hit){console.error('MISSING '+f+' '+sels(n).slice(0,100));continue}
    tot++;
    if(RE.test(sels(n))||EXTRA.has(sels(n))){hit.__used=1;back++;list.push(f+' :: '+sels(n).slice(0,160));hit.remove();newOv.push(n.clone())}
  }
  if(newOv.length){ if(!ov){ov=postcss.atRule({name:'layer',params:'tegh-overrides.stack',nodes:[]});st.after(ov)} else ov.removeAll(); newOv.forEach(n=>ov.append(n)); }
  else if(ov) ov.remove();
  if(!dry) fs.writeFileSync(path.join(out,f),cr.toString());
}
console.log(`folded units found ${tot}; returned to overrides ${back}`); if(dry) console.log(list.join('\n'));
