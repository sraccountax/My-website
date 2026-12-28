# R238 (on R237): bug fix

Schema stays 46. No server or data changes. Four browser files changed, one old browser file was removed, and the release token is now 5990-r238-fixes.

## V-76: uploading a Scotiabank Business Account or ScotiaLine PDF replaced the app with an old copy
- **Where:** Banking → Upload Statement, with a PDF in the Scotiabank Business Account or ScotiaLine for business layout. The original Statement import screen had the same problem, but nothing in the app opens it.
- **Before:** the converter loaded its bank-specific PDF reader. That reader loaded an R211 copy of the app's main module (`index-BsxPiq85-v211.js`), which started a second, old copy of the app on the same page. The screen was replaced by the R211 app: an 8-item sidebar, possibly another company selected, and the statement not imported. The user could carry on working in outdated R211 screens.
- **Now:**
  - The PDF and spreadsheet readers take their one helper from the main module the page already runs.
  - The converter and the main module load the readers under the release token, so a browser never reuses a cached R237 copy.
  - The R211 copy is no longer used, so it is removed from the package.
  - The readers' own reading code is unchanged.
- **Files:**
  - `assets/pdfStatementImport-BTobSMtl-v211.js`
  - `assets/spreadsheetStatementImport-R-lkb343-v211.js`
  - `assets/index-BsxPiq85-v2817.js`
  - `assets/tegh-bank-converter-v5990.js`
  - removed: `assets/index-BsxPiq85-v211.js`
  - the release token in `app.html`, `.htaccess` and the gate, preflight and portal files.
- **Packaging:** these four files now carry the release token as well, so the next package changes it in them too.
- **Deploying over an existing install:** an old `assets/index-BsxPiq85-v211.js` left on the server does no harm, because nothing loads it any more. It can be deleted.
