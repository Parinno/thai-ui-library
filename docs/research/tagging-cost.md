# What tagging one Screen costs

Ticket: #3. Researched 2026-11-06 against Anthropic's live docs and a benchmark run on this Mac (Apple M6, 12-core GPU, 24 GB).

## Answer

- **Model:** `claude-haiku-5-5` through the Message Batches API.
- **Image size:** send each Screen at 1× CSS pixels, at most **1440 × 2576 px for desktop** and **780 × 2576 px for mobile (390 pt at 2×)**. That is 4,784 and 2,576 image tokens, Haiku 5.5's native limit, so the API never downscales it and Thai text reaches the model as captured.
- **Cost:** about **$0.0004 per Screen**, so **about $2 for a 5,000-Screen run** (without caching). Caching the shared prompt and Flavor list brings it to about **$1.65**. Caching saves about 25% and is worth turning on, but neither number matters next to anything else in the budget.
- **Embeddings:** **SigLIP 2 ViT-B/16 at 256 px** (`ViT-B-16-SigLIP2-256`, `webli`) through `open_clip` on the M6 GPU (MPS). **Speed is unmeasured:** the benchmark on this Mac stopped during the model download and never ran. See [Image embeddings on this Mac](#image-embeddings-on-this-mac).

## Claude pricing used

All prices come from [Pricing](https://platform.claude.com/docs/en/about-claude/pricing), read 2026-11-06.

| Claude Haiku 5.5 (prompts ≤ 100K tokens) | Standard | Batch (−50%) |
| --- | --- | --- |
| Input | $0.10 / MTok | $0.05 / MTok |
| Output | $0.50 / MTok | $0.25 / MTok |
| 1h cache write (2× input) | $0.20 / MTok | $0.10 / MTok |
| Cache read (0.1× input) | $0.01 / MTok | $0.005 / MTok |

- The Batch API takes 50% off input and output. Cache multipliers stack with the batch discount ([Pricing → Batch processing](https://platform.claude.com/docs/en/about-claude/pricing#batch-processing); "These multipliers stack with other pricing modifiers, including the Batch API discount").
- Haiku 5.5 charges 5× for a request whose prompt is over 100,000 tokens. One Screen per request stays far below that threshold.
- Haiku 4.5, the previous Haiku, costs 10× as much ($1 / $5 per MTok). Use 5.5.

## Image token math

From [Vision → Resolution and token cost](https://platform.claude.com/docs/en/build-with-claude/vision#evaluate-image-size):

- An image costs `⌈width/28⌉ × ⌈height/28⌉` visual tokens (28 × 28 px patches).
- "Claude 4.7 and later models" use the high-resolution tier: max long edge **2,576 px**, max **4,784** visual tokens. Haiku 5.5 is on that tier. Larger images are downscaled to fit, and the docs warn that resizing "might, for example, make text less legible".
- Max 8000 × 8000 px per image and 10 MB base64 per image on the Claude API.

| Image sent | Tokens | Batch input cost |
| --- | --- | --- |
| Desktop tile 1440 × 2576 (1× DPR) | 52 × 92 = **4,784** | $0.00024 |
| Mobile tile 780 × 2576 (390 pt at 2× DPR) | 28 × 92 = **2,576** | $0.00013 |
| Mobile tile 390 × 2576 (1× DPR) | 14 × 92 = 1,288 | $0.00006 |
| Desktop downscaled to 1092 wide (1092 × 1953) | 39 × 70 = 2,730 | $0.00014 |

### Recommended size and why

- **Desktop, 1440 px wide, 1× DPR, tiles up to 2576 px tall.** 1440 × 2576 lands exactly on both limits (2,576 px long edge, 4,784 tokens), so nothing is resized. Thai body text at 14 to 16 px with stacked tone marks and vowels stays at its rendered size.
- **Mobile, 390 pt captured at 2× (780 px wide), tiles up to 2576 px tall** (1288 pt of page). At 1× a 14 pt Thai line is 14 px tall, about half a 28 px patch, and the vowel and tone marks above and below it are a few pixels each. 2× doubles that for about $0.07 more per 1,000 mobile Screens.
- Downscaling desktop to 1092 px only saves $0.0001 per Screen ($0.25 per run) and shrinks 14 px text to about 10.6 px. Not worth it.
- Use PNG or high-quality WebP, never heavy JPEG. The docs warn that "heavy JPEG compression can make text difficult to read".
- **Not yet verified:** that Haiku 5.5 actually reads small Thai text at these sizes. Before the first full run, send 20 real Screens (both widths) and check the descriptions quote Thai headings correctly. That sample costs under a cent.

This tile height (2576 px) is also a good default for the "long pages split into several Screens" rule. If the Screen-splitting decision picks taller Screens, send the top tile only for tagging, or the API will shrink the whole page to 2,576 px tall and the text will become unreadable.

## Cost per Screen

Assumptions (estimates; measure `usage` on the first batch and update):

| Part | Tokens | Basis |
| --- | --- | --- |
| Image | 3,680 average | Half desktop (4,784), half mobile (2,576), every tile full height. Short last tiles make the real average lower |
| Shared prefix: instructions + output schema | ~800 | Typical tagging prompt |
| Shared prefix: existing Flavor list | ~2,200 | ~150 Flavors × ~15 tokens (name + one-line meaning). Grows over time |
| Per-Screen text (URL, product, width) | ~100 | |
| Output: description + Flavor JSON | ~400 | ~150-word description plus Flavor, sub-Flavor, new-Flavor flag |
| Thinking | 0 | Haiku 5.5 thinks by default (adaptive, effort `medium`). Thinking is billed as output. Send `thinking: {type: "disabled"}`, which Haiku 5.5 accepts at effort `high` or below |

Batch prices, no caching:

| | Tokens | Cost |
| --- | --- | --- |
| Input (3,680 + 3,000 + 100) | 6,780 | $0.000339 |
| Output | 400 | $0.000100 |
| **Per Screen** | | **$0.00044** |
| Desktop Screen only | 7,884 in / 400 out | $0.00049 |
| Mobile Screen only | 5,676 in / 400 out | $0.00038 |
| **5,000-Screen monthly run** | | **≈ $2.20** |

If thinking is left on at the default effort and adds ~1,000 tokens per Screen, add $0.00025 per Screen (≈ $1.25 per run).

## Prompt caching for the Flavor list

- Haiku 5.5's minimum cacheable prefix is **512 tokens**, so a ~3,000-token prefix qualifies ([Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)).
- Caching works inside batches, but hits are best-effort: "Users typically experience cache hit rates ranging from 30 percent to 98 percent" ([Batch processing → Using prompt caching with Message Batches](https://platform.claude.com/docs/en/build-with-claude/batch-processing)). The same page recommends the **1-hour cache** because batches can take longer than 5 minutes.
- Layout: put instructions + Flavor list in `system` with `cache_control: {type: "ephemeral", ttl: "1h"}`, identical bytes in every request of the run (sort the Flavor list, no dates). Then the image, then the per-Screen text, in the user message. Images-before-text is also what the Vision page recommends.
- Freeze the Flavor list for the whole batch. New Flavors proposed during the run go to the post-run merge job instead of the prompt. Editing the list mid-run changes the prefix and every later request misses the cache.

| 3,000-token prefix | Cost per Screen |
| --- | --- |
| Uncached (batch input) | $0.000150 |
| Cache read (batch) | $0.000015 |
| 1h cache write (batch), paid on misses | $0.000300 |

At a 90% hit rate, a Screen costs about $0.00033, so **≈ $1.65 per 5,000-Screen run**. At the 30% worst case it costs about $0.00050, slightly *more* than no caching, because each miss pays the 2× write price. A batch run of a few thousand requests sharing one prefix should sit near the top of the range. Check `cache_read_input_tokens` on the first run.

## Image embeddings on this Mac

### What was verified

- Chip: `sysctl -n machdep.cpu.brand_string` gives **Apple M6**: 6 CPU cores (2 performance, 4 efficiency), a 12-core GPU and 24 GB of memory.
- In a Python 3.12 venv, `torch` 2.15.0 installed, `open_clip_torch` 4.2.1 and `timm` 1.0.31 installed, and `torch.backends.mps.is_available()` returns `True`. The GPU path works.
- `open_clip` ships SigLIP 2 weights in every size: `ViT-B-32-SigLIP2-256`, `ViT-B-16-SigLIP2-{256,384,512,naflex}`, `ViT-L-16-SigLIP2-*`, `ViT-SO400M-*-SigLIP2-*`, `ViT-gopt-16-SigLIP2-*`, plus `MobileCLIP2-S2` and OpenAI `ViT-B-32`.

### What was not verified: speed

**The embedding benchmark did not finish.** The model download from Hugging Face stalled at about 160 MB (a few MB/s, then stopped). The run was stopped so this ticket could close. No images-per-second figure was measured on this Mac. **The model pick and its speed below are unverified.**

The benchmark script is ready to rerun: [`bench.py`](#rerun-the-benchmark). For each model it measures preprocess time and fp16 forward throughput, batch 32, on 1440 × 2576 Screen-sized images.

### Pick (unverified on this Mac)

**`ViT-B-16-SigLIP2-256` (`webli`)**: 86M-parameter vision tower, Apache-2.0.

- SigLIP 2 "outperform[s] their SigLIP counterparts at all model scales" in core capabilities, and its training mix gives "much better multilingual understanding" ([arXiv 2502.14786](https://arxiv.org/abs/2502.14786)). That matters only if search ever matches Thai text queries to images. Image-to-image similarity doesn't need it.
- B/16 is the smallest SigLIP 2 size. 5,000 Screens per month is a small load, so a bigger model is affordable later. Start small and move up (`ViT-B-16-SigLIP2-384`, then `ViT-SO400M-14-SigLIP2-378`) only if neighbours look wrong.
- A 256 px input squashes a 1440 × 2576 Screen into a thumbnail. That suits "looks like" similarity (layout, colour, density) but carries no readable text. Thai text is the Haiku description's job, not the embedding's.
- Fallback: OpenAI `ViT-B-32` CLIP if SigLIP 2 misbehaves on MPS.

**Expected speed, not measured:** a B/16 vision tower at 256 px is light enough that one monthly run of 5,000 Screens should take minutes, not hours, on an M-series GPU. Decoding and resizing the large PNGs is probably the bottleneck rather than the model. Treat this as a guess until the benchmark runs.

### Rerun the benchmark

1. Pre-download weights when the network is better: `huggingface-cli download timm/ViT-B-16-SigLIP2-256` (and the other models in the list).
2. Run the script below in a venv with `torch open_clip_torch timm pillow`: `python bench.py ViT-B-16-SigLIP2-256 ViT-B-32`.
3. Record img/s and minutes per 5,000 Screens here.

```python
import sys, time
import numpy as np, torch, open_clip
from PIL import Image, ImageDraw

MODELS = [("ViT-B-32", "openai"), ("ViT-B-16-SigLIP2-256", "webli"),
          ("ViT-B-16-SigLIP2-384", "webli"), ("ViT-L-16-SigLIP2-384", "webli"),
          ("ViT-SO400M-14-SigLIP2-378", "webli")]
if len(sys.argv) > 1:
    MODELS = [m for m in MODELS if m[0] in sys.argv[1:]]
BATCH, ROUNDS = 32, 6

def fake_screen(seed):
    rng = np.random.default_rng(seed)
    img = Image.new("RGB", (1440, 2576), tuple(int(x) for x in rng.integers(200, 255, 3)))
    d = ImageDraw.Draw(img)
    for _ in range(60):
        x, y = int(rng.integers(0, 1300)), int(rng.integers(0, 2500))
        d.rectangle([x, y, x + int(rng.integers(40, 600)), y + int(rng.integers(10, 300))],
                    fill=tuple(int(v) for v in rng.integers(0, 255, 3)))
    return img

screens = [fake_screen(i) for i in range(BATCH)]
for name, tag in MODELS:
    model, _, preprocess = open_clip.create_model_and_transforms(name, pretrained=tag)
    model = model.to("mps").eval().half()
    t0 = time.perf_counter()
    batch = torch.stack([preprocess(s) for s in screens])
    prep_ms = (time.perf_counter() - t0) / BATCH * 1000
    batch = batch.to("mps").half()
    with torch.no_grad():
        for _ in range(2):
            model.encode_image(batch); torch.mps.synchronize()
        t0 = time.perf_counter()
        for _ in range(ROUNDS):
            emb = model.encode_image(batch)
        torch.mps.synchronize()
    ips = BATCH * ROUNDS / (time.perf_counter() - t0)
    print(f"{name}: dim {emb.shape[-1]}, preprocess {prep_ms:.1f} ms/img, "
          f"{ips:.0f} img/s, 5,000 Screens ≈ {5000/ips/60:.1f} min")
```

## Sources

- Anthropic, [Pricing](https://platform.claude.com/docs/en/about-claude/pricing): Haiku 5.5 base, cache and batch rates; >100K-token pricing; discounts stack.
- Anthropic, [Vision](https://platform.claude.com/docs/en/build-with-claude/vision): 28 px patch formula, high-resolution tier limits (2,576 px / 4,784 tokens) for Claude 4.7+, text legibility and compression guidance.
- Anthropic, [Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching): 512-token minimum for Haiku 5.5, cache write and read multipliers.
- Anthropic, [Batch processing](https://platform.claude.com/docs/en/build-with-claude/batch-processing): 50% discount, 30 to 98% cache hit range, 1-hour cache advice, most batches finish within 1 hour, 100,000 requests / 256 MB per batch, results kept 29 days.
- Claude API skill (bundled with Claude Code, cached 2026-10-06): Haiku 5.5 thinking defaults (adaptive, effort `medium`, `disabled` accepted at `high` or below).
- Tschannen et al., [SigLIP 2](https://arxiv.org/abs/2502.14786) (arXiv 2502.14786): sizes B (86M), L (303M), So400m (400M), g (1B); multilingual training mix; native-aspect-ratio variants.
- Google, [siglip2-base-patch16-256 model card](https://huggingface.co/google/siglip2-base-patch16-256): Apache-2.0 licence.
