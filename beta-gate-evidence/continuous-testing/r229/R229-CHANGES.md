# R229 (on R228): five fixes (V-61 to V-65)

V-61 and V-62 were found by the P2a checks on the test servers. V-63 and V-64 were found by the first R229 gate and second-server round, V-65 by the second R229 gate. None changes accounting figures that were already posted.

# V-61: the "Canada only" notice showed the wrong heading in India-edition companies

## Fault
- **Symptom:** in an India-edition company, opening a screen that applies only in Canada (for example Tax Codes, Payroll Updates or Payroll Center) showed the notice page with the heading of an earlier notice. For example, Tax Codes showed "Payroll Center". The heading also changed after a refresh.
- **Cause:** every notice used the same page name, and a page is kept once it has been shown. The next notice therefore reused the first one with its heading. The notice for companies outside Canada had been given one page per screen in R224, but the India notice and the GIFI notice had not.
- **Reproduced on the test server:** Back, Forward and refresh on 106 routes for an India-edition company: Back 100/103, Forward 101/103, refresh 104/106. Every miss was one of these notices. The same counts appear on R228.

## Change (browser only, `assets/tegh-portal-v5990.js`)
- The India notice and the GIFI notice are built fresh each time they open, so the heading is always the screen's own.

# V-62: the worldwide Payroll Register never loaded

## Fault
- **Symptom:** in a company on the worldwide payroll (any country other than Canada, outside the India edition), Payroll › Payroll Registers showed "Payroll route not found." The register could not be viewed, exported or printed.
- **Cause:** the screen sent the period inside the route name (`world-payroll/register?from=...&to=...`). The server compared the whole text with `register`, so no route matched, and the dates never arrived.
- **Why the tests missed it:** no gate suite covered the worldwide payroll, and the crawl reported only server errors (5xx), not a missing route (404).

## Change (server, `api/index.php`)
- The server separates a route name from a query string inside it before routing, and passes the parameters on. A parameter that is also sent on its own keeps that value. This also fixes the screen for a browser that still has the old script cached.

## Tests added
- New gate suite `92-r229`. It sets up a UK company on the worldwide payroll with two employees, runs and posts a monthly pay run (checking the gross pay and that the journal balances), and reads the register through the API and on the screen. It then pays and reverses the run, and checks the V-61 notice headings in any order and after a refresh.
- The crawl now reports any request for an API route that does not exist (G-26).

# V-63: a paid worldwide pay run could not be reversed

## Fault
- **Symptom:** in a company on the worldwide payroll, reversing a pay run that had already been paid failed with "The server could not complete this request. No accounting changes were confirmed." Posted runs that were not yet paid could be reversed.
- **Cause:** a paid run has two journal entries, the posting and the net pay payment, and the reversal writes one reversing entry for each. Both reversing entries were given the same source (`world_pay_run_reversal` and the run), and the books allow one entry per source. The second insert was refused, and the whole reversal was rolled back.
- **Found by:** the new gate suite 92-r229 (WP-04). The server log recorded the duplicate-key error for request 6f28d6474e262f13.

## Change (server, `api/world_payroll_r220.php`)
- The reversal of the payment now has its own source type, `world_pay_run_payment_reversal`. The reversal of the posting keeps `world_pay_run_reversal`. The Canadian payroll already works this way (`payroll_payment_reversal`, `payroll_accrual_reversal`).
- No stored data needs repair: before this fix, a paid run could never be reversed, so no partial reversals exist.

## Checked on the test server
- Pay on 30 Sep, then reverse on 1 Oct: the run is reversed, four entries exist (posting, payment and one reversal of each), and the books balance. A payment dated before the pay date is still refused.

# V-64: Report Builder raised a browser error if New, Save or Save as was clicked while it was loading

## Fault
- **Symptom:** Reports › Report Builder shows its New, Save and Save as buttons before its report list has loaded. Clicking one in that moment raised a browser error ("Cannot read properties of null"). On a slow connection a user can do this.
- **Found by:** the four-at-a-time crawl on the second test server, which is slower than a single crawl.
- **Reproduced:** with the report list held back for 6 seconds, all three buttons raised the error on the R229 test build. With the fix: no errors, and New works once the list has loaded.

## Change (browser, `assets/tegh-report-builder-r184.js`)
- The buttons do nothing until the report list has loaded.

# V-65: a screen reopened while a save was finishing showed "The workspace changed while this request was loading"

## Fault
- **Symptom:** saving something and then opening a screen straight away (for example saving a product's GST rate in Tax Set-up and opening Tax Set-up again, or switching to a phone-width layout) sometimes showed only "The workspace changed while this request was loading. Refresh the current screen." instead of the screen.
- **Cause:** when a save finishes, Tegh marks every read that started before it as out of date, so no screen shows figures from before the save. A read that was running at that moment was ended with that message, even though the person was still in the same company and the right step was simply to read again.
- **Found by:** the second R229 gate (suite 76-r198, UI-03). Reproduced: saving a product and reopening Tax Set-up at once failed 9 of 15 times.

## Change (browser, `assets/tegh-portal-v5990.js`, the shared request function)
- A read overtaken by a save is read again (at most twice) while the person is still in the same companies with the same access. A change of company or access still ends the read as before, so no screen can show another company's data.

## Checked on the test server
- Save and reopen: 15 of 15 and 15 of 15 show the full screen. A new test (76-r198 V65) repeats it 6 times in every gate.

## Not changed
- Schema stays 46. No data change. Accounting behaviour changes only in that a paid worldwide pay run can now be reversed (V-63).
