#!/usr/bin/env python3
"""Compare two inventory crawl runs per configuration: menus, screens, controls and findings.
Usage: compare-runs.py <runA> <runB> > report.json"""
import json, sys, glob, os, re

def load(run):
    out = {}
    for f in glob.glob(os.path.join(run, '*-inventory.json')):
        cfg = os.path.basename(f)[:-len('-inventory.json')]
        inv = json.load(open(f))
        menu_f = f.replace('-inventory.json', '-menu.json')
        find_f = f.replace('-inventory.json', '-findings.json')
        menu = json.load(open(menu_f)) if os.path.exists(menu_f) else []
        fnd = json.load(open(find_f)).get('findings', []) if os.path.exists(find_f) else []
        screens = {}
        for s in inv.get('screens', []):
            ctr = sorted((c.get('kind'), c.get('label') or c.get('name') or c.get('key') or '') for c in s.get('controls', []))
            screens[s['where']] = {'title': s.get('title'), 'controls': ctr}
        # findings keyed without numbers, so a different row count or pixel size is not a difference
        norm = lambda t: re.sub(r'\d+', '#', t or '')
        fset = sorted({(x.get('kind'), x.get('where'), norm(x.get('detail'))[:160]) for x in fnd})
        out[cfg] = {'menu': [list(m) for m in menu], 'screens': screens, 'findings': fset}
    return out

a, b = load(sys.argv[1]), load(sys.argv[2])
rep = {'configsA': len(a), 'configsB': len(b), 'onlyA': sorted(set(a) - set(b)), 'onlyB': sorted(set(b) - set(a)), 'configs': {}}
tot = {'screensA': 0, 'screensB': 0, 'controlsA': 0, 'controlsB': 0, 'findingsA': 0, 'findingsB': 0}
for cfg in sorted(set(a) & set(b)):
    A, B = a[cfg], b[cfg]
    sa, sb = set(A['screens']), set(B['screens'])
    ctrl_diff = {}
    for w in sorted(sa & sb):
        ca, cb = A['screens'][w]['controls'], B['screens'][w]['controls']
        if ca != cb:
            from collections import Counter
            x, y = Counter(map(tuple, ca)), Counter(map(tuple, cb))
            ctrl_diff[w] = {'lost': [list(k) for k in (x - y)], 'gained': [list(k) for k in (y - x)]}
    fa, fb = set(map(tuple, A['findings'])), set(map(tuple, B['findings']))
    na = sum(len(s['controls']) for s in A['screens'].values()); nb = sum(len(s['controls']) for s in B['screens'].values())
    tot['screensA'] += len(sa); tot['screensB'] += len(sb); tot['controlsA'] += na; tot['controlsB'] += nb
    tot['findingsA'] += len(fa); tot['findingsB'] += len(fb)
    rep['configs'][cfg] = {
        'menuSame': A['menu'] == B['menu'],
        'screens': [len(sa), len(sb)], 'controls': [na, nb],
        'screensOnlyA': sorted(sa - sb), 'screensOnlyB': sorted(sb - sa),
        'controlDiffs': ctrl_diff,
        'findings': [len(fa), len(fb)],
        'findingsGone': [list(x) for x in sorted(fa - fb)],
        'findingsNew': [list(x) for x in sorted(fb - fa)],
    }
rep['totals'] = tot
print(json.dumps(rep, indent=1, ensure_ascii=False))
