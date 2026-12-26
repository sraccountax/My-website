# R227: architecture split, phase P1 (on R226)

**No change in behaviour, screens or data.** One browser file changes: the portal, plus the release token. Schema stays 46. No migration.

## What changed
- **Menus.** Each area adds its own menu items to one menu registry (`teghMenuRegistry`):
  - Receivables in `sales`, Payables in `purchases`, Payroll in `payroll-world`, Banking in `banking`;
  - General ledger in `ledger`, Inventory in `inventory`, Advanced accounting in `advanced`, Reports in `reports`, Settings in `settings`.
  - The modules and their items keep their order. The items that earlier releases appended to Reports and My account are now part of their area's list.
- **Routes.** The single route table is gone. Each area registers its own routes in one route registry (`teghRouteRegistry`). All 106 routes are kept, each with exactly the same handler.
- **Source.** The source is in `tegh-src/` in the project repository: 374 files in 17 area folders. `CODEMAP.md` there lists which file owns each screen, route and menu item.

## How it was checked
- **Browser comparison, R226 against R227.** On the same company, the menu sections and items of every module are identical. All 106 routes open the same page, title or dialog. Neither build raised a browser error.
- **Full gate on this ZIP, and the inventory crawl.** Both were run before release; see the round log.

## Not in P1
Vite moves to P2. Other scripts read `TeghPortal` as a global, and a bundle would hide it. P2 makes the India edition the first area loaded on demand, which is where a module build belongs.
