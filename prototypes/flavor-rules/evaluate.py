"""Score Flavor merge and split rules against a reference grouping.

Usage: python evaluate.py <data_dir> [proposal file name, default proposal.json]
Reads from <data_dir>: screens.json, embeddings.npy, tags_*.jsonl (one tagger each),
gold.json (reference synonym groups) and proposal.json (merge groups from the LLM merge review).
Both groupings are {"canonical name": ["name", ...]}; names not listed stay as they are.
"""
import glob, itertools, json, os, sys
from collections import Counter, defaultdict
import numpy as np
from sklearn.cluster import KMeans
from sklearn.metrics import roc_auc_score, silhouette_score

data = sys.argv[1]
screens = json.load(open(f'{data}/screens.json'))
emb = np.load(f'{data}/embeddings.npy')
# Centre the embeddings: raw SigLIP 2 vectors of web pages all sit near each other (median cosine 0.84).
emb = emb - emb.mean(0)
emb /= np.linalg.norm(emb, axis=1, keepdims=True)

tags = {}
for f in sorted(glob.glob(f'{data}/tags_*.jsonl')):
    for line in open(f):
        t = json.loads(line); tags[t['i']] = t
assert len(tags) == len(screens), f'{len(tags)} tags for {len(screens)} screens'


def renamer(groups):
    to = {}
    for canonical, names in groups.items():
        for n in names: to[n] = canonical
    return lambda n: to.get(n, n)


def members(rename):
    m = defaultdict(list)
    for i, t in tags.items(): m[rename(t['flavor'])].append(i)
    return m


def centroid(idx):
    c = emb[idx].mean(0); return c / np.linalg.norm(c)


raw = members(lambda n: n)
gold = renamer(json.load(open(f'{data}/gold.json')))
proposal = renamer(json.load(open(f'{data}/{sys.argv[2] if len(sys.argv) > 2 else "proposal.json"}')))
names = sorted(raw)
cent = {n: centroid(raw[n]) for n in names}

# 1. Can image similarity between two Flavors' Screens tell synonyms from different Flavors?
pairs = list(itertools.combinations(names, 2))
same = np.array([gold(a) == gold(b) for a, b in pairs])
sim = np.array([float(cent[a] @ cent[b]) for a, b in pairs])
print(f'names {len(names)}  pairs {len(pairs)}  gold synonym pairs {same.sum()}')
print(f'centroid cosine  synonyms p10/p50/p90 {np.percentile(sim[same], [10, 50, 90]).round(2)}'
      f'  others {np.percentile(sim[~same], [10, 50, 90]).round(2)}  AUC {roc_auc_score(same, sim):.2f}')
for t in (0.3, 0.4, 0.5, 0.6, 0.7, 0.8):
    pred = sim >= t
    tp = (pred & same).sum()
    print(f'  image-only merge at >= {t}: precision {tp / max(pred.sum(), 1):.2f} recall {tp / same.sum():.2f} merges {pred.sum()}')

# 2. The LLM merge review, alone and with an image-similarity veto.
llm = np.array([proposal(a) == proposal(b) for a, b in pairs])
for veto in (None, 0.0, 0.2, 0.3, 0.4):
    pred = llm if veto is None else llm & (sim >= veto)
    tp = (pred & same).sum()
    label = 'LLM review' if veto is None else f'LLM review + veto below {veto}'
    print(f'{label:32s} precision {tp / max(pred.sum(), 1):.2f} recall {tp / same.sum():.2f} merged pairs {pred.sum()}')
wrong = [(a, b, round(s, 2)) for (a, b), p, g, s in zip(pairs, llm, same, sim) if p and not g]
missed = [(a, b, round(s, 2)) for (a, b), p, g, s in zip(pairs, llm, same, sim) if g and not p]
print('LLM wrong merges', wrong[:15]); print('LLM missed merges', missed[:15])

# 3. How many names settle, and how big the Flavors get.
for label, rn in (('raw', lambda n: n), ('gold', gold), ('LLM', proposal)):
    m = members(rn); sizes = sorted((len(v) for v in m.values()), reverse=True)
    print(f'{label:5s} flavors {len(m):3d}  singletons {sum(s == 1 for s in sizes):3d}  top sizes {sizes[:8]}')

# 4. Split: inside each big Flavor, do the Screens form separate image clusters?
print('split check on gold Flavors (k-means on centred image embeddings):')
gm = members(gold)
for name, idx in sorted(gm.items(), key=lambda kv: -len(kv[1])):
    if len(idx) < 12: break
    products = len({screens[i]['site'] for i in idx})
    best = max(((k, silhouette_score(emb[idx], KMeans(k, n_init=10, random_state=0).fit_predict(emb[idx])))
                for k in range(2, min(5, len(idx) // 4) + 1)), key=lambda x: x[1])
    labels = KMeans(best[0], n_init=10, random_state=0).fit_predict(emb[idx])
    widths = [Counter(screens[i]['width'] for i, l in zip(idx, labels) if l == c) for c in range(best[0])]
    subs = Counter(tags[i]['sub'] for i in idx if tags[i]['sub'])
    print(f'  {name!r}: {len(idx)} Screens / {products} products, best k={best[0]} silhouette {best[1]:.2f}, '
          f'clusters by width {[dict(w) for w in widths]}, top subs {subs.most_common(3)}')

# 5. Sub-Flavor values that recur across Products (the candidates a split would promote).
sub_products = defaultdict(set); sub_screens = Counter()
for i, t in tags.items():
    if t['sub']:
        key = (gold(t['flavor']), t['sub']); sub_products[key].add(screens[i]['site']); sub_screens[key] += 1
print('sub values with >= 3 Screens:', [(k, n, len(sub_products[k])) for k, n in sub_screens.most_common() if n >= 3])
