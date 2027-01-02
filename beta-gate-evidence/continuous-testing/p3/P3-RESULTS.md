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

## P3.4 tables (done)
75 table starts and "no rows" lines in 35 files are drawn with `uiTableHead` / `uiEmptyRow`. Their output is byte-identical,
so they are used directly (the switch is kept for blocks that change behaviour). Proof: `tests/ui-tables.test.mjs` runs all
75 calls and, with `UI_TABLES_BASE=<previous commit>`, puts their output back into the source: all 35 files equal the
previous commit byte for byte. Browser file 2,278,022 bytes (smaller than before the step).

## P3.4 dialogs (next): behaviour, not markup
Dialog markup differs per dialog, so a markup block saves little. What repeats is the behaviour, written 24 times by hand
with at least four different close functions:
- some release the page scroll lock (`srp-modal-open`) even when another dialog is still open underneath;
- some never remove their Escape-key listener;
- only some put the keyboard focus back where it was before the dialog opened.
Plan: one `uiModal(scrim, {onClose})` (open, Escape, backdrop click, first focus, focus return, scroll lock released only
when the last dialog closes), moved to dialog by dialog behind the shared-parts switch, each with a browser check of
Escape, backdrop, focus return and scroll lock (stacked dialogs included). Findings from those checks are recorded as
defects of R233 where the old code gets them wrong.

## P3.4 dialogs (in progress)
`uiModal` (ui/0004b) is in place. With the shared parts on, these dialogs use it (old code kept for switch-off): Add Customer /
Vendor / Product (core/0226), Create New Account (core/0224), Void (core/0279), the held-customer notice (sales/0246).
Browser check on gate2 (`v73-stack-probe.mjs`, same data, R234 vs P3; `p34-dialogs/`): every step equal (one Escape closes only
the top dialog, the dialog underneath stays locked, × / backdrop / second Escape close), and P3 also returns the focus to the
button that opened the dialog (R234: the page). Void and the held-customer notice are reached only from row-action menus and
an invoice edge case; they are covered by the P3 package round (crawl and workflow tests) before the package is called ready.
My error on the way: one probe run used company ids from the previous round (the R234 round had reinstalled gate2), which
looked like a P3 start-up fault ("Choose a company first") until the same probe failed the same way on R234.
- Also moved (behind the switch): `r182Modal` (invoice correction and history dialogs) onto uiModal (adds focus return);
  Transfer Ownership (settings/0284) onto uiModal (adds Escape and focus return; it had neither); `teghDialog` (all
  confirmations), the payroll support notice and the agent settings dialogs now release the scroll lock only when no
  other dialog is open. Audit of the other dialogs: all release the lock safely; the few whose Escape does not check for a
  dialog on top (search, keyboard shortcuts, quick actions, advanced reconciliation) do not open over another dialog.
- Browser-checked so far: Add Vendor / Create New Account (stacked). Not yet browser-checked (no opener in the test data
  or only behind row-action menus): Void, held-customer notice, Transfer Ownership, invoice correction / history,
  confirmations. They are on the P3 package round's list (crawl with row menus, workflow tests) before the package is ready.
- Container restarts at 07:14 and 11:13 IST (G-42); services restored each time before any check.
