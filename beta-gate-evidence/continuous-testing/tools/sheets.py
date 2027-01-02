# Contact sheets for visual review: every captured screen, 6 per sheet (2 x 3), each tile labelled with its test ID
# and configuration, top part of the page (first 1.6 screen heights) at readable size. Usage: sheets.py <inventory.json> <outdir>
import json, sys, os
from PIL import Image, ImageDraw, ImageFont
inv = json.load(open(sys.argv[1])); out = sys.argv[2]; os.makedirs(out, exist_ok=True)
only = sys.argv[3] if len(sys.argv) > 3 else ''  # optional: config tag substring, one tile per screen
font = ImageFont.load_default(size=22) if hasattr(ImageFont, 'load_default') else None
tiles = []
for s in inv['screens']:
    for sh in s['shots']:
        if only and only not in sh['config']: continue
        if os.path.exists(sh['file']): tiles.append((s['id'], sh['config'], sh['file'], (s['titles'] or [''])[0]))
        if only: break
TW, TH, COLS, ROWS = 900, 760, 2, 3
index = []
for n in range(0, len(tiles), COLS * ROWS):
    sheet = Image.new('RGB', (TW * COLS, (TH + 34) * ROWS), 'white'); d = ImageDraw.Draw(sheet)
    for k, (sid, cfg, f, title) in enumerate(tiles[n:n + COLS * ROWS]):
        im = Image.open(f).convert('RGB'); w, h = im.size; crop = im.crop((0, 0, w, min(h, int(w * 1.0))))
        crop.thumbnail((TW - 8, TH - 8)); x, y = (k % COLS) * TW, (k // COLS) * (TH + 34)
        d.rectangle([x, y, x + TW - 1, y + 33], fill='#222'); d.text((x + 6, y + 5), f'{sid}  [{cfg}]'[:80], fill='white', font=font)
        sheet.paste(crop, (x + 4, y + 34)); index.append({'sheet': n // (COLS * ROWS) + 1, 'screen': sid, 'config': cfg, 'file': f})
    sheet.save(f'{out}/sheet-{n // (COLS * ROWS) + 1:03d}.png')
json.dump(index, open(f'{out}/index.json', 'w'), indent=1); print(len(tiles), 'tiles,', (len(tiles) + 5) // 6, 'sheets')
