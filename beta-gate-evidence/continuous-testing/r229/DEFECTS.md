# R229 defects

| ID | Where | Expected | Actual | Cause | Fix | Evidence | Status |
|---|---|---|---|---|---|---|---|
| V-61 | India-edition company: a screen that applies only in Canada (Tax Codes, Payroll Updates, Payroll Center) | The notice is headed with that screen's name | The heading of an earlier notice, e.g. Tax Codes headed "Payroll Center"; it changed after a refresh | All of these notices shared one page name, and a page is kept once shown | The India notice and the GIFI notice are built fresh each time (browser only) | Navigation check, India-edition company: R228 Back 100/103, Forward 101/103, refresh 104/106, every miss one of these notices (`nav-r228-india.json`); identical on P2a | Fixed in R229; verification running |
| V-62 | Payroll › Payroll Registers, every company on the worldwide payroll (UK, India outside the edition, other countries) | The register for the chosen period | "Payroll route not found." The register never loaded | The screen sent the period inside the route name; the server matched the whole text and never received the dates | `api/index.php` splits a query string out of the route before routing (`r229-server.patch`) | API on gate2: 404 before, 200 with the period applied after (UK and India-country companies); reversed dates refused with 422; screenshot `v62-payroll-register-r228.png` | Fixed in R229; full gate pending |

## Test defects and gaps
| ID | What happened | Fix |
|---|---|---|
| G-24 | Tegh Intelligence listed 150 items in round r228c and 93 in p2a1. The count is computed by the server from the seeded data, identically for both packages. It varies between seeded rounds. | No app change. The cause of the variation (seeding order under parallel requests) is to be found with the invariant testing (Q11). |
| G-25 | One crawl screenshot showed the Payroll Registers date fields beside their labels instead of under them. Not reproduced in 14 opens on either build, in the crawl's own order. | Watched in later crawls; the visual regression check (Q7) will catch a repeat. |
| G-26 | No gate suite covered the worldwide payroll, and the crawl reported only 5xx server errors, so V-62's 404 was never flagged. | New gate suite `92-r229` (set-up, pay run, posting, register on API and screen, payment, reversal, V-61 headings). The crawl now reports any request for a missing API route. |
