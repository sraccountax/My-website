"""R203b: generate the Graphite and Copper / Carbon Dark override layer.

Reads every stylesheet app.html loads (in order, except the theme file), and for each declaration that paints the old
brand teal writes the same selector, with the same importance, re-pointed to the theme tokens. The layer is loaded last,
so it wins only where the teal declaration itself was winning: a teal value that a later rule with the same selector
replaced is skipped, and no selector is made more specific (that would revive values other rules had overridden).
Status greens (good, paid, income) are a different hue band and are left as they are.
Usage: python gen_theme_overrides.py <app root> > overrides.css   (needs tinycss2; build-time only)
"""
import sys, re, colorsys, tinycss2

root = sys.argv[1]
sheets = [m for m in re.findall(r'href="/assets/([^"?]+\.css)', open(root + '/app.html').read()) if 'tegh-theme-r203' not in m]
HEX = re.compile(r'#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b')
RGB = re.compile(r'rgba?\(\s*[\d.]+[\s,]+[\d.]+[\s,]+[\d.]+(?:\s*[,/]\s*[\d.%]+)?\s*\)')
COLOR_PROPS = {'color', 'fill', 'stroke', 'outline-color', 'caret-color', 'text-decoration-color', 'accent-color', 'column-rule-color'}
SHELL = re.compile(r'(\.sidebar|\.srp-subnav|\.sr-gate-story)\s*$')
ACTIVE = re.compile(r'\.active|aria-current|aria-selected="true"|aria-pressed="true"|\.selected\b|\.current\b')


def parse(c):
    if c.startswith('#'):
        h = c[1:]
        if len(h) in (3, 4):
            h = ''.join(x * 2 for x in h)
        r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
        a = int(h[6:8], 16) / 255 if len(h) == 8 else 1
    else:
        n = re.findall(r'[\d.]+%?', c)
        r, g, b = (float(x) for x in n[:3])
        a = 1
        if len(n) > 3:
            a = float(n[3][:-1]) / 100 if n[3].endswith('%') else float(n[3])
    hh, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
    return hh * 360, l, s, a


def teal(c):
    h, l, s, a = parse(c)
    if s < 0.15 or a < 0.05:
        return False
    return 158 <= h <= 200 or (l < 0.22 and 135 <= h <= 200)


def colours(v):
    return [m.group(0) for m in HEX.finditer(v)] + [m.group(0) for m in RGB.finditer(v)]


def mix(token, c):
    a = parse(c)[3]
    return token if a >= 0.95 else f'color-mix(in srgb, {token} {round(a * 100)}%, transparent)'


def bg_token(c, dark, sel):
    h, l, s, a = parse(c)
    parts = [p.strip() for p in sel.split(',')]
    if all(SHELL.search(p) for p in parts) and not ACTIVE.search(sel):
        return 'var(--rail)'
    if s > 0.5 and l >= 0.18 and l < 0.78:
        return 'var(--copper)'
    if dark:
        return 'var(--paper)' if l < 0.10 else 'var(--card)' if l < 0.16 else 'var(--inset)' if l < 0.35 else 'var(--copper)' if l < 0.78 else 'var(--inset)'
    if l < 0.30:
        return 'var(--copper)' if re.search(r'btn|button|primary|avatar|submit|cta|active|aria-current', sel) else 'var(--rail)'
    return 'var(--copper)' if l < 0.78 else 'var(--inset)'


def text_token(c, dark, sel):
    h, l, s, a = parse(c)
    if ACTIVE.search(sel) and (l >= 0.6 or re.search(r'sidebar|nav', sel)):
        return 'var(--on-copper)'
    if dark:
        # near-black teal ink in a dark rule is text on a bright accent fill, which is now copper
        return 'var(--on-copper)' if l < 0.22 else 'var(--copper)' if l < 0.85 else 'var(--graphite)'
    if l < 0.30:
        return 'var(--graphite)'
    if l >= 0.6:
        return 'var(--rail-ink)'
    return 'var(--copper)'


def is_dark(sel, wrap):
    return 'data-tegh-theme="dark"' in sel or any(re.search(r'prefers-color-scheme:\s*dark', w) for w in wrap)


final = {}   # (wrap, selector, property) -> list of (name, value, important) or None when the last word is not teal
order = []


