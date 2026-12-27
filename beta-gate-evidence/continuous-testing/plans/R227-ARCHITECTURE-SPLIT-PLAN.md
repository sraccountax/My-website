# Tegh architecture split plan (from R227)

Owner request (26 Dec 2026): plan the splits so Tegh is built like a premium SaaS product and is easier to maintain. A change asked for in one area should be made in that area's own files, without searching one large file.

Status: **approved by the owner (26 Dec 2026): all three recommendations accepted.** P0 starts in the round after R226 ships. Each phase is its own release and passes the full gate before it ships.

## 1. Where Tegh is today (measured on the R226 work copy)

| Part | Today | What it causes |
|---|---|---|
| Main browser file `tegh-portal-v5990.js` | 2.2 MB in 10,132 very long lines, with 721 functions. It holds every module and country: settings and users 325 KB, banking 299 KB, reports 212 KB, navigation 127 KB, Guided 120 KB, India edition 119 KB, sales 91 KB, Canadian payroll 62 KB, purchases 57 KB, world payroll 52 KB, dashboard 48 KB, and 573 KB of shared helpers | A change to one area is a change to the file every company runs. The largest single functions are 39–54 KB each (Bank Reconciliation, World Payroll, the document editor, accounting notes) |
| Country logic | 90 scattered checks inside shared screens: 55 `indiaEdition()`, 16 `countryIsCanada()`, 11 `canadaCompany()`, 8 `outsideCanada()` | The wrong-country wording found in rounds 20 and 21 (GST/HST on UK screens, Canadian payroll links outside Canada) |
| Add-on scripts | About 25 scripts (activity shell r22, registers r23, r27, reference r29, premium / modern / workflow v5700, workspace r17 / r18 …) change screens after they are drawn | Two sources of truth for each screen. Several layout bugs came from an add-on undoing a screen's own layout |
| Styles | 31 CSS files, 2.4 MB, with 6,904 `!important` | Each fix has to out-rank earlier rules. This round needed higher-specificity rules three times (V-47, V-51, role lock) |
| Lazy loading | `TeghLoadFeature` already loads 11 features on demand (charts, dashboard, OCR, forecast, invoice intelligence, report builder …) | A good base to build on |
| Server | 122 PHP files (5.4 MB). India already has 7 files of its own. The largest are migrations 234 KB, AI actions 212 KB, operations 198 KB and accounting 194 KB | Reasonably split. Heavy work (imports, matching, backfills) runs inside requests |

## 2. Target: how premium SaaS products are organised
1. **A small core** loads at sign-in: the API client, sign-in and session, company and role, the router, page shell, menus, notifications and shared form and table components.
2. **One module per area** (banking, sales, purchases, inventory, ledger, reports, payroll, settings, Guided, dashboard, AI). Each has its own folder with its screens, styles and tests, and loads only when it is opened.
3. **Country packs.** The core and modules are country-neutral. Each country pack supplies its tax set-up, tax reports, payroll rules and screens, chart template, wording, menu additions and which modes it allows. Packs: `core` (worldwide default), `canada`, `india-edition`. More countries are added as packs, mostly as configuration.
4. **One design system.** Tokens (colour, spacing, type), base styles and one set of components (buttons, fields, tables, cards, tabs, dialogs). Module styles use only these, so `!important` is not needed.
5. **A build step at packaging time.** The source is in many small files, and the build bundles them into a few cached files per module and pack. The host still receives one ZIP of static files and PHP, exactly as today. Nothing has to be installed on IONOS.
6. **Server modules and background jobs.** Each area's PHP sits in its own folder behind one route map. Imports, bank matching, backfills and recalculations run as background jobs with progress, not inside the user's request.

**Rule for every future change:** a request about one area changes that area's module or country pack. Changes to the core are rare and are reviewed on their own.

## 3. Phases

Every phase changes the structure without changing what the user sees. The exit criteria are the same each time:
- the full gate passes on the exact ZIP;
- the inventory crawl shows the same screens and controls as the previous release (no screen or control lost);
- the sign-in time and bytes loaded are measured and are no worse.

