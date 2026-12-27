# P3 results so far (28 Dec 2026 IST)

## P3.3 browser proof (gate2, R233 data): every form label on every Canada and India-edition menu screen
Final markup of each label that holds a field, after all post-draw passes, R233 browser file vs the P3 browser file
(`tools/p33-dom.mjs`, `tools/p33-run.sh`; 641 labels on 113 screens; 0 page errors in either build).

1. First run: 3 screens differed (Reconcile Account "Period start", Bank Reconciliation "Financial account", Inventory
   Valuation "As of"): with uiField the label text is inside `.srp-label-text` from the start, and the title-case pass
   (`applyTitleCase`, core/0324) only reads text directly inside a label. Fixed: with the shared parts on, the pass also
   reads `.srp-label-text`.
2. Second run: those 3 now equal; 2 screens differ the other way: Customer Invoices "Invoice date" and Vendor Invoices
   "Vendor invoice number" were sentence case in R233 and are Title Case with P3.

**V-72 (found by this proof, present in R233):** a required field's label case depends on which of two post-draw passes
runs first on the screen: if `applyTitleCase` runs first the label is Title Case ("Period Start", the house style on almost
every screen), if `applyRequiredMarkers` runs first its text moves into the dot wrapper and keeps the case it was written
in ("Invoice date"). P3 removes the race: every required label is Title Case. With the shared parts switched off the old
drawing and the old passes run unchanged. Status: fixed in P3 (behind the switch); goes out with the P3 package.
