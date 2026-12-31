// Stage A A3b: the states beyond the menu screens, shared by the set probe and the computed-style snapshot so both see the
// same ones: the sign-in page and its other panels (logged out), every top-bar control opened, the Create menu and each item
// it opens, and the side menu open where the screen is narrow. visit(label) runs while the page is in that state.
const quiet = p => p.waitForFunction(() => !/Loading available actions|Loading…/.test(document.body.innerText), null, { timeout: 6000 }).catch(() => {});
// Escape closes overlays but not a <details> menu (Create, Profile), whose summary is a toggle: close those directly
const esc = async p => { for (let i = 0; i < 2; i++) await p.keyboard.press('Escape').catch(() => {}); await p.evaluate(() => document.querySelectorAll('.topbar details[open], #r19-mobile-nav details[open]').forEach(d => d.open = false)).catch(() => {}); await p.waitForTimeout(400); };
export async function signInStates(p, B, prep, visit) {
  const fresh = async () => { await p.goto(B + '/app.html'); await p.waitForSelector('#sr-login-form', { timeout: 30000 }); await prep(); await p.waitForTimeout(1200); };
  await fresh(); await visit('sign-in');
  for (const t of ['Forgot', 'Create account', 'Sign up', 'Reset']) { const l = p.locator('a,button').filter({ hasText: t }).filter({ visible: true }).first();
    if (!(await l.count())) continue; await l.click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(900); await visit('sign-in › ' + t); await fresh(); }
}
const top = async (p, label) => { const c = p.locator('.topbar button, .topbar summary, .topbar [role=button]').filter({ hasText: label }).filter({ visible: true }).first();
  const c2 = (await c.count()) ? c : p.locator(`.topbar [aria-label^="${label}"]`).filter({ visible: true }).first();
  // at phone and tablet widths (390, 768) Create sits in the bottom bar (#r19-mobile-nav), not the top bar
  const c3 = (await c2.count()) ? c2 : label === 'Create' ? p.locator('#r19-mobile-nav [data-r17-create] > summary').filter({ visible: true }).first() : c2; if (!(await c3.count())) return false;
  await c3.click({ timeout: 4000 }).catch(() => {}); await p.waitForTimeout(900); await quiet(p); return true; };
const markPanel = async p => { await p.waitForFunction(() => { const pn = ([...document.querySelectorAll('[data-r17-create]')].find(c => c.open) || document.querySelector('[data-r17-create]'))?.__r17Panel; return pn && !/Loading available actions/.test(pn.innerText); }, null, { timeout: 8000 }).catch(() => {});
  return p.evaluate(() => { const pn = ([...document.querySelectorAll('[data-r17-create]')].find(c => c.open) || document.querySelector('[data-r17-create]'))?.__r17Panel; if (!pn) return []; pn.dataset.covPanel = '1';
    return [...pn.querySelectorAll('button,a,[role=menuitem]')].filter(x => x.getBoundingClientRect().width > 0).map(x => (x.dataset.covTitle = x.innerText.trim().split('\n')[0].trim())).filter(Boolean); }).catch(() => []); };
export async function appStates(p, visit) { try { await appStates0(p, visit); } catch (e) { console.error('extra states stopped:', e.message.split('\n')[0]); } }
async function appStates0(p, visit) {
  for (const t of ['Search', 'Tegh Assist', 'Connect with an accountant', 'Notifications', 'Profile', 'Limits', 'Private beta']) { if (await top(p, t)) await visit('top › ' + t); await esc(p); }
  if (await top(p, 'Create')) { let first = await markPanel(p); if (!first.length) { await esc(p); if (await top(p, 'Create')) first = await markPanel(p); } // one retry: the menu can miss its first open
    const items = [...new Set(first)].slice(0, 40); if (process.env.DBG) console.error('create items', items.length, items.slice(0, 3)); await visit('top › Create'); await esc(p);
    for (const it of items) { if (!(await top(p, 'Create'))) break; await markPanel(p);
      const x = p.locator(`[data-cov-panel] [data-cov-title=${JSON.stringify(it)}]`).filter({ visible: true }).first();
      if (await x.count()) { await x.click({ timeout: 4000 }).catch(() => {}); await p.waitForTimeout(1500); await quiet(p); await visit('Create › ' + it); }
      await esc(p); } }
  const mm = p.locator('.r19-mobile-menu').filter({ visible: true }).first();
  if (await mm.count()) { await mm.click({ timeout: 4000 }).catch(() => {}); await p.waitForTimeout(900); await visit('side menu open'); await esc(p); }
}
