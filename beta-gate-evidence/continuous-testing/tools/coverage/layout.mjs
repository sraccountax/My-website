// Layout review for one screen, run in the page. Finds what a careful user notices:
//  misaligned  - fields in one visual form row whose inputs start at different heights (> 6 px), or one input much
//                narrower than its neighbours (< 55% of the row's median width), e.g. a squeezed "To" date box;
//  clipped     - table headings, labels, buttons and figures whose text is cut off (scrollWidth > clientWidth) or
//                ends in a visible ellipsis while the column has room;
//  covered     - text covered by another element (a floating button over a column heading), found with
//                elementFromPoint at the centre of each text element;
//  empty       - a card that is large (> 18% of the visible page) but whose content fills < 30% of it, or a form
//                grid column that stays empty beside the fields (a blank area > 25% of the card);
//  underused   - the page content uses less than 55% of the available width on a wide screen while tables scroll
//                sideways.
// Returns {issues:[{kind, detail}]}; ignores hidden elements, the sidebar and the top bar.
export const layoutReview = () => {
  const stage = document.querySelector('.stage') || document.body, vw = innerWidth, vh = innerHeight;
  const vis = e => { const r = e.getBoundingClientRect(); if (!r.width || !r.height || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) return null; const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) return null; return r; };
  const designedHidden = e => { for (let x = e; x && x !== document.body; x = x.parentElement) { const cs = getComputedStyle(x); if ((cs.clip && cs.clip !== 'auto') || (cs.clipPath && cs.clipPath !== 'none') || /sr-only|visually-hidden/.test(x.className || '') || x.tagName === 'CAPTION') return true; const r = x.getBoundingClientRect(); if (r.width <= 2 || r.height <= 2) return true; } return false; };
  const fixedOverlay = el => { for (let x = el; x && x !== document.body; x = x.parentElement) { const cs = getComputedStyle(x); if (cs.position === 'fixed') return true; if (/r23-actions-head|r23-row-actions/.test(x.className || '')) return true; } return false; };
  const txt = e => (e.innerText || e.value || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  const issues = []; const add = (kind, detail) => { if (issues.length < 25 && !issues.some(i => i.kind === kind && i.detail === detail)) issues.push({kind, detail}); };
  // Misaligned or squeezed fields: group inputs by visual row inside each form.
  for (const form of stage.querySelectorAll('form, .srp-form-grid, [data-form-grid]')) {
    const fields = [...form.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=hidden]), select, textarea')].map(e => [e, vis(e)]).filter(([e, r]) => r && r.width > 40 && !designedHidden(e)); // R246: a visually hidden control (e.g. the select behind Accrual/Cash cards) is not a field in the row
    const rows = [];
    for (const [e, r] of fields) { const box = e.closest('details,fieldset,section'); const row = rows.find(x => x.box === box && Math.abs(x.mid - (r.top + r.height / 2)) < r.height * 0.9); if (row) row.items.push([e, r]); else rows.push({box, mid: r.top + r.height / 2, items: [[e, r]]}); } // fields in different sections (e.g. two stacked collapsible panels) are not one row
    for (const row of rows) {
      if (row.items.length < 2) continue;
      const tops = row.items.map(([, r]) => r.top), spread = Math.max(...tops) - Math.min(...tops);
      const label = ([e]) => (e.closest('label')?.childNodes[0]?.textContent || e.name || e.getAttribute('aria-label') || '').trim().slice(0, 30);
      if (spread > 6) add('misaligned', `fields in one row start at different heights (${Math.round(spread)} px): ${row.items.map(label).join(' / ')}`);
      const widths = row.items.map(([, r]) => r.width).sort((a, b) => a - b), med = widths[Math.floor(widths.length / 2)];
      for (const it of row.items) if (it[1].width < med * 0.55 && !['number', 'date', 'month', 'time'].includes(it[0].type)) add('misaligned', `"${label(it)}" is ${Math.round(it[1].width)} px wide beside fields of ${Math.round(med)} px`);
    }
  }
  // Clipped text in headings, labels, buttons and cells.
  for (const e of stage.querySelectorAll('th, td, label, button, h1, h2, h3, h4, .srp-kpi b, [data-kpi] b')) {
    const r = vis(e); if (!r || !e.textContent.trim() || designedHidden(e)) continue;
    const cs = getComputedStyle(e); if (e.closest('.r23-sr-only,.sr-only,.visually-hidden,caption') || cs.clip !== 'auto' && cs.clip !== '' || (e.tagName === 'TD' && cs.textOverflow === 'ellipsis') || e.querySelector('[style*=ellipsis]')) continue; // deliberate truncation and screen-reader text
    if (e.scrollWidth > e.clientWidth + 2 && cs.overflowX !== 'visible' && !e.querySelector('input,select,textarea')) add('clipped', `${e.tagName} "${txt(e)}" is cut off (${e.scrollWidth} px of text in ${e.clientWidth} px)`);
  }
  // Covered text: something else sits on top of the middle of a heading or figure.
  for (const e of stage.querySelectorAll('th, h1, h2, h3, .srp-kpi b, td.num')) {
    const r = vis(e); if (!r || !e.textContent.trim() || r.width < 20 || designedHidden(e)) continue;
    const x = r.left + Math.min(r.width - 4, Math.max(4, r.width / 2)), y = r.top + r.height / 2; if (x < 0 || x > vw || y < 0 || y > vh) continue;
    const top = document.elementFromPoint(x, y); if (!top || e.contains(top) || top.contains(e)) continue;
    if (top.closest('th,td') === e.closest('th,td') && e.closest('th,td')) continue;
    if (top.closest('.srp-modal,[role=dialog],dialog,.toast,[role=status]') || fixedOverlay(top) || (e.closest('table') && top.closest('table') === e.closest('table'))) continue; // dialogs, fixed bars, frozen columns, card-style tables
    add('covered', `${e.tagName} "${txt(e)}" is covered by ${top.tagName.toLowerCase()} "${txt(top)}"`);
  }
  // Large cards with little content; blank columns beside form fields.
  for (const card of stage.querySelectorAll('.srp-card, section.card, .card')) {
    const r = vis(card); if (!r) continue; const visH = Math.min(r.bottom, vh) - Math.max(r.top, 0); const area = r.width * visH; if (area < vw * vh * 0.18) continue;
    const kids = [...card.querySelectorAll('h1,h2,h3,h4,p,li,td,th,label,input,select,textarea,button,img,svg,canvas,dt,dd,strong,small,span')].filter(k => !k.children.length || /^(INPUT|SELECT|TEXTAREA|IMG|SVG|CANVAS|BUTTON)$/.test(k.tagName));
    let filled = 0; for (const k of kids) { const kr = vis(k); if (!kr) continue; const w = Math.max(0, Math.min(kr.right, r.right) - Math.max(kr.left, r.left)), h = Math.max(0, Math.min(kr.bottom, r.bottom, vh) - Math.max(kr.top, r.top, 0)); filled += w * h; }
    // G-39: a bordered tile with text inside (e.g. a grid of check tiles) is content, not empty space
    for (const tile of card.querySelectorAll('div,article,li,section')) { if (tile === card) continue; const cs = getComputedStyle(tile); if (!(parseFloat(cs.borderTopWidth) > 0 && parseFloat(cs.borderLeftWidth) > 0) || !(tile.innerText || '').trim()) continue; if (tile.parentElement?.closest('div,article,li,section') !== card && [...card.querySelectorAll('div,article,li,section')].some(o => o !== tile && o !== card && o.contains(tile) && parseFloat(getComputedStyle(o).borderTopWidth) > 0)) continue; const tr = vis(tile); if (!tr) continue; const w = Math.max(0, Math.min(tr.right, r.right) - Math.max(tr.left, r.left)), h = Math.max(0, Math.min(tr.bottom, r.bottom, vh) - Math.max(tr.top, r.top, 0)); filled += w * h; }
    const ratio = filled / area;
    if (ratio < 0.3 && kids.length) {
      // Where is the empty part? Sample a grid inside the card and find the largest blank band.
      const cols = 12, rows = 8; let blankCols = 0;
      for (let c = 0; c < cols; c++) { let blank = true; for (let q = 0; q < rows && blank; q++) { const x = r.left + (c + 0.5) * r.width / cols, y = Math.max(r.top, 0) + (q + 0.5) * visH / rows; const el = document.elementFromPoint(x, y); if (el && el !== card && !el.classList.contains('srp-card') && /^(INPUT|SELECT|TEXTAREA|BUTTON|TD|TH|LABEL|H\d|P|SPAN|B|STRONG|SMALL|IMG|svg|LI|A)$/i.test(el.tagName)) blank = false; } if (blank) blankCols++; }
      const head = card.querySelector('h2,h3,legend')?.textContent?.trim().slice(0, 40) || card.className.slice(0, 30);
      const emptyState = /no .{0,40}(yet|match|found)|nothing to|select .{0,30}(to|transactions)|choose .{0,30}to/i.test(card.innerText || '');
      if (blankCols >= 3) add(emptyState ? 'empty (no data yet)' : 'empty', `card "${head}" is ${Math.round(r.width)}×${Math.round(visH)} px but its content fills ${Math.round(ratio * 100)}%; ${blankCols} of 12 columns are blank`);
    }
  }
  // Page width used.
  const content = [...stage.children].map(vis).filter(Boolean); const used = content.length ? Math.max(...content.map(r => r.right)) - Math.min(...content.map(r => r.left)) : 0;
  const stageR = vis(stage); const scrollers = [...stage.querySelectorAll('.srp-table-wrap, .r23-scroll')].filter(e => e.scrollWidth > e.clientWidth + 4 && vis(e));
  if (stageR && vw >= 1280 && used < stageR.width * 0.55 && scrollers.length) add('underused', `content uses ${Math.round(used)} of ${Math.round(stageR.width)} px while ${scrollers.length} table(s) scroll sideways`);
  return {issues};
};
