"""Cut Capture 20 full-page shots into Screens, embed each with SigLIP 2, and write contact sheets for tagging.

Usage: python make_screens.py <shots_dir> <out_dir>
Writes <out_dir>/screens.json, embeddings.npy, thumbs/, sheets/.
Screen rule (from #4): one Screen per 2,576 px tile, at most 4 desktop / 6 mobile per page.
"""
import json, os, sys
from PIL import Image, ImageDraw

TILE = 2576
CAP = {'desktop': 4, 'mobile': 6}
MIN_TAIL = 400  # a last tile shorter than this is footer scraps, not a Screen

shots_dir, out = sys.argv[1], sys.argv[2]
results = json.load(open(os.path.join(os.path.dirname(__file__), '../capture-20/results.json')))['results']
meta = {(r['site'], r['pageKind'], r['viewport']): r for r in results}
os.makedirs(f'{out}/tiles', exist_ok=True); os.makedirs(f'{out}/thumbs', exist_ok=True); os.makedirs(f'{out}/sheets', exist_ok=True)

screens = []
for name in sorted(os.listdir(shots_dir)):
    parts = name[:-4].split('__')
    if len(parts) != 3: continue  # skips probe and noscroll shots
    site, kind, width = parts
    r = meta.get((site, kind, width), {})
    im = Image.open(os.path.join(shots_dir, name)).convert('RGB')
    for i, y in enumerate(range(0, im.height, TILE)):
        if i >= CAP[width]: break
        h = min(TILE, im.height - y)
        if i > 0 and h < MIN_TAIL: break
        sid = f'{site}__{kind}__{width}__t{i}'
        tile = im.crop((0, y, im.width, y + h))
        tile.save(f'{out}/tiles/{sid}.jpg', quality=85)
        thumb = tile.copy(); thumb.thumbnail((360, 640)); thumb.save(f'{out}/thumbs/{sid}.jpg', quality=80)
        screens.append({'id': sid, 'site': site, 'pageKind': kind, 'width': width, 'tile': i,
                        'url': r.get('finalUrl') or r.get('url', ''), 'title': r.get('title', '')})
json.dump(screens, open(f'{out}/screens.json', 'w'), ensure_ascii=False, indent=1)
print('screens', len(screens))

# Contact sheets: 8 numbered thumbs per sheet, so a tagger reads 8 Screens per image.
PER = 8
for s in range(0, len(screens), PER):
    batch = screens[s:s + PER]
    sheet = Image.new('RGB', (4 * 370, 2 * 680), 'white'); d = ImageDraw.Draw(sheet)
    for j, sc in enumerate(batch):
        t = Image.open(f"{out}/thumbs/{sc['id']}.jpg")
        x, y = (j % 4) * 370, (j // 4) * 680
        sheet.paste(t, (x + 5, y + 30)); d.text((x + 5, y + 5), f"#{s + j}", fill='red')
    sheet.save(f'{out}/sheets/sheet_{s // PER:03d}.jpg', quality=80)

import numpy as np, torch, open_clip
model, _, preprocess = open_clip.create_model_and_transforms('ViT-B-16-SigLIP2-256', pretrained=sys.argv[3])
dev = 'mps' if torch.backends.mps.is_available() else 'cpu'
model = model.to(dev).eval()
embs = []
with torch.no_grad():
    for i in range(0, len(screens), 16):
        x = torch.stack([preprocess(Image.open(f"{out}/tiles/{sc['id']}.jpg")) for sc in screens[i:i + 16]]).to(dev)
        e = model.encode_image(x); embs.append((e / e.norm(dim=-1, keepdim=True)).cpu().numpy())
np.save(f'{out}/embeddings.npy', np.concatenate(embs))
print('embedded', sum(len(e) for e in embs))
