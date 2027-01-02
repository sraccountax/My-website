// G-40: open a menu item the way a person does (sidebar click, as the crawler does) and confirm it opened: the clicked item
// is marked as the current page. TeghPortal.invokeMenuAction(module, name) silently did nothing for 17 items whose names are
// not registry keys, so Q7, Q8 and Q9 had been looking at the previous screen for them. Returns true when the item opened.
export async function openItem(p, par, it, opts = {}) { // opts.beforeClick: called just before the click that opens the screen
  const m = p.locator('.r19-mobile-menu');
  if (await m.count() && await m.first().isVisible()) { const open = await p.evaluate(() => { const s = document.querySelector('aside.sidebar'); return s && s.getBoundingClientRect().width > 0 && s.getBoundingClientRect().left >= 0; }); if (!open) { await m.first().click(); await p.waitForTimeout(500); } }
  const loc = p.locator(`aside.sidebar nav .srp-nav-parent[data-srp-label="${par}"]`);
  if (!(await loc.count())) return false;
  if (it && typeof it === 'object') { // phone width: the module opens as a page of cards (the crawler's menu lists {card, tab})
    await loc.click({ timeout: 5000 }); await p.waitForTimeout(900);
    if (it.tab) { await p.locator('.stage [role=tab]').filter({ hasText: it.tab }).first().click({ timeout: 4000 }); await p.waitForTimeout(500); }
    const card = p.locator('.stage [data-module-action-id]').filter({ hasText: it.card }).filter({ visible: true }).first();
    if (!(await card.count())) return false;
    await card.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {}); await opts.beforeClick?.(); await card.click({ timeout: 5000 }); await p.waitForTimeout(300);
    return true;
  }
  if (await loc.getAttribute('aria-expanded') !== 'true') { await loc.click({ timeout: 5000 }); await p.waitForTimeout(300); }
  const btn = loc.locator('xpath=following-sibling::*[1]').locator('button').filter({ hasText: it }).first();
  if (!(await btn.count())) return false;
  await btn.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {}); await opts.beforeClick?.(); await btn.click({ timeout: 5000 });
  // the sidebar marks the item after the screen starts drawing (and may redraw the button), so look it up again, up to 3 s
  const ok = await p.waitForFunction(name => [...document.querySelectorAll('aside.sidebar button[aria-current="page"], aside.sidebar button.active')].some(b => !b.classList.contains('srp-nav-parent') && b.textContent.trim().replace(/\s+/g, ' ') === name), it, { timeout: 3000 }).then(() => true, () => false);
  if (await p.locator('.r19-mobile-menu').first().isVisible().catch(() => false)) await p.keyboard.press('Escape').catch(() => {});
  return ok;
}
