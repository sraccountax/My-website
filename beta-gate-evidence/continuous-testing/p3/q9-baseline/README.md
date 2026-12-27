# Q9 speed baseline (R232 on gate2, alone, 28 Dec 2026 IST)
Time from the click that opens a screen (sidebar item at 1440 px, module card at 390 px) to the first frame where the newest
page is drawn with no busy marker and no "Loading…" text; median of 3 opens. Tool: `tools/q9-speed.mjs` with `tools/open-item.mjs`.
Budget for P3 and later: max(1.5 s, baseline × 1.25) per screen; over budget = defect.

| Set | Screens | Median | Slowest |
|---|---|---|---|
| Canada (stress company, ~2,800 transactions), 1440 px | 56 | 422 ms | Collections 3.1 s, Day Book 2.4 s, Reconcile Account 2.1 s, Customer Ledgers 1.9 s, Payments 1.6 s |
| Canada, 390 px | 56 | 736 ms | Customer Ledgers 2.8 s, Collections 2.7 s, Customer Invoice & Note Register 2.2 s, Day Book 1.9 s |
| India edition, 1440 px | 57 | 189 ms | Create Vendor 0.5 s |

Candidates for speed work (not defects; over 1.5 s on the stress company): Collections, Day Book, Reconcile Account,
Customer Ledgers, Customer Invoice & Note Register, Payments.
