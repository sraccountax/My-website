# R224 — premium-quality round (continuous testing round 20)

Browser assets and five API files. No schema change; schema stays 46. No migration.

Every change below was found by the round-20 framework (inventory crawl of 14 configurations, control sweep, first-time-user journey, contrast and alignment checks). Each has a regression that fails on R223 and passes on R224 (regress-r224.mjs, MR-65 to MR-80, and FTUX FL-01 and FT-13 to FT-16).

## Navigation and first use
- Top navigation fits at least 4 modules at 1280 px and 5 at 1440 px (TOP-01).
- Dead workflow links fixed (NAV-01); General Ledger wording (NAV-02).
- Invitation accept waits for the invitation details (FT-02); the first company asks the country first (FT-03).
- First-company screens are readable, and Guided set-up is laid out properly (FT-V1, FT-V2). Province names are shown, not codes (FT-V3).
- The time zone is no longer asked in the onboarding bar before the country (FT-U1). The gap above the first question is now 36 px instead of 130 px (FT-U2).
- The cross-document page transition is off. It caused an intermittent browser error after company creation (FT-E1).
- Set-up page: steps, tiles and option cards are aligned; titles stay clear of count badges; a neutral info icon is used; toasts no longer cover the badge (FT-V4, FT-V5, FT-V6).
- Guided owners keep Guided mode after creating the company (FT-U4).
- The owner can choose a standard chart without tax codes (UX-P1, CHART-01).
- 2320 and 2330 are named Pension / Provident Fund Payable and Employee Insurance Payable in every country.

## Registers and reports
- The invoice and bill registers open with default columns that fit the page (V-13).
- A compact table-menu column when rows have no actions (V-24).
- Action cells are full height (V-26).
- Text wraps inside its column in all tables. Customer Ledgers had been a dead end with a long name (V-15, V-25).
- Party names show exactly as entered (V-27).
- Day Book downloads its report once (V-17).
- Customer and Vendor Ledgers use a light party list instead of the 6 MB workspace (V-22). The new GET customers / vendors returns the same parties and visibility; another company is refused.
- Guided Profit and Loss opens with one total column; the net row is labelled once (V-31).
- A report outside the person's role says so plainly, with no Retry button (V-37).

## Banking
- Bank accounts: no repeated "Not Available"; foreign-currency accounts also show their balance in their own currency (V-18).
- The Currency filter has a visible label (V-06).
- Phone report filters stack one per row (V-20, V-21).
- The Match and Post prompt is centred (V-03).

## Settings and country
- With inventory off, Stocked Items shows only the product form (V-16).
- Report Builder Save dialog: Escape and an outside click close it; any dialog closes when its screen changes; radios sit beside their words (V-32, V-33).
- Companies outside Canada:
  - Canada-only screens (Sales tax rates, GIFI, Payroll updates, Payroll remittance, Quick calculation) show a note instead;
  - country-neutral wording elsewhere;
  - ASPE is offered only to Canadian companies (V-39).
- Warning-coloured text meets 4.5:1 contrast in light themes (V-30).
- Readable "Open →" cue (V-28); AR/AP trial balance card names (V-29).
- Module workspace density (V-38).
- Guided month-end buttons and wording; Period Locking alignment (V-34).
- The zero-activity dashboard sentence is fixed.

## Not changed / known
- Slow screens in the crawl (8–11 s) measured 2–4 s on their own. The crawl figures reflect requests queued from the screens before. Reconcile Bank Account still downloads the full workspace; this is an improvement for a later release.
- Canadian payroll screens keep their wording for non-Canadian companies until their routing is reviewed.
- Not tested on IONOS; test server only.
