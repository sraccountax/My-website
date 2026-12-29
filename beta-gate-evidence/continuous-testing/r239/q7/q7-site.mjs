import {open} from '/srv/gate/t/e2e/base.mjs';
import fs from 'fs';
const ids = JSON.parse(fs.readFileSync('/srv/gate/t/ids.json'));
const out = process.argv[2];
for (const w of [1440, 390]) {
  const {b, p, errs} = await open(ids.BC, {w, h: 900});
  await p.evaluate(() => TeghPortal.openSiteReleaseSettings({})); await p.waitForSelector('[data-r174-production]', {timeout: 20000});
  await p.waitForTimeout(800);
  const info = await p.evaluate(() => ({shared: /Shared screen parts/.test(document.body.innerText),
    cards: [...document.querySelectorAll('[data-r174-production]')].length,
    india: (() => { const h = [...document.querySelectorAll('h2,h3,h4,strong')].find(x => /India edition/i.test(x.textContent)); if (!h) return null; let c = h.closest('section,.card,[class*=card]')||h.parentElement; const r=c.getBoundingClientRect(); return {w: Math.round(r.width), parentW: Math.round(c.parentElement.getBoundingClientRect().width), gc: getComputedStyle(c).gridColumn}; })()}));
  await p.evaluate(() => { const h=[...document.querySelectorAll("h2,h3,h4,strong")].find(x=>/India edition/i.test(x.textContent)); h.scrollIntoView({block:"center"}); }); await p.waitForTimeout(400); await p.screenshot({path: `${out}-${w}.png`});
  console.log(w, JSON.stringify(info), 'errors', errs.length);
  await b.close();
}
