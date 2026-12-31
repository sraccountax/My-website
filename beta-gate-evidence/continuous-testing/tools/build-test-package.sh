#!/bin/bash
# Build a TEST package (never shipped) from the last committed ZIP (R228) plus everything changed since, all of it from git:
#   - tegh-src/server (api/ and config.example.php), tegh-src/portal (built), tegh-src/addons, tegh-src/styles, tegh-src/pages/app.html;
#   - R229 V-63/V-64 report-builder hunk (r229/r229-v63-v64.patch; the payroll half is already in tegh-src/server);
#   - tegh-app/assets copies carrying V-77 (R228 files + the fix, committed in 53d2239 and 0e2c9cb);
#   - R238 V-76: the PDF and spreadsheet readers import the main module the page runs, and the R211 copy is removed;
#   - the style sheets that R241 A1 retired are removed; one release token; a fresh FILE-MANIFEST.sha256; files 0644.
# Usage: build-test-package.sh <work dir> <release token> <out zip>. Keep the ZIP in the scratchpad or /srv: never in downloads/.
set -euo pipefail
W=$1; T=$2; OUT=$3; R=$(git -C "$(dirname "$0")" rev-parse --show-toplevel); EV=$R/beta-gate-evidence/continuous-testing
BASE=$R/downloads/Tegh-5_9_9-Build-5990-Schema-46-R228-Fixes.zip; BASEC=247b85e
rm -rf "$W"; mkdir -p "$W"; cd "$W"; unzip -q "$BASE"
cp -r "$R/tegh-src/server/api/." api/; cp "$R/tegh-src/server/config.example.php" config.example.php
python3 - "$EV/r229/r229-v63-v64.patch" "$W/.rb.patch" <<'EOF'
import sys,re
s=open(sys.argv[1]).read(); parts=re.split(r'(?m)^(?=--- )',s)
out=''.join(p for p in parts if 'tegh-report-builder-r184.js' in p.split('\n')[0])
open(sys.argv[2],'w').write(re.sub(r'(?m)^(---|\+\+\+) \S*/(assets/[^\s]+).*$', r'\1 \2', out))
EOF
patch -p0 -s < .rb.patch; rm .rb.patch
for f in $(git -C "$R" diff --name-only $BASEC HEAD -- tegh-app/assets); do git -C "$R" show HEAD:$f > assets/$(basename $f); done
for f in pdfStatementImport-BTobSMtl-v211.js spreadsheetStatementImport-R-lkb343-v211.js; do
  sed -i 's#from"./index-BsxPiq85-v211.js?v=212"#from"./index-BsxPiq85-v2817.js?v=5990-r228-fixes"#' assets/$f
  grep -q 'index-BsxPiq85-v2817.js?v=5990-r228-fixes' assets/$f; done
rm -f assets/index-BsxPiq85-v211.js
node "$R/tegh-src/tools/build_portal.mjs" "$R/tegh-src/portal" assets/tegh-portal-v5990.js > /dev/null; node --check assets/tegh-portal-v5990.js
cp "$R"/tegh-src/addons/*.js assets/; cp "$R"/tegh-src/styles/*.css assets/; cp "$R/tegh-src/pages/app.html" app.html
for f in tegh-invoice-reports-r20 tegh-layout-r15 tegh-output-hotfix-v5710 tegh-professional-output-v5950 tegh-reference-r19 tegh-shell-v5950 tegh-workspace-r17 tegh-workspace-r18; do rm -f assets/$f.css; done
grep -rlE "5990-(r228-fixes|r241-v77|r247-v88)" --include=*.js --include=*.html --include=*.php --include=.htaccess . | while read f; do sed -i -E "s/5990-(r228-fixes|r241-v77|r247-v88)/$T/g" "$f"; done
for f in tegh-build.json PACKAGE-MANIFEST.json RELEASE-MANIFEST.json; do sed -i "s/\"cacheToken\": \"5990-r228-fixes\"/\"cacheToken\": \"$T\"/" $f; done
N=$(find . -type f ! -name FILE-MANIFEST.sha256 | wc -l)
python3 - "$N" <<'EOF'
import json,sys
for f in ['tegh-build.json','PACKAGE-MANIFEST.json']:
  d=json.load(open(f)); d['fileManifest']['entries']=int(sys.argv[1]); json.dump(d,open(f,'w'),indent=2,ensure_ascii=False)
EOF
find . -type f -exec chmod 644 {} +; find . -type d -exec chmod 755 {} +
find . -type f ! -name FILE-MANIFEST.sha256 | sed 's#^\./##' | LC_ALL=C sort | xargs -d '\n' sha256sum > FILE-MANIFEST.sha256; chmod 644 FILE-MANIFEST.sha256
sha256sum -c --quiet FILE-MANIFEST.sha256
for f in api/*.php; do php -l "$f" > /dev/null; done; for f in assets/*.js; do node --check "$f"; done
python3 "$EV/tools/asset-imports-check.py" "$W" | tail -1
rm -f "$OUT"; zip -q -r -X "$OUT" .; sha256sum "$OUT"
