#!/usr/bin/env python3
"""V-76 class check: no browser file may import an entry module other than the one the page runs.
An entry module (one that calls createRoot(...).render at top level) starts a whole app when imported, so a stale copy imported
by a chunk replaces the running app. Also lists imports with a fixed ?v= that is not the release token (a cached old copy).
usage: asset-imports-check.py <package dir>   exit 1 on a finding"""
import os, re, sys
pkg = sys.argv[1]; A = os.path.join(pkg, 'assets')
gate = open(os.path.join(A, 'tegh-gate-v5990.js'), encoding='utf-8').read()
token = re.search(r"ASSET_REVISION\s*=\s*'([^']+)'", gate).group(1)
base = re.search(r"BASE_MODULE\s*=\s*'/assets/([^']+)'", gate).group(1)
entries = {f for f in os.listdir(A) if f.endswith(('.js', '.mjs')) and re.search(r'createRoot\)?\([^)]*getElementById\(`root`\)\)\.render', open(os.path.join(A, f), encoding='utf-8', errors='replace').read())}
findings = []
for f in sorted(os.listdir(A)):
    if not f.endswith(('.js', '.mjs')): continue
    s = open(os.path.join(A, f), encoding='utf-8', errors='replace').read()
    for m in re.finditer(r'''(?:from|import\()\s*["'`](\.?/?(?:assets/)?([\w.-]+\.m?js))(\?v=[^"'`]*)?["'`]''', s):
        target, q = m.group(2), (m.group(3) or '')
        if target in entries and target != base: findings.append(f'{f} imports entry module {target} (the page runs {base}): a second app would start')
        if target in entries and target == base and q != f'?v={token}': findings.append(f'{f} imports {target}{q}, not ?v={token}: a different module instance')
print(f'release token {token}; page entry {base}; entry modules in package: {sorted(entries)}')
for x in findings: print('FINDING', x)
print(f'{len(findings)} finding(s)'); sys.exit(1 if findings else 0)