| Phase | What moves | Done when |
|---|---|---|
| **P0 Foundations** | Source tree in folders and a build step (ES modules + Vite) that first produces the **same** single portal file. A `CODEMAP.md` saying which folder owns which screen and route. Checks in the build: lint, unused code, and module boundaries (a module may not reach into another's internals). Sign-in timing baseline on a normal and a slow device | Built output behaves exactly like R226 (full gate) |
| **P1 Core and registry** | Core extracted. Modules register their menu items, routes and page openers in one registry, instead of the big switch tables in the portal | The menu, routes, Back and Forward, and refresh work for every crawled screen |
| **P2 Country packs** | Pack interface (`matches(company)`, wording, tax screens, payroll screens, reports, menu changes, `guidedAllowed`). India edition first (119 KB, mostly self-contained), then Canada (CRA, GIFI, Canadian payroll, GST/HST/PST), then the worldwide default | **No country check left outside the packs** (90 → 0). Canada, India, India edition and UK crawls are clean. The country-wording probe passes |
| **P3 Split the big modules** | Banking, settings and users, reports, sales, purchases, Guided, dashboard and AI move into their own modules. The 39–54 KB functions are broken into screens and components | The main portal file holds only the core (target under 400 KB). Each module loads when it is opened |
| **P4 Fold in the add-on scripts** | Each of the ~25 add-on scripts is merged into the module it changes, then removed | No script changes another module's screen after it is drawn |
| **P5 Design system** | Tokens, base and components. Module styles move next to their modules. The 31 stacked CSS files are retired one by one | `!important` goes from 6,904 to under 200 (only for print and accessibility overrides). Light, dark, phone, tablet and wide crawls are clean |
| **P6 Server modules and jobs** | PHP grouped by area under one route map. The largest files are split. A job queue for imports, bank matching, backfills and recalculations, with progress on screen | Requests stay under 2 s while a large import runs (this also covers the V-57 class) |
| **P7 Reporting summaries** (optional) | Monthly account balances kept current as entries post, used by the trial balance, ledgers and financial statements for large companies | The volume company's reports answer in under 1 s and match the recomputed figures exactly |

Order: P0 → P1 → P2 (India edition) → P2 (Canada, worldwide) → P3 → P4 → P5 → P6 → P7. Each phase is one or two rounds. P2 brings the largest drop in bugs, P3 and P5 the largest gain in maintainability.

## 4. How each phase is kept safe
- **No behaviour change mixed in.** Bug fixes and features go into separate releases.
- **Moves, not rewrites.** Code is moved first, behind the registry, and improved later in its own module.
- **Same tests.** All of these run on every phase:
  - the full gate (765+ checks);
  - the inventory crawl (16 configurations, 131 screens, 12,188 controls);
  - the regressions MR-1 to MR-96;
  - the first-time, payroll and create-again journeys.
- **Inventory diff.** The crawl compares screens, controls and routes with the previous release. Any loss blocks the release.
- **Rollback.** The previous ZIP stays deployable. No phase changes the database schema, except P6 (job table) and P7 (summary table), which are additive.

## 5. Measures reported each phase
- Bytes and script time at sign-in, for a Canadian, India-edition and UK company.
- Country checks outside packs (target 0).
- `!important` count and number of CSS files.
- Size of the core file, and the largest function.
- Files touched per change in the following rounds (target: one module or pack).

## 6. Decisions for the owner
1. **Framework.** Recommended: no full React or Vue rewrite now. Use plain ES modules with a build step and one component layer. A framework rewrite of 2.2 MB of working screens would carry a high regression risk. New, self-contained screens could later use a framework if wanted.
2. **First country pack.** Recommended: the India edition (P2), because it is the most self-contained and has had the most country bugs.
3. **Start.** Recommended: after R226 ships and V-57 is fixed, P0 in the next round.

**Owner decision, 26 Dec 2026:** go with the recommendations:
- no framework rewrite;
- the India edition is the first country pack;
- P0 starts after R226.

## P0 result (26 Dec 2026, 17:30 IST): done
- **Source tree** (`tegh-src/`): the R226 portal file is split into 350 files in 15 area folders.
  - core 643 KB, banking 274 KB, settings 268 KB, reports 202 KB, shell 177 KB, guided 127 KB, india 103 KB, sales 91 KB, payroll-canada 68 KB, purchases 57 KB, payroll-world 52 KB, dashboard 48 KB, ai 48 KB, tax 19 KB, inventory 15 KB.
  - `portal/manifest.json` gives the order.
- **Build:** `tools/build_portal.mjs --check` rebuilds the file **byte-identical** to the shipped R226 file (sha256 aeae364a…). The app is unchanged, so R226 gate 6 (790 pass, 0 fail) covers it. No new package.
- **`CODEMAP.md`:** 106 screens (page ids), 111 routes and 127 menu items, each with the file that owns it.
- **Checks** (`checks.json`):
  - the built file's syntax: ok;
  - 884 declarations, 0 never referenced (by name);
  - 2,868 references between areas (baseline, not enforced yet).
- **Sign-in baseline** (`p0/sign-in-baseline.json`). Median of 3 cold runs at 1440 px:

| Company | Open → sign-in form | Sign-in → dashboard | Slowed 4× device |
|---|---|---|---|
| Canada (large) | 0.74 s | 2.06 s | 4.27 s |
| India edition | 0.73 s | 1.54 s | 3.47 s |
| United Kingdom | 0.73 s | 1.73 s | 3.56 s |

  Every company type loads the same 23 script files (945 KB compressed) and 20 style files (382 KB). Browser script time after sign-in: 110–200 ms (440–640 ms on the slowed device).
- **Other measures** (unchanged by P0): 90 country checks outside packs, 6,904 `!important`, 31 CSS files, core = the whole 2.2 MB file.
- **Change from the plan:** the Vite build is moved to P1. In P0 the files are still one shared scope, so a bundler would change the output. P0 uses a plain ordered join that proves byte identity.
- **Next: P1 (core and registry).** Modules register their menu items, routes and page openers in one registry. The files become ES modules with a Vite build. It ships with a full gate and an inventory crawl that must match R226's screens and controls.

## P1 result (26 Dec 2026, 22:40 IST): done, shipped as R227
- **Registries:** menus come from `teghMenuRegistry` (10 modules, original order) and routes from `teghRouteRegistry` (106 of 106, same handlers). Each area registers its own items.
- **Acceptance:**
  - Menus are identical in all 16 crawl configurations.
  - All 106 routes open the same screen as R226.
  - Refresh passes 106/106, Back 103/103 and Forward 103/103.
  - The full gate passed (768, with the two test defects fixed and rerun).
  - The crawl lost no screen or control (every difference traced).
- **Change from the plan:** Vite moves to P2. `TeghPortal` is a top-level global read by other scripts, so bundling waits until those scripts are folded in or read it explicitly.

## Speed-ups from P2 onward (owner approved, 26 Dec 2026)
1. **Second test server (gate2):** `https://gate.test:8445`, database `tegh_gate2`, its own storage and mail sink (`tools/gate2-*.sh`).
2. **Crawl four at a time** (`tools/crawl-par.sh`). It is used only after one run is shown to match a normal crawl on the same state.
3. **Gate and crawl in parallel:** the gate on the first server, the crawl on gate2, on the exact same ZIP.
4. **Milestone packages only:** P2 complete, P3 with P4, P5, P6. Every shipped package still gets the full gate and crawl. The steps between milestones get the fast checks: identical-build proof, menu and route comparison, Back/Forward/refresh, and the crawl.
5. **P4 merged into P3**, and each phase starts as soon as the previous one passes.

## Premium practices added to the schedule (owner, 27 Dec 2026)
The owner asked for all of the practices below to be added. Test tooling goes in as soon as it is ready. App changes keep the existing rule: moves in the architecture phases, and features and fixes in their own releases.

| # | Practice | When | What is delivered |
|---|---|---|---|
| Q1 | Unit tests and an automatic check on every push | Starts with P2b | Fast unit tests for tax, rounding, posting and payroll calculations. A GitHub Actions check on each push runs syntax, lint, unit tests and the build identity check. |
| Q2 | Database changes only at install or upgrade | P6 | Every column or table added during ordinary requests moves into versioned migrations run under the upgrade lock. This removes the cause of V-58 and V-59. |
| Q3 | Error monitoring with alerts | Feature release after the P2 package | Default without an outside service: Tegh's own incident log sends an email alert to the platform owner for server errors, and browser errors are reported to the same log. An outside service such as Sentry only if the owner chooses one, because it sends error data outside. |
| Q4 | Type checking | P3 (browser), P6 (server) | Typed JavaScript checked with `tsc --checkJs`, file by file, once the code is in modules. PHPStan starts at a low level in the push check and is raised in P6. |
| Q5 | IONOS staging (books-test.sraccountax.ca, cleared by the owner on 27 Dec) | After the owner sets up access | The host checks and the gate suites run against staging, with synthetic companies and a test mailbox, for every milestone package. Results are reported as "checked on IONOS staging". Production stays off-limits. |
| Q6 | Gradual rollout and quick rollback | From P3 | Risky changes ship behind Feature Control switches, so they can be switched off without a redeploy. |
| Q7 | Visual regression | With P2b (tooling) | The crawl keeps a screenshot of every screen, compares it pixel by pixel with the previous release, and reports screens that changed. |
| Q8 | Accessibility checks | With P2b (tooling) | axe runs on every crawled screen: contrast, labels and roles. |
| Q9 | Performance budgets | P3 | Maximum script size and sign-in time per country, checked in the build and the crawl. |
| Q10 | Secret scanning | With P2b (tooling) | The synthetic test-server passwords in about 274 committed tool files move to an untracked settings file. A secret scanner runs in the push check. |
| Q11 | Invariant and fuzz testing | With P2b (tooling, gate2) | Thousands of random synthetic transactions per round on gate2. Checks: debits equal credits, AR and AP controls equal their sub-ledgers, the trial balance balances, and restore gives the same books. |
| Q12 | Post-mortems | Already done, continues | Every defect keeps its cause, reproduction and fix in DEFECTS.md. |

**Effect on the timetable:** this adds about one to two days. P2–P6 now finish around 30–31 Dec instead of 29 Dec. The tooling items run on the test servers alongside the phases where possible.
