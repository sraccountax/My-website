# R246: bug fixes V-82 to V-86 (on R245)

Schema stays 46. No database upgrade step. No configuration change. No accounting data changes.

These were cosmetic warnings from the round r245a screen crawl. The owner asked for them to be fixed, so they were logged as defects. Every change is a layout or wording change on screen. No posting, tax, payroll or report figures change.

## V-82: fields misaligned
- **Create Company:** the hidden dropdown behind the Accrual / Cash cards is no longer a keyboard tab stop. The cards are the control. (`assets/tegh-portal-v5990.js`)
- **Account Access › Password & security:** the three password fields share a half-width card. "Confirm new password" wrapped onto two lines and its box sat 18 px lower. There is now one field per row. (`assets/tegh-foundation-r22.css`)
- **Opening Balances:** the "Show" filter is at least 12rem wide, no longer squeezed to 134 px. (`assets/tegh-foundation-r22.css`)
- **Expense Vouchers:** "Book an imported bank transaction" takes its own row instead of sitting 12 px low beside Vendor and Date. (`assets/tegh-foundation-r22.css`)

## V-83: checkboxes and radio buttons stretched to 18×39 px
The shell's 39 px minimum height for form inputs no longer applies to checkboxes and radio buttons, which are now 18×18. This was seen on Preferences and India Masters. (`assets/tegh-foundation-r22.css`)

## V-84: Canadian wording on a UK or India company
Add company always opened with Canada selected, so the form showed "Canadian companies keep their books in CAD, because GST/HST…". It now starts in the active company's country and province, and still defaults to Canada when there is none. (`assets/tegh-portal-v5990.js`)

## V-85: large, mostly empty cards
- **Help Centre:** questions are listed in two columns from 1100 px wide.
- **Tegh Assist:** "No findings" is a compact, centred note.
- **Match and Post:** the "Select Bank Transactions" prompt is as tall as its message, not the full height of the list, and stays in view while the list scrolls.
- **Tax Code Report:** a company with no tax codes sees what to add and an Add Tax Code button. It used to see one short line.
- **Module pages:** at tablet width, a lone option, or the last of an odd number, spans the row.

Changed files: `assets/tegh-foundation-r22.css` and `assets/tegh-portal-v5990.js`.

## V-86: unreadable Tegh Assist subtitle
An old rule painted the subtitle white from when the banner was dark. The banner is light now, so the text could barely be seen. The rule now covers only the dark boundary banner it was meant for. (`assets/tegh-r120.css`)

## Checks
These were run on the local test servers (gate), not on IONOS. Each screen above was opened with the changed files served in place and measured; the screenshots were reviewed. The full round result is recorded separately.
