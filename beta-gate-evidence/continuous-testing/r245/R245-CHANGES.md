# R245 — bug fix V-81 (on R244)

Schema stays 46. No database upgrade step. No configuration change. No accounting data changes.

## V-81: Advanced accounting › Collections was slow to open (3–9 s), most on phones and tablets

**What the owner would see:** on a company with many overdue invoices, Collections took several seconds to appear,
longest at phone and tablet width. Round r244a measured 9.6 s at phone width and 8.7 s at tablet width, over the
8-second limit; earlier rounds measured 3.8–7.9 s.

**Cause:** the screen drew every overdue invoice in one table (392 on the test company, about 7,000 page elements).
The server answered in about 0.5 s. The rest was the browser laying out that table, several times over, as the
page layout script measured it (`arrange` and `fitToolbar` in the activity add-on, about 2.5 s of the time).

**Fix:**
- `assets/tegh-advanced-v5800.js`: Collections lists the 50 most overdue invoices first, with "Showing 50 of N
  overdue invoices, most overdue first" and a "Show 50 more" button. The order (most overdue first), the actions on
  each invoice, and the overdue count on the Advanced accounting overview are unchanged. Exports and printouts still
  use the full list.
- `assets/tegh-foundation-r22.css`: layout for the count and button row.

Display-only change.

## Checked (local test servers, not IONOS)
- Time from click until the screen is ready, 3 runs each (deployed R244, then with the fix): phone 2.8–3.2 s →
  0.75–0.85 s; tablet → 0.67–0.70 s; desktop 1440 → 0.07–0.15 s after the menu opened. Server time unchanged
  (about 0.5 s). The same slowness was measured with R243's scripts, so R244 did not cause it.
- "Show 50 more" pressed until the end: 392 of 392 invoices shown, button gone, no script errors.
- Phone screenshot checked: the count and button sit below the list.
- Full round: pending.
