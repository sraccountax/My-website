# R231 (fixes) on R230: V-66, V-67, V-68

## V-66 Menu badge unreadable in the light theme
- **Where:** the count badge on the open menu group in the sidebar or top menu, for example Banking "2500", light theme.
- **Before:** near-white text (#fffdfa) on the amber badge (#f7bd62): contrast 1.66:1, below the WCAG AA minimum of 4.5:1. The dark theme was fine.
- **Cause:** `assets/tegh-theme-r203.css` gives every element inside the active menu item the active text colour, and that reached the badge.
- **Fix:** a more specific rule keeps the badge text dark (#231913, 10.17:1) on an active item, in both themes.
- **Found by:** the new accessibility check (axe-core, WCAG 2.0/2.1 A and AA) of every menu screen.

## V-67 Amounts typed as hexadecimal or scientific numbers were accepted, and half cents rounded down
- **Where:** every amount the browser reads from a field (journal debits and credits, pay amounts, opening balances, cash thresholds and other money fields; `centsFromInput`, used in 45 places, and `parseCanadianAmountCents`). The free-text amount fields allow any text.
- **Before:** the text went through JavaScript's `Number()`: "0x10" was taken as $16.00, "1e3" as $1,000.00, and a half cent followed the binary value, so 1.005 became 1.00 and 0.145 became 0.14. "$1,234.56" or "1 000" was refused.
- **Fix:** amounts are read as decimal text (digits, one point, optional sign; $, spaces and thousands commas ignored), anything else is refused with "Enter a valid amount.", and a half cent rounds up (1.005 → 1.01, −1.005 → −1.01). Amounts with two decimals give exactly the same cents as before.
- **Test:** `tegh-src/tests/money.test.mjs`, 2,075 checks (typed amounts, display in en-CA and en-IN, round trip of every cent from −$10 to $10): 0 failures; the old code fails 16.

## V-68 From and To sometimes beside their date fields while the other fields sat under their labels
- **Where:** forms with a field grid, seen on Payroll › Payroll Registers (From, To beside the date; Employee and Quick Period above their field). Seen twice in four-at-a-time crawls (G-25 in R228, again in R231a); not in single openings.
- **Cause:** `assets/tegh-activity-r22.js` puts the words From / To / Bank account beside their field (an R26 rule) only when the label text is still bare. The required-field dot wraps that text in a span. Which of the two ran first decided the layout.
- **Fix:** labels inside a field grid are left stacked like their neighbours, and the label words are read the same way before or after the dot wraps them, so the result no longer depends on timing.
- **Test:** the old and new rule run on the real Payroll Registers labels in both states: old, bare text → From/To beside the field (the bug); new → stacked in both states.

Release token `5990-r231-fixes`. No schema, server or data change.
