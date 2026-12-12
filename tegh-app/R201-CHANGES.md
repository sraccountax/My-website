# R201: Group & Intercompany removed

R201 is the R200 package with Group & Intercompany taken out to keep Tegh simple. It applies to the Canada and India editions. There is no migration, and Schema stays 46. Everything from R199 is unchanged.

## Removed
- **What is gone:**
  - linking companies (Company Details › Group companies);
  - the intercompany invoices panel in the Invoice Register;
  - the intercompany reconciliation, the consolidation worksheet and closing several companies at once (Month-End Close);
  - the Settings menu item;
  - `api/group_r200.php` and the `group/` API: every `group/` route answers 404;
  - the related styles in `tegh-foundation-r22.css` and `tegh-dark-r193.css`.
- **What each page shows:** Company Details, the Invoice Register and Month-End Close look and work exactly as they did in R199, including for a person with access to several companies.

## Existing data
- **Nothing is deleted or migrated.**
- **Where R200 was installed and used:** the tables `ic_pairs`, `ic_pair_accounts` and `ic_mirrors` stay in place, but nothing reads or writes them. Vendor invoices created from intercompany invoices stay as ordinary vendor invoices with their journals.
- **Where R200 was not installed, or the feature was never used:** the tables were never created.

## Tests
- **Suite 78-r200 (now 2 tests),** which checks that the feature is gone:
  - every `group/` route answers 404 and creates no tables;
  - for a person with two companies, there is no menu item and no group section on Company Details, the Invoice Register or Month-End Close, and there are no page errors.
  - It was run on the gate host before that host was lost: 2/2 PASS.
- **Full regression:** not run on this exact ZIP; see `beta-gate-evidence/r201/RESULTS.md`.
