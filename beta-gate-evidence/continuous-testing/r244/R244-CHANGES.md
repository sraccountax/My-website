# R244 — bug fix V-80 (on R243)

Schema stays 46. No database upgrade step. No configuration change. No accounting data changes.

## V-80: the sidebar sometimes highlighted "Vendors" after "Create Vendor" was clicked

**What the owner saw:** after opening Payables › Vendors and then Payables › Create Vendor, a white bar sometimes
stayed on "Vendors" while "Create Vendor" was also marked as the current page. The same happened with
Receivables › Customers and Create Customer. It came and went, depending on how quickly the screen drew.

**Cause:** two scripts mark the sidebar. The sidebar marker remembers which entry you clicked for each screen. The
register add-on marks an entry by screen name. "Vendors" and "Create Vendor" open the same vendor screen, so when
the vendor list finished drawing, the register add-on marked "Vendors" (`active`, which draws the white bar) and
the sidebar marker kept "Create Vendor" as the current page. Which one won depended on timing.

**Fix:**
- `assets/tegh-activity-r22.js`: the sidebar marker now also sets `active` on the entry it marks, so the highlight,
  the white bar and the screen-reader "current page" are always on the same entry. It tells other scripts when it
  knows which entry opened a screen.
- `assets/tegh-registers-r23.js`: the register add-on marks an entry by screen name only when the sidebar marker
  does not already know the entry (for example, a screen opened from a link rather than the sidebar).

Display-only change.

## Checked (local test servers, not IONOS)
- The sidebar check (every item in each menu) now also requires the white-bar item to be the clicked item and no
  stray white bar. On R243 it fails on Create Vendor and Create Customer (54 of 56); with the fix: Guided 24/24,
  Canada 56/56, United Kingdom 56/56, India edition 57/57, no script errors.
- Timing trace, Vendors → Create Vendor and the reverse, and Customers → Create Customer, sampled from 0 to 2 s,
  6 and 3 repeats at 1920 wide: the same single entry is marked at every sample.
- Full round: pending.
