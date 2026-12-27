# R229 (on R228): two fixes (V-61, V-62)

Both faults were found by the P2a checks on the test servers. Neither changes accounting figures.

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

## Not changed
- Schema stays 46. No data change and no change to accounting behaviour.
