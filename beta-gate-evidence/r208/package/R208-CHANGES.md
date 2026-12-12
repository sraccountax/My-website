# R208: colour scheme corrected on every page, in every mode

Tegh 5.9.9, build 5990, Schema 46. R208 is the supplied R207 with appearance corrections only: no PHP, database or migration changes, and no accounting behaviour changes. Release token `5990-r208-theme`.

## What was wrong
The Graphite and Copper (light) and Carbon Dark themes sat on top of 19 older stylesheets. Many old colours still showed through:
- **Primary buttons** were black in some places, copper in others and a dark gradient elsewhere. On a phone the same button could differ from desktop.
- **In Carbon Dark, copper fills were a pale salmon.** White or copper text sat on them, so some buttons and tabs were close to unreadable (1:1 to 2:1).
- **Accent colours changed between light and dark** for the same element. Labels, totals, "See All", tabs and links were neutral in one mode and copper in the other. Invoice record links were blue in dark only.
- **Leftover teal and mint:**
  - mint panels (the invoice Lines box);
  - green-grey text and borders (the top bar, the company box, the help text);
  - a mint edge on the current sidebar sub-item;
  - a teal logo.
- **The Preferences "interface preview" images** showed the old teal design.
- **Light surfaces in Carbon Dark:**
  - the month-end stage bar (a white gradient over unreadable step labels);
  - the month-end heading (dark text on dark);
  - the journal line remove button;
  - the preview image plate.
- **Phone-only problems:**
  - the active "Settings" item in the drawer was light text on a light surface (1.2:1);
  - the Guided Home figure ran past the card edge.

## What changed (`assets/tegh-theme-r203.css` and the logo and preview assets)
- **One primary-button style everywhere:**
  - a copper fill with matching ink;
  - a quiet disabled style;
  - Carbon Dark uses a deeper copper fill (`--copper-fill` #c47a45 with dark ink, 5.1:1).
- **Each dark rule now takes its light counterpart's role** (ink, muted or accent), so an element keeps the same role in both modes. Links are copper in both.
- **The remaining teal, mint and green-grey colours** (text, borders, tints, inset edges and colour variables) map to the theme's neutral ink, edge and surface tokens. Status colours (paid, overdue, warnings) are unchanged.
- **Specific dark-mode surfaces fixed:** the month-end stage bar, the journal remove button, the preview plate, the Guided Home accents and the phone drawer's active item.
- **Logo mark** recoloured to graphite and copper (`tegh-mark*.svg`, `tegh-icon-180-v4600.png`), with cache keys bumped.
- **The 16 appearance preview images** were regenerated from the corrected app (side and top navigation, light and dark, both text sizes and densities).

## How it was checked
On a local HTTPS test host with synthetic companies, every page was opened in four modes: Light, Dark, System-light and System-dark. Each page was checked at 1440 px and 390 px. The 29 screens include sign-in, the dashboard, banking, invoices, the register, receipts, customers, vendors, journals, the trial balance, reports, tax codes, month-end, Data Import, users, the account, the company, Preferences, Guided Home, Command Centre, payroll, inventory, Financial Analyst, Invoice Intelligence and New Customer.

Each screen was checked for:
- text contrast against WCAG AA;
- remaining teal or mint in text, fills, borders and shadows;
- light panels in dark mode and dark panels in light mode;
- black or gradient primary buttons;
- sideways scrolling;
- page errors.

Each page was fixed and re-checked in all modes before moving to the next. The final pass of all 29 screens in all modes reports no findings. The one exception is the sign-in story panel, which is graphite by design. System mode matched the chosen light or dark mode on every page; the only differences were focus rings and animation timing. Screenshots were also reviewed by eye.

Not covered: the IONOS host itself, printed or PDF output, and screens that need data the test companies don't have (for example, payroll runs and payroll history).
