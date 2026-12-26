# Tegh source tree (P0 of the architecture split plan)

This is the browser app's main file, `assets/tegh-portal-v5990.js`, split into folders by area: core, shell, banking, sales, purchases, inventory, reports, tax, payroll-canada, payroll-world, india, guided, settings, dashboard and ai. See `CODEMAP.md` for which folder owns which screen, route and menu item.

**P0 changes nothing that users see.** The build joins the files in the order given in `portal/manifest.json` and reproduces the shipped R226 file byte for byte. `--check` fails the build if one byte differs.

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

The assignment is by name, so some files are filed approximately. For example, small helpers named after a screen sit in that screen's area. P1 refines this when modules register their own routes and menu items.

## Checks (`checks.json`)
- **Syntax:** the built file is checked with `node --check`.
- **Unused functions:** functions never referenced in any shipped script, matched by name.
- **Cross-area references:** how often one area uses another area's functions. This is a baseline in P0; P1 onwards reduces it and then enforces boundaries.

## Not in P0
- Real ES modules and a Vite build. In P0 the files are still one shared scope, so a bundler would change the output. Vite arrives in P1, when files become modules with imports.
- CSS, the add-on scripts and the server, which are later phases.
