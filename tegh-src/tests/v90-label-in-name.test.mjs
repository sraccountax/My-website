// V-90 (WCAG 2.5.3, label in name): a control's spoken name must contain the words it shows. Round r248 (axe-core 4.14)
// found three controls whose aria-label did not: the sidebar brand ("Go to Dashboard" over "TEGH The Efficient General
// Ledger Hub"), the beta notice (the full notice over "Private beta · sample data only") and Edit on the dashboard
// shortcuts ("Choose your shortcuts"). The browser check is 87-r216ui UI-06/UI-07 and the Q8 axe scan; this guards the source.
import fs from 'fs'; import assert from 'assert/strict';
const src = f => fs.readFileSync(new URL('../portal/' + f, import.meta.url), 'utf8');
const brand = src('shell/0215-installSidebarBrandHome.js');
const home = brand.slice(brand.indexOf('function installSidebarBrandHome'), brand.indexOf('function ensureSidebarBrand'));
assert.ok(!/setAttribute\('aria-label'/.test(home), 'the brand takes its name from its content, not an aria-label');
assert.ok(/removeAttribute\('aria-label'\)/.test(home), 'an aria-label left by older markup is removed');
assert.ok(/sr-only/.test(home) && /, go to Dashboard/.test(home) && /, go to Guided Home/.test(home), 'a visually hidden destination follows the visible words');
assert.ok(/brand-word > strong/.test(home), 'a space separates TEGH and the tagline');
const notice = src('dashboard/0162-installBetaNotice.js');
assert.ok(!/setAttribute\('aria-label',text\)/.test(notice), 'the beta notice no longer uses the bare notice text as its name');
// The spoken-name rule of installBetaNotice, run on the default label and on a long custom one.
const spokenOf = (label, text) => { const first = label.split(/\s*[·|:]\s*/)[0].trim(), short = /\bbeta\b/i.test(first) ? 'Beta' : first.length <= 10 && first ? first : 'Notice';
  let spoken = text.toLowerCase().startsWith(label.toLowerCase()) ? text : `${label}. ${text}`; if (!spoken.toLowerCase().includes(short.toLowerCase())) spoken = `${short}: ${spoken}`; return {short, spoken}; };
assert.ok(/let spoken=text\.toLowerCase\(\)\.startsWith\(label\.toLowerCase\(\)\)\?text:`\$\{label\}\. \$\{text\}`/.test(notice), 'installBetaNotice uses the rule tested here');
for (const [label, text] of [['Private beta · sample data only', 'Private beta: use sample data only. Do not enter real client, employee or bank records. Beta data may be reset.'], ['Scheduled maintenance tonight', 'Tegh is unavailable from 22:00 to 23:00.']]) {
  const {short, spoken} = spokenOf(label, text);
  assert.ok(spoken.includes(label) && spoken.toLowerCase().includes(short.toLowerCase()) && spoken.includes(text), `notice "${label}": ${spoken}`);
}
const dash = src('dashboard/0131-openClientDashboardDemo.js');
assert.ok(/data-edit-quick-actions aria-label="Edit shortcuts">Edit</.test(dash), 'Edit on the shortcuts panel is named "Edit shortcuts"');
console.log('v90 label in name: ok');
