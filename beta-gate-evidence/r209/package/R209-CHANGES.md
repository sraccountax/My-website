# R209: sidebar corrections and no green in any mode

Tegh 5.9.9, build 5990, Schema 46, on top of R208. Release token `5990-r209-theme`. There is no migration, and no accounting or permission logic changed. The PHP edits change colour strings in emails and in the default invoice-template colour for new companies.

## Sidebar
- **Two items were highlighted at once.** An expanded group (for example Payroll Support) kept the copper pill after you moved to another page (for example Settings). Now only the current page gets the copper pill; an open group has a faint tint.
- **Phone drawer.**
  - In light mode it was a white panel, unlike the graphite desktop sidebar.
  - In dark mode its labels were near-black on the graphite rail, and the current item was a grey pill with unreadable text.
  - It now matches the desktop sidebar in both themes: a graphite rail, light labels and a copper current item.
- **Phone drawer header:** the divider line ran through the logo. The header now fits its content.
- **Sidebar icons and group arrows** were a blue-grey. They now use the rail's own text colour.
- **Collapsed rail:** the expand button had a gold outline over the logo.
- **The version dot** was green.

## Green removed in every mode
- **Status greens are now copper or neutral** (profit, paid, Active, "all caught up", chart and income accents):
  - green text and solid green fills become copper;
  - pale green panels become the neutral inset;
  - green borders become the neutral edge.
  - Red (errors, overdue) and amber (warnings) are unchanged.
- **Dark mode now takes the light rule's colour role more reliably**, so profit and similar figures are copper in both modes.
- **Outside the stylesheets**, the old teal/green was replaced in:
  - the sign-in step-up dialog and the startup-recovery page;
  - the sign-in, MFA, invitation and client-view email templates;
  - printed invoices, statements and reports, and the PDF fallback accent;
  - the default "Tegh Standard" invoice-template colour for new companies (Canada and India). Existing companies keep any colour already saved;
  - one chart fill.

## Checks
- On the local HTTPS test host with synthetic companies, the 29 screens were checked in Light, Dark, System-light and System-dark at 1440 px and 390 px. The automated check now flags any green (hue 85–200) in text, fills, borders, shadows and SVG charts. It also checks contrast, light and dark islands, button style and overflow. The final pass is clean; the one exception is the sign-in story panel, which is graphite by design.
- The sidebar was screenshotted and reviewed in every state: each group open, hover, collapsed, the Settings page and the phone drawer, in both themes.
- Not covered: the IONOS host, real email clients (the templates were changed but not rendered in a mail client), and printed or PDF output from a browser print dialog.
