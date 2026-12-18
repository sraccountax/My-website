# R210: country per company, home currency locked, transaction currencies, new public site look

Tegh 5.9.9, build 5990, Schema 46, on top of R209. Release token `5990-r210-country`. There is no migration and no schema change. Accounting postings, permissions and company isolation are unchanged.

## Sign-in and companies
- **No edition at sign-in.** The Canada/India chooser is gone from the sign-in screen, and an old `?edition=in` link signs in normally. The country belongs to each company, so one sign-in can hold Canadian, Indian and other companies together.
- **Country is chosen when a company is created.**
  - Canada → the Canadian set-up, unchanged.
  - India → the India set-up (GST, TDS, India payroll), when the India pack is on for that person. When it is off, the company is created in the general set-up in INR, and India-only details are not stored. Nothing tells the person a pack is missing.
  - Any other country → a general set-up with the chart of accounts, tax codes and reports, and the home currency of that country by default.
- **A person's first company** starts with "Where is the business?", then shows the matching form.
- **Each company opens with its own rules.** India pages answer only for India companies. A Canadian company in the same session is never refused as an "edition mismatch". That refusal was the most likely cause of pages showing "This page could not load" or "Unable to load current balances" after switching companies. It is removed.
- **New customers and vendors** default to the company's own country (they defaulted to Canada).

## Currencies
- **The home currency is chosen from the world's currencies at creation and cannot be changed afterwards.** The server refuses a change (`home_currency_locked`), and Company Details shows it as fixed.
- **Worldwide currencies are always available.** They no longer depend on the old site switch. New companies keep the existing rate rule: a typed exchange rate is accepted. "Rates by date" stays an opt-in under Currency Exchange Rates. It is also the default for new companies when the old Worldwide currencies switch is set for that person, as in R181.
- **Transaction currencies** (Settings › Currency Exchange Rates):
  - **Remove a currency.** It is deleted with its rates if nothing uses it. If any document uses it, it is deactivated instead and its history stays. The home currency cannot be removed.
  - **Delete one dated exchange rate.** Documents keep the rate they were recorded with.
  - Both actions are audited.

## Public site and icon
- **The browser-tab icon was green.** The root `favicon.ico`, `favicon.png` and `favicon.svg` were never recoloured. They are now the copper Tegh mark, and every page links them under new cache keys, so browsers fetch the new icon.
- **The public pages use the Graphite & Copper design** in light and dark, on desktop and phone. Dark follows the system setting, and a new sun/moon switch in the header saves a choice.
- **New application captures.** Desktop and phone captures were retaken from the current app with a synthetic sample company, in light and dark. The page shows the set that matches its theme.
- **Wording.** The currency, tax and payroll cards no longer list the old seven currencies or single out one country's tax. The Terms and Privacy text is unchanged.

## Checks (local HTTPS test host, synthetic data)
- **New suite `80-r210`, 10/10 pass:**
  - US and German companies created in USD and EUR;
  - India from the company form, with the pack on and off;
  - one sign-in lists every company with its own edition;
  - India pages only for the India company;
  - home currency lock;
  - currency remove (deleted when unused, deactivated when used) and rate delete;
  - no edition control on sign-in;
  - classic and new dashboards plus 8 pages load for US, India and German companies after switching, with no load error.
- **India and related suites re-run** (IN-1 to IN-7, R181, R196, R198, R199, R200). The tests that checked the old sign-in edition were rewritten to check the new rules. The only remaining failures are IN2-06 and IN2 UI-01, which already failed on R209.
- **Page probe:** every menu and page opened without a load error. The one 422 is Month-End: the test host's clock is set back to October, so the browser's November period looks like the future. It does not happen on a correctly dated server.
- **Public pages:** 22 pages in light and dark at 1440 and 390 px; no contrast failures, no overflow and no green or teal text. The theme switch, the phone menu, and the served `favicon.ico` sizes and colour were all checked.
- **Not checked:** the IONOS host. To confirm the loading error is gone there, run `SELECT created_at,route,status,code,message FROM client_error_events ORDER BY id DESC LIMIT 50` before and after installing.
