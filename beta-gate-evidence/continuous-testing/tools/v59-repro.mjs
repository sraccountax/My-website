// V-59 reproduction (test server only, synthetic data): first stock-keeper role change on a database whose role column
// does not include stock_keeper yet (new install, or upgraded from before R214).
import {S, sql} from './lib.mjs';
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const ids = JSON.parse((await import('fs')).readFileSync(process.env.GATE_IDS || '/srv/gate/t/ids.json', 'utf8')); o.cid = ids.BC;
const mid = sql("SELECT id FROM users WHERE email='editor@gate.test'");
const n1 = sql("SELECT COUNT(*) FROM company_members WHERE role='stock_keeper'"), n2 = sql("SELECT COUNT(*) FROM company_invitations WHERE role='stock_keeper'");
if (n1 !== '0' || n2 !== '0') { sql("UPDATE company_members SET role='editor' WHERE role='stock_keeper'"); sql("UPDATE company_invitations SET role='editor' WHERE role='stock_keeper'"); }
sql(`UPDATE company_members SET role='editor',status='active' WHERE company_id='${ids.BC}' AND user_id='${mid}'`);
sql("ALTER TABLE company_members MODIFY role ENUM('owner','admin','editor','viewer') NOT NULL DEFAULT 'owner'");
sql("ALTER TABLE company_invitations MODIFY role ENUM('owner','admin','editor','viewer') NOT NULL DEFAULT 'editor'");
const before = sql("SELECT column_type FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='company_members' AND column_name='role'");
const r = await o.call('platform/members', {method: 'POST', json: {action: 'change_role', memberId: mid, role: 'stock_keeper', password: process.env.GATE_OWNER_PW}});
const role = sql(`SELECT role FROM company_members WHERE company_id='${ids.BC}' AND user_id='${mid}'`);
const after = sql("SELECT column_type FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='company_members' AND column_name='role'");
console.log(JSON.stringify({status: r.s, code: r.b?.code, roleSaved: role, columnBefore: before, columnAfter: after}));
sql(`UPDATE company_members SET role='editor' WHERE company_id='${ids.BC}' AND user_id='${mid}'`);
