"""Contact sheets for the merge review: each Flavor name with two example Screens (from different Products when possible).

Usage: python make_name_sheets.py <data_dir>   -> <data_dir>/name_sheets/names_NNN.jpg + name_sheets/index.txt
"""
import json, os, sys
from PIL import Image, ImageDraw

data = sys.argv[1]
screens = json.load(open(f'{data}/screens.json'))
rows = json.load(open(f'{data}/flavor_names.json'))
tags = {}
import glob
for f in glob.glob(f'{data}/tags_*.jsonl'):
    for l in open(f): t = json.loads(l); tags[t['i']] = t
os.makedirs(f'{data}/name_sheets', exist_ok=True)
PER, W, H = 8, 380, 360
index = []
for s in range(0, len(rows), PER):
    sheet = Image.new('RGB', (4 * W, 2 * H), 'white'); d = ImageDraw.Draw(sheet)
    for j, r in enumerate(rows[s:s + PER]):
        idx = [i for i, t in tags.items() if t['flavor'] == r['name']]
        picks, seen = [], set()
        for i in idx:  # prefer different Products
            if screens[i]['site'] not in seen: picks.append(i); seen.add(screens[i]['site'])
        picks = (picks + [i for i in idx if i not in picks])[:2]
        x, y = (j % 4) * W, (j // 4) * H
        d.text((x + 5, y + 5), f"N{s + j}: {r['name']}", fill='red')
        for k, i in enumerate(picks):
            t = Image.open(f"{data}/thumbs/{screens[i]['id']}.jpg"); t.thumbnail((180, 320))
            sheet.paste(t, (x + 5 + k * 185, y + 25))
        index.append(f"N{s + j}: {r['name']} ({r['screens']} Screens) -> names_{s // PER:03d}.jpg")
    sheet.save(f'{data}/name_sheets/names_{s // PER:03d}.jpg', quality=80)
open(f'{data}/name_sheets/index.txt', 'w').write('\n'.join(index))
print(len(index), 'names on', (len(rows) + PER - 1) // PER, 'sheets')
