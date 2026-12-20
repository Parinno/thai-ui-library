# capture-20

Throwaway experiment from 2026-11-06: can headless Playwright capture 20 Thai investment/fintech sites cleanly enough for the library? It captured each homepage plus up to two linked pages at desktop (1440) and mobile (390 @2x), tried generic popup removal, and recorded blocking, popup, height, lazy-load and language metrics.

- `results.json`: the metrics of every page load. `prototypes/flavor-rules/make_screens.py` reads it.
- `results.csv`: one row per capture, built from `results.json`.
- `node analyze.mjs` rebuilds `results.csv` and prints the summary numbers. It opens no site.

The capture script is gone and the run cannot be repeated: it opened home pages whatever their `robots.txt` said. `collector/collect.mjs` captures sites (`docs/agents/daily-capture.md`).
