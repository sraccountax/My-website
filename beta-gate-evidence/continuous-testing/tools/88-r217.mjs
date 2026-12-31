// R217 suite step of run-all. The host-only 88-r217.mjs of the old test server (10 checks under "R217") was never committed
// and was lost with that server; this step runs the two committed R217 review suites in its place: the portable backup
// round trip of an orders company (R217BK) and two sessions invoicing the same remaining order quantity (R217RACE).
import {execFileSync} from 'child_process';
for (const f of ['88-r217-backup.mjs', '89-r217-race.mjs']) {
  try { process.stdout.write(execFileSync('node', [f], {encoding: 'utf8', timeout: 600000})); }
  catch (e) { console.log(`FAIL     R217-RUN   ${f} exited with an error: ${String(e.stdout || e.message).split('\n').filter(Boolean).slice(-3).join(' | ').slice(0, 400)}`); }
}
