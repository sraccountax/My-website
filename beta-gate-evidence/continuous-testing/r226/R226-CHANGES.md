# R226 — premium-quality round (continuous testing round 21; includes R225)

Browser assets only: the portal, professional output and theme files. No PHP change, no schema change; schema stays 46. No migration.

R225 was not shipped as its own package, so R226 contains both sets of changes. Each change has a regression that fails on the build before it and passes after it:
- the R225 items: `regress-r225.mjs`, MR-81 to MR-88, which fail on R224;
- the R226 items: `regress-r226.mjs`, MR-89 to MR-96, which fail on R225.

## R225: owner requests and open items
- **Guided mode is for Canadian companies only (G-21).**
  - A company outside Canada, or on the India edition, always opens in Full Accounting.
  - The switch, Bookkeeping Mode settings, profile and welcome screen do not offer Guided, and they say why: "Guided mode is for Canadian companies. Companies in <country> use Full Accounting."
  - Guided Home opens the dashboard. Canadian companies are unchanged.
- **Stock keepers (V-40).** A finance screen opened by link shows only its title, the back button and "This screen is not part of your role". No create buttons, search or filters are shown.
- **Payroll outside Canada (V-41, V-42).**
  - Employees and Payroll History open the company's own payroll.
  - Payroll Verification (CRA) shows the Canada-only note.
  - Each Canada-only note now appears under its own screen's title.
- **Wording outside Canada (V-43, V-44).**
  - Tax Codes and Company Setup use country-neutral wording, and the Canadian starter tax codes are not offered.
  - The Bookkeeping Guide follows the selected company.
- **New dashboard (V-45).** It shows the Tegh brief under the summary cards.
- **Reconcile Account (P-02).** It reads only the bank account list, not the whole company workspace.

## R226: found by the round-21 crawl (16 configurations, 131 screens, 12,188 controls)
- **Company Details outside Canada (V-46).**
  - The labels read "Registered to charge sales tax, VAT or GST" and "Tax registration number".
  - The GST/HST rate and PST fields are hidden. The note says tax is charged through tax codes.
  - The labels follow the Country field as it changes. Canadian companies are unchanged.
- **Account & Access (V-47, V-54).**
  - Short values such as "Standard" no longer break inside the word.
  - On a phone the Company Access card uses the full width; it used 228 of 347 px before.
- **Help Centre (V-48).** The heading band's small heading, sentence and search label were dark brown on copper, about 1.1–2:1. They now use the on-copper ink: 7:1 in light mode and 5:1 in dark mode.
- **India edition payroll (V-49).**
  - Pay Runs, Salary Structures and Payroll Registers are separate pages, each titled after its menu item.
  - The tab row that repeated the Payroll menu is removed.
  - Each page has its own route, so Back, Forward and refresh keep it.
- **New Expense Voucher (V-50).** The "(net, before tax)" note now sits under the Amount box, so the boxes in that row line up. It had pushed the box 26 px lower.
- **Bank Transactions filters (V-51).**
  - The filters are laid out as one grid, with every label above its box.
  - The search box spans two columns. It was 83 px wide at 768 px.
  - Apply, Clear and Refresh newest are on one row.
  - At 1440 px, Bank Account no longer overlaps Category.
- **Tegh Native Intelligence on a phone (V-52).** "Not checked" and Check Local Storage wrap with space between them.
- **Audit History › Run integrity check (V-53).**
  - The check is recorded first, and the audit list and results are read after it. Before, the read was thrown away as "The workspace changed while this request was loading" and the click raised an unhandled browser error.
  - A failure now shows a message, and the button is disabled while the check runs.

## Checked and not changed (false alarms of the crawl)
- **"TDS" on Account & Access.** It is part of test company names (IN6 TDS …).
- **"GST/HST" on Add Company and on the Client Dashboard Demo.**
  - The new-company form starts on Canada and changes its wording when the country changes.
  - The demo shows a fixed Canadian sample company, labelled "Demo · sample figures".
- **Oversized checkboxes on Appearance.** These are radio cards. The detector measured the label rows.
- **Narrow fields beside wide ones.**
  - Accounting Basis on Add Company is a two-choice control.
  - Show on Opening Trial Balance is a short select.
- **Empty card areas.**
  - Help Centre "All Questions" is an accordion list.
  - Match and Post and Tax Code Report have no data yet on the test companies.
- **UK company asked for Guided.** It opened in Full Accounting, as intended (G-21).
