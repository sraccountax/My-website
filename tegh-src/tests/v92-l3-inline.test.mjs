// V-92 (WCAG 2.5.3) and Stage A L3 inline-style fixes.
// - Invoice Intelligence drop zone: named by the words it shows (axe 4.14 label-content-name-mismatch, Q8 on R251).
// - Inline styles a style-sheet flag used to beat: once the flags become layered normal declarations an inline style
//   would win, so the scripts no longer set them where the sheet decides (found by the snapshot CONFLICTS check).
import fs from 'fs'; import assert from 'assert/strict';
const read = p => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const ii = read('tegh-app/assets/tegh-invoice-intel-r170.js');
const drop = ii.match(/<div class="ii-drop"[^>]*>/)[0];
assert.ok(!/aria-label/.test(drop) && /role="button"/.test(drop) && /tabindex="0"/.test(drop), 'drop zone: a focusable button with no aria-label');
const nav = read('tegh-src/portal/shell/0090-navLabel.js');
assert.ok(/button\.setAttribute\('aria-label',count\?`\$\{visibleLabel\} \$\{count\}`:visibleLabel\)/.test(nav) && /countEl\.before\(' '\)/.test(nav), 'nav rows: the name keeps the shown count, with a real space before it');
const prem = read('tegh-app/assets/tegh-premium-v5700.js');
assert.ok(/button\.setAttribute\('aria-label', count \? `\$\{name\} \$\{count\}` : name\)/.test(prem) && /countEl\.before\(' '\)/.test(prem), 'compact labels keep the count');
assert.ok(/teghClippedLabel = \(node\.innerText \|\| node\.textContent\)/.test(prem), 'clipped-label description uses the visible text');
const ref = read('tegh-app/assets/tegh-reference-r19.js');
assert.ok(/b\.setAttribute\('aria-label',count\?`\$\{shown\} \$\{count\}`:shown\)/.test(ref), 'reference-r19 keeps the count');
const act = read('tegh-src/addons/tegh-activity-r22.js');
assert.ok(/!node\.matches\('\.r22-workspace'\)&&parseFloat\(getComputedStyle\(node\)\.paddingRight\)<22/.test(act), 'rail spacing: no inline padding on .r22-workspace');
const reg = read('tegh-src/addons/tegh-registers-r23.js');
assert.ok(/label\.style\.order=name==='q'&&form\.matches\('\.r22-toolbar-controls form\.r22-filter-controls'\)\?'':/.test(reg), 'register toolbar: the sheet orders the search field');
for (const f of ['tegh-src/portal/settings/0284-openUsers.js', 'tegh-src/portal/settings/0288-openSiteReleaseSettings.js'])
  assert.ok(!/style="grid-column/.test(read(f)) && /style="--srp-col:/.test(read(f)), `${f}: card width as --srp-col`);
const acc = read('tegh-src/portal/settings/0303-openRates.js'), open = acc.slice(acc.indexOf('function openAccount'));
assert.ok(!/style="grid-column/.test(open), 'openAccount: card width as --srp-col');
const css = read('tegh-src/styles/tegh-r157.css');
assert.ok(/html body \.srp-grid>\.srp-card\[style\*="--srp-col"\]\{grid-column:var\(--srp-col\)\}/.test(css) && !/\[style\*="grid-column"\]/.test(css), 'tegh-r157.css reads --srp-col');
console.log('v92 / L3 inline: ok');
