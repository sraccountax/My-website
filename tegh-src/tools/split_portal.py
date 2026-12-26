#!/usr/bin/env python3
"""P0: split assets/tegh-portal-v5990.js into area folders without changing a byte.

Whole lines only, in their original order. A unit starts at a top-level declaration (indent 2 inside the TeghPortal
module, or column 0 after it); comment lines directly above a declaration belong to it; other lines stay with the unit
before them. Consecutive units of one area form one chunk file. manifest.json lists the chunks in order;
build_portal.mjs joins them and must give back the input file exactly (checked by sha256).

usage: split_portal.py <tegh-portal-v5990.js> <out-dir>
"""
import hashlib, json, os, re, sys

AREAS = [  # first match wins; the name is the declared function or constant
    ('india', r'india|gstr?\b|gst[A-Z_]|^gst|tds|tcs|^in[0-9]|r19[67]|pan[A-Z]|gstin|epf|esic'),
    ('payroll-world', r'worldpayroll|world_payroll|wp[A-Z]'),
    ('payroll-canada', r'payroll|paystub|t4|cpp|remittance|payrun|employee'),
    ('guided', r'guided|owner(mode|home)|bookkeepingmode|experiencemode|welcome|tutorial|onboard|ftux|firstcompany'),
    ('banking', r'bank|reconcil|statement|matchpost|transfer|cheque|deposit|import(?!ant)'),
    ('sales', r'invoice|customer|receiv|sales|quote|creditnote|estimate|salesorder'),
    ('purchases', r'bill|vendor|payab|purchase|expense|debitnote'),
    ('inventory', r'inventor|product|stock|warehouse'),
    ('reports', r'report|ledger|trialbalance|daybook|audit|ageing|aging|gifi|financial|budget|cashflow|forecast|output'),
    ('tax', r'tax|hst|pst|qst'),
    ('settings', r'company|setting|user|access|member|invite|backup|platform|admin|release|currenc|period|role|permission|entitle|feature|appearance|theme|profile'),
    ('dashboard', r'dashboard|brief|feed|insight|notice|notification|kpi'),
    ('ai', r'agent|^ai|ask|native|intel|assist'),
    ('shell', r'menu|nav|route|page|module|sidebar|topbar|search|shortcut|toast|modal|dialog|overlay|history|focus|layout'),
]
AREA_MARK = re.compile(r'^\s*/\* @area ([a-z][a-z-]*)(?::\s*([A-Za-z][\w ]{0,40}))?')
DECL = re.compile(r'^(?:  |)(?:async\s+)?(?:function\s*\*?\s*([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([A-Za-z_$][\w$]*))')

def area_for(name):
    n = (name or '').lower()
    for area, rx in AREAS:
        if re.search(rx, n):
            return area
    return 'core'

def main(src, out):
    data = open(src, 'rb').read()
    lines = data.split(b'\n')  # the last element is '' when the file ends with a newline
    units = []  # (area, name, [line indexes])
    pending = []
    for i, raw in enumerate(lines):
        line = raw.decode('utf-8')
        top = (line.startswith('  ') and not line.startswith('   ')) or (line and not line.startswith(' '))
        stripped = line.strip()
        is_comment = top and (stripped.startswith('//') or stripped.startswith('/*') or stripped.startswith('*'))
        m = DECL.match(line) if top else None
        mark = AREA_MARK.match(line) if top else None
        if mark:  # P1: an explicit area marker starts a unit of that area
            units.append([mark.group(1), mark.group(2) or mark.group(1), pending + [i]]); pending = []
            continue
        if m:
            name = m.group(1) or m.group(2)
            if name in ('teghMenuRegistry', 'teghRouteRegistry'):  # P1 registries stay with their core marker
                units[-1][2].extend(pending + [i]); pending = []; continue
            units.append([area_for(name), name, pending + [i]]); pending = []
        elif is_comment:
            pending.append(i)
        else:
            if pending:
                (units[-1][2] if units else pending).extend(pending) if units else None
                if units: pending = []
            if units:
                units[-1][2].append(i)
            else:
                pending.append(i)
    if pending:
        if units: units[-1][2].extend(pending)
        else: units.append(['core', 'start', pending])
    # The opening lines before the first declaration belong to the core.
    chunks = []
    for area, name, idx in units:
        if chunks and chunks[-1]['area'] == area:
            chunks[-1]['lines'].extend(idx); chunks[-1]['names'].append(name)
        else:
            chunks.append({'area': area, 'first': name, 'names': [name], 'lines': list(idx)})
    flat = [i for c in chunks for i in c['lines']]
    assert flat == list(range(len(lines))), 'lines out of order or missing'
    os.makedirs(out, exist_ok=True)
    manifest = []
    for n, c in enumerate(chunks):
        rel = f"{c['area']}/{n:04d}-{re.sub(r'[^A-Za-z0-9_]', '_', c['first'])[:48]}.js"
        path = os.path.join(out, rel); os.makedirs(os.path.dirname(path), exist_ok=True)
        body = b'\n'.join(lines[i] for i in c['lines'])
        last = c['lines'][-1] == len(lines) - 1
        if not last:
            body += b'\n'
        open(path, 'wb').write(body)
        manifest.append({'file': rel, 'area': c['area'], 'declarations': c['names']})
    json.dump({'source': os.path.basename(src), 'sha256': hashlib.sha256(data).hexdigest(), 'bytes': len(data), 'chunks': manifest},
              open(os.path.join(out, 'manifest.json'), 'w'), indent=1)
    by = {}
    for c in manifest:
        by.setdefault(c['area'], [0, 0, 0]); by[c['area']][0] += 1; by[c['area']][1] += len(c['declarations'])
        by[c['area']][2] += os.path.getsize(os.path.join(out, c['file']))
    for a, (f, d, b) in sorted(by.items(), key=lambda x: -x[1][2]):
        print(f'{a:15s} {f:4d} files {d:5d} declarations {b // 1024:6d} KB')
    print('chunks', len(manifest))

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
