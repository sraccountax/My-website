// Stage 4: first install on the upgrade test site with the candidate; prints the auth/setup status only.
import fs from 'fs';
const key=(fs.readFileSync('/srv/upg/sr-accountax-private/config.php','utf8').match(/'setup_key'\s*=>\s*'([^']+)'/)||[])[1];
const r=await fetch('https://gate.test:8443/api/auth/setup',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://gate.test:8443'},body:JSON.stringify({setupKey:key,email:'owner@upg.test',displayName:'Upg Owner',password:process.env.GATE_OWNER_PW})});
const t=await r.text();console.log('setup',r.status,r.status>=300?t.slice(0,300):'');
