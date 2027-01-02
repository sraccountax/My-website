// P0: join the portal source chunks in manifest order. With --check, fail unless the result equals the manifest's
// sha256 (the shipped file). usage: node build_portal.mjs <src-dir> <out-file> [--check]
import fs from 'fs';import path from 'path';import crypto from 'crypto';
const [dir,out,flag]=process.argv.slice(2);const m=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
const buf=Buffer.concat(m.chunks.map(c=>fs.readFileSync(path.join(dir,c.file))));fs.writeFileSync(out,buf);
const sha=crypto.createHash('sha256').update(buf).digest('hex');
console.log(`${out}: ${buf.length} bytes, sha256 ${sha}`);
if(flag==='--check'&&sha!==m.sha256){console.error(`MISMATCH: expected ${m.sha256}`);process.exit(1)}
if(flag==='--check')console.log('identical to the source it was split from');
