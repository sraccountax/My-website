# R250: V-90 follow-up (on R249)

Schema stays 46. No database upgrade step. No configuration change. No accounting data changes. Browser code only.

## What round r249a found

Round r249a (R249, sha256 40363d22…) had three failures that passed on R248.

- **UI-01 and UI-02** (77-r199, dashboard at 1440 and 390 px): the check for clipped sidebar and header labels found ", go to Dashboard". This was R249's visually hidden destination text in the brand. A 1 px visually hidden span has a scroll width larger than its box, so any clipped-text check reads it as cut off.
- **BN-01** (24-beta): the check required the beta notice's spoken name to start with the full notice text. R249 deliberately starts the name with the words shown on the button (WCAG 2.5.3) and then gives the full notice. The check was written for the old name. It now requires the name to start with the visible words and still contain the full notice (`continuous-testing/tools/24-beta.mjs`). The app is unchanged here.

## Fix

**Sidebar brand.** The name comes from the brand's visible words: "TEGH The Efficient General Ledger Hub". The destination is the description, from the title: "Go to Dashboard", or "Go to Guided Home" in Guided mode. Screen readers read the description after the name, and it also shows as the hover tooltip.

The brand has no aria-label and no hidden text. A hint left by R249 is removed. The space between "TEGH" and the tagline stays.

An aria-label of the visible words plus the destination was also tried. axe-core 4.14 still flagged it at 1440 px, so that approach was dropped.

- Changed source: `tegh-src/portal/shell/0215-installSidebarBrandHome.js`.
- Changed test: `tegh-src/tests/v90-label-in-name.test.mjs`. It fails on R249 ("where it goes is the description") and passes on R250.

## Proof before the package

These checks ran on gate with the R249 portal and then the R250 portal, served in through a browser route. No server files changed, and the pre-fix build is byte-identical to the served file. The test user was synthetic: an Admin copy of a test account.

| | R249 | R250 |
|---|---|---|
| Clipped labels in sidebar and top bar (UI-01/UI-02 rule), light and dark, 1440 and 390 px | ", go to Dashboard" in all 4 | none |
| axe label-content-name-mismatch | none | none |
| Full WCAG 2.1 A/AA scan | 0 violations | 0 violations |
| Name and description Chrome gives the brand | "TEGH … HUB , go to Dashboard" | "TEGH THE EFFICIENT GENERAL LEDGER HUB", description "Go to Dashboard" |
| Enter on the brand | Dashboard | Dashboard |
| Beta notice name (desktop / phone label) | "Private beta · sample data only. Private beta: use sample data only. …" / "Beta" | same |

All tegh-src tests pass. The typecheck finds 0 errors.
