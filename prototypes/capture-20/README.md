# capture-20

Throwaway experiment: can headless Playwright capture 20 Thai investment/fintech sites cleanly enough for the library? It captures each homepage plus up to two linked pages at desktop (1440) and mobile (390 @2x), tries generic popup removal, and records blocking, popup, height, lazy-load and language metrics.

Run (needs `npm i playwright` and `npx playwright install chromium` in the output folder):

    CAPTURE_OUT=/path/to/output node capture.mjs   # screenshots -> $CAPTURE_OUT/shots, metrics -> results.json
    node analyze.mjs                               # results.csv + summary numbers

`ONLY=finnomena,set.or.th` limits the run to matching sites.
