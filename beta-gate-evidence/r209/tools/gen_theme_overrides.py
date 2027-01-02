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
USE = {}   # custom property -> [uses as text colour, uses as fill/border]
for _sh in sheets:
    _t = open(f'{root}/assets/{_sh}').read()
    for _m in re.finditer(r'([a-z-]+)\s*:[^;{}]*?var\((--[\w-]+)', _t):
        _u = USE.setdefault(_m.group(2), [0, 0])
        if _m.group(1) in ('color', 'fill', 'stroke', '-webkit-text-fill-color'):
            _u[0] += 1
        elif not _m.group(1).startswith('--'):
            _u[1] += 1
HEX = re.compile(r'#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b')
RGB = re.compile(r'rgba?\(\s*[\d.]+[\s,]+[\d.]+[\s,]+[\d.]+(?:\s*[,/]\s*[\d.%]+)?\s*\)')
COLOR_PROPS = {'color', 'fill', 'stroke', 'outline-color', 'caret-color', 'text-decoration-color', 'accent-color', 'column-rule-color'}
SHELL = re.compile(r'(\.sidebar|\.srp-subnav|\.sr-gate-story)\s*$')
LINK = re.compile(r'(?:^|[\s>+~,(])a(?=[\s.:\[>,)#]|$)|\.link|-link\b|link-|:hover|:focus|kicker|eyebrow')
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
    if 0.25 <= l <= 0.75 and s < 0.25:
        return False
    if s < 0.2 and not (l >= 0.85):
        return False   # slate and sage greys are neutral ink, handled by greygreen
    # R209: every green is off-palette too (status greens included), not only the old brand teal
    return 85 <= h <= 200 or (l >= 0.85 and s < 0.6 and 85 <= h <= 200)


def greygreen(c):
    # legacy muted text with a green cast (#5b6f68, #5b6d66): becomes the theme's secondary ink
    h, l, s, a = parse(c)
    return a > 0.5 and 0.04 <= s < 0.25 and 85 <= h <= 215 and 0.2 <= l <= 0.92


def greyborder(c):
    # green- or slate-tinted grey rules and outlines (#3a544b, #cfe0d9): become the neutral edge
    h, l, s, a = parse(c)
    return a > 0.3 and 0.06 <= s < 0.35 and 85 <= h <= 215 and 0.12 <= l <= 0.93


def tc_greygreen_skip(sel):
    return bool(re.search(r'sidebar|sr-gate-story|tegh-top-menubar', sel))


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
    if ACTIVE.search(sel) and re.search(r'sidebar|nav|menubar', sel) and l < 0.78:
        return 'var(--copper-fill)'   # the current navigation item is always the copper pill
    if s > 0.5 and l >= 0.18 and l < 0.78:
        return 'var(--copper-fill)'
    if dark:
        return 'var(--paper)' if l < 0.10 else 'var(--card)' if l < 0.16 else 'var(--inset)' if l < 0.35 else 'var(--copper-fill)' if l < 0.78 else 'var(--inset)'
    if l < 0.30:
        return 'var(--copper-fill)' if re.search(r'btn|button|primary|avatar|submit|cta|active|aria-current', sel) else 'var(--rail)'
    return 'var(--copper-fill)' if l < 0.78 else 'var(--inset)'


def norm(sel):
    sel = re.sub(r'html\[data-tegh-theme="dark"\]', 'html', sel)
    sel = re.sub(r'\s+', ' ', sel).strip()
    sel = re.sub(r'^html\s+', '', sel)   # a bare html prefix left by the theme attribute is not part of the match
    return sel


def parts(sel):
    out, depth, cur = [], 0, ''
    for ch in sel:
        depth += ch in '([' ; depth -= ch in ')]'
        if ch == ',' and depth == 0:
            out.append(cur); cur = ''
        else:
            cur += ch
    return [norm(x) for x in out + [cur] if x.strip()]


def rawparts(sel):
    out, depth, cur = [], 0, ''
    for ch in sel:
        depth += ch in '([' ; depth -= ch in ')]'
        if ch == ',' and depth == 0:
            out.append(cur.strip()); cur = ''
        else:
            cur += ch
    return [x for x in out + [cur.strip()] if x]


