# Tegh source tree (P1 of the architecture split plan)

This is the browser app's main file, `assets/tegh-portal-v5990.js`, split into 17 area folders (core, shell, dashboard, sales, purchases, banking, ledger, inventory, advanced, reports, tax, payroll-canada, payroll-world, india, guided, settings and ai). See `CODEMAP.md` for which folder owns which screen, route and menu item.

**The tree matches the shipped R228 file** (apart from the release token, which the package step sets). The build joins the files in the order given in `portal/manifest.json`. R227 was reproduced byte for byte; R228 adds the V-60 fix. `--check` fails the build if one byte differs.

```
node tools/build_portal.mjs portal out/tegh-portal-v5990.js --check   # rebuild and prove it is identical
node tools/report_portal.mjs portal out/tegh-portal-v5990.js <assets-dir>   # refresh CODEMAP.md and checks.json
python3 tools/split_portal.py <tegh-portal-v5990.js> portal            # re-split a newer shipped file
```

## How areas are assigned
The splitter works on whole lines, in their original order:
- Each top-level function or constant, together with the comments directly above it, is one unit.
- A unit's area comes from its name (rules in `tools/split_portal.py`).
- Consecutive units of one area form one file.

The assignment is by name, so some files are filed approximately. For example, small helpers named after a screen sit in that screen's area. A `/* @area <name> */` comment above a unit overrides the name rule.

## Registries (P1)
- **Menus:** each area adds its own menu items with `teghMenuRegistry.add(module,[...])`. `teghMenuRegistry.build(order)` returns the menu list in the original module order.
- **Routes:** each area adds its own deep-link routes with `teghRouteRegistry.add({...})`. `restoreHistoryRoute` reads `teghRouteRegistry.table()`.
- To add a screen, add its menu item and route in its own area's file. No shared list needs editing.
- `tools/p1_registry.mjs` is the one-off script that moved the old shared lists into the registries.

## Checks (`checks.json`)
- **Syntax:** the built file is checked with `node --check`.
- **Unused functions:** functions never referenced in any shipped script, matched by name.
- **Cross-area references:** how often one area uses another area's functions. 2,868 at P0, 2,786 at P1. Later phases reduce it further and then enforce boundaries.

## Not yet done
- Real ES modules and a Vite build, moved to P2. The files are still one shared scope, and `TeghPortal` is a top-level global that other scripts read, so a bundler would hide it.
- CSS and the add-on scripts, which are later phases.

## Server (`server/api/`, Stage B)
- **Route map:** `api/routes.php` lists every API route, grouped by stage (`public`, `auth`, `startup`, `home`,
  `unauthenticated`, `company`) and by area. `index.php` loads the modules and runs each stage at the point where
  its routes were checked before. To add a route, add one entry in the right area; keep a more specific route above
  a general one that starts the same way. `server/tests/routes.test.php` pins 729 routes to the handler and
  arguments the earlier router chose.
- **Area files:** the six largest files are split by area. Each original file still exists and loads its parts
  first (`require_once __DIR__ . '/<part>.php'; // Stage B split`), so everything that loaded the original still
  works. Parts: `operations_{statements,reconciliation,company_delete}.php`,
  `accounting_{workspace,documents,bank}.php`, `migrations_v18_v32.php`, `migrations_v33_v39.php`,
  `ai_actions_{registry,tasks,authorization}_v5600.php`, `ai_agent_{answers,preferences,incidents,knowledge,journal}.php`,
  `entitlements_{schema40,platform}_v5610.php`.

## Add-on scripts (`addons/`)
Shipped scripts outside the portal file are imported here, byte for byte from the last release, when one is first changed.
The package step copies them into `assets/` and sets the release token. `tegh-activity-r22.js`: imported from R241, V-78 fix in R242.

## Pages (`pages/`)
`app.html` was imported in A4 L1 (31 Dec 2026) from the R247 build that gate2 serves. Its inline `<style>` declares the style
sheets' cascade layer order. The package step copies it and sets the release token.