def convert(name, val, dark, sel):
    tc = [c for c in colours(val) if teal(c)]
    if not tc or 'url(' in val:
        return None
    if name in COLOR_PROPS:
        return [(name, mix(text_token(tc[0], dark, sel), tc[0]))]
    if name in ('background', 'background-color', 'background-image'):
        tok = bg_token(tc[-1] if 'gradient' in val else tc[0], dark, sel)
        v = tok if 'gradient' in val else mix(tok, tc[0])
        return [('background', v)]
    if name.startswith('border') or name in ('outline', 'box-shadow', 'text-shadow', 'text-decoration'):
        v2 = val
        for c in tc:
            h, l, s, a = parse(c)
            interactive = re.search(r':focus|:hover|:active|focus-visible|\.drag|\.active|aria-current|aria-selected="true"|\.selected\b|:checked', sel)
            accent = bool(interactive) and (0.2 < l < 0.78 or name == 'box-shadow')
            v2 = v2.replace(c, mix('var(--copper)' if accent else 'var(--edge)', c), 1)
        return [(name, v2)]
    if name.startswith('--'):
        c = tc[0]
        if val.strip() != c:
            return None
        h, l, s, a = parse(c)
        if re.search(r'ink|text|fg|link|muted|label', name):
            tok = text_token(c, dark, sel) if not (l >= 0.6 and not dark) else 'var(--rail-ink)'
        elif re.search(r'line|border|edge|rule', name):
            tok = 'var(--edge)'
        else:
            tok = ('var(--card)' if dark else 'var(--rail)') if l < 0.30 else ('var(--copper)' if l < 0.78 else 'var(--inset)')
        return [(name, mix(tok, c))]
    return None


def walk(rules, wrap):
    for r in rules:
        if r.type == 'at-rule' and r.content is not None and r.lower_at_keyword in ('media', 'supports', 'layer', 'container'):
            prelude = tinycss2.serialize(r.prelude).strip()
            walk(tinycss2.parse_rule_list(r.content, skip_comments=True, skip_whitespace=True), wrap + [f'@{r.lower_at_keyword} {prelude}'])
            continue
        if r.type != 'qualified-rule':
            continue
        sel = tinycss2.serialize(r.prelude).strip()
        if not sel or re.fullmatch(r'(from|to|[\d.]+%)(\s*,\s*(from|to|[\d.]+%))*', sel):
            continue
        dark = is_dark(sel, wrap)
        for d in tinycss2.parse_declaration_list(r.content, skip_comments=True, skip_whitespace=True):
            if d.type != 'declaration':
                continue
            name = d.name if d.name.startswith('--') else d.lower_name
            prop = 'background' if name in ('background', 'background-color', 'background-image') else name
            key = (tuple(wrap), sel, prop)
            if key not in final:
                order.append(key)
            conv = convert(name, tinycss2.serialize(d.value).strip(), dark, sel)
            final[key] = [(n, v, d.important) for n, v in conv] if conv else None


for s in sheets:
    walk(tinycss2.parse_stylesheet(open(f'{root}/assets/{s}').read(), skip_comments=True, skip_whitespace=True), [])

blocks = {}
for key in order:
    decls = final[key]
    if not decls:
        continue
    blocks.setdefault((key[0], key[1]), []).extend(decls)
out = []
for (wrap, sel), decls in blocks.items():
    # R204: a solid copper fill always carries on-copper ink. Dark copper is light, so legacy white or
    # dark-teal text left on it falls to about 2:1 (or 1:1 when the text itself became copper).
    fill = [imp for n, v, imp in decls if n == 'background' and v == 'var(--copper)']
    if fill:
        decls = [d for d in decls if d[0] != 'color'] + [('color', 'var(--on-copper)', any(fill))]
    body = ';'.join(f'{n}:{v}' + (' !important' if imp else '') for n, v, imp in decls)
    block = f'{sel}{{{body}}}'
    for w in reversed(wrap):
        block = f'{w}{{{block}}}'
    out.append(block)
print(f'/* R203b generated: brand teal re-pointed to Graphite and Copper / Carbon Dark tokens ({len(out)} rules from {len(sheets)} stylesheets). Regenerate with gen_theme_overrides.py; do not edit by hand. */')
print('\n'.join(out))
print(f'{len(out)} rules from {len(sheets)} sheets', file=sys.stderr)
