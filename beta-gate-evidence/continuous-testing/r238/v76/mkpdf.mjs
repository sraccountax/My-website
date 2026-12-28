import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});const p=await b.newPage();
await p.setContent(`<html><body style="font-family:Arial;font-size:11px"><h2>Synthetic Test Bank</h2><p>Business Account statement · SYNTHETIC TEST DATA ONLY · Account 00000 0000</p>
<p>Statement period Sep 1, 2026 to Sep 30, 2026</p><table border=1 cellpadding=3><tr><th>Date</th><th>Description</th><th>Withdrawals/Debits</th><th>Deposits/Credits</th><th>Balance</th></tr>
<tr><td>Sep 1</td><td>Opening balance</td><td></td><td></td><td>1,000.00</td></tr><tr><td>Sep 5</td><td>Synthetic deposit</td><td></td><td>250.00</td><td>1,250.00</td></tr>
<tr><td>Sep 9</td><td>Synthetic fee</td><td>5.00</td><td></td><td>1,245.00</td></tr></table></body></html>`);
await p.pdf({path:process.argv[2],format:'Letter'});await b.close();