light_text = {}   # normalized selector -> token its light rule produced, so a dark rule can mirror it


def text_token(c, dark, sel):
    h, l, s, a = parse(c)
    if ACTIVE.search(sel) and (l >= 0.6 or re.search(r'sidebar|nav', sel)):
        return 'var(--on-copper)'
    if dark:
        if l < 0.22:
            return 'var(--on-copper)'   # near-black teal ink in a dark rule is text on a bright fill
        if l >= 0.85:
            return 'var(--graphite)'     # near-white mint text in a dark rule is body ink, never an accent
        base = next((light_text[x] for x in parts(sel) if x in light_text), None)
        if base in ('var(--copper)', 'var(--graphite)', 'var(--on-copper)'):
            return base
        if base == 'var(--rail-ink)':
            return 'var(--graphite)'
        return 'var(--copper)' if LINK.search(sel) else 'var(--graphite)'
    if LINK.search(sel) and l < 0.6:
        return 'var(--copper)'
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
    if name in ('color', 'fill', 'stroke'):
        gg = [c for c in colours(val) if greygreen(c)]
        if gg and not [c for c in colours(val) if teal(c)]:
            l = parse(gg[0])[1]
            if tc_greygreen_skip(sel):
                tok = 'rgba(233, 228, 221, 0.72)'          # muted text on the graphite rail / story panel
            elif not dark and l > 0.75:
                tok = 'var(--rail-ink)'                     # a light grey in a light rule sits on a dark surface
            else:
                tok = 'var(--secondary-ink)'
            return [(name, tok if tok.startswith('rgba') else mix(tok, gg[0]))]
    if name.startswith('--') and re.search(r'border|line|edge|rule|divider|stroke', name):
        cs = colours(val)
        if len(cs) == 1 and val.strip() == cs[0] and (greyborder(cs[0]) or teal(cs[0])):
            return [(name, mix('var(--edge)', cs[0]))]
    if name.startswith('--') and re.search(r'muted|ink|text|fg|label|soft', name) and not re.search(r'line|border|edge|bg|surface', name):
        cs = colours(val)
        if len(cs) == 1 and val.strip() == cs[0] and greygreen(cs[0]):
            return [(name, 'var(--secondary-ink)')]
    if (name.startswith('border') or name in ('outline', 'outline-color')) and 'url(' not in val:
        gb = [c for c in colours(val) if not teal(c) and greyborder(c)]
        if gb:
            v2 = val
            for c in gb:
                v2 = v2.replace(c, mix('var(--edge)', c), 1)
            for c in [c for c in colours(val) if teal(c)]:
                v2 = v2.replace(c, mix('var(--edge)', c), 1)
            return [(name, v2)]
    tc = [c for c in colours(val) if teal(c)]
    if not tc or 'url(' in val:
        return None
    if name in COLOR_PROPS:
        tok = text_token(tc[0], dark, sel)
        if name == 'color' and not dark:
            for x in parts(sel):
                light_text[x] = tok
        return [(name, mix(tok, tc[0]))]
    if name in ('background', 'background-color', 'background-image'):
        if 'color-mix(' in val and 'gradient' not in val:
            v2 = val   # keep the mix (a light tint of the accent); swap only the colour inside it
            for c in tc:
                v2 = v2.replace(c, 'var(--copper)', 1)
            return [('background', v2)]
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
        u = USE.get(name, [0, 0])
        if re.search(r'ink|text|fg|link|muted|label', name) or u[0] > 2 * u[1]:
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
            val = tinycss2.serialize(d.value).strip()
            rp = rawparts(sel)
            # a grouped dark rule's text colour is resolved per selector, so each part can mirror its own light rule
            targets = rp if (dark and name in COLOR_PROPS and len(rp) > 1) else [sel]
            for t in targets:
                key = (tuple(wrap), t, prop)
                if key not in final:
                    order.append(key)
                conv = convert(name, val, dark, t)
                final[key] = [(n, v, d.important) for n, v in conv] if conv else None


for pass_no in (1, 2):   # pass 1 learns each light rule's text token so dark rules can mirror it
    final.clear(); order.clear()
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
    fill = [imp for n, v, imp in decls if n == 'background' and v == 'var(--copper-fill)']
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
