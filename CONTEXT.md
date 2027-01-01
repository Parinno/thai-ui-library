# Thai UI Library — context from first session (2026-11-06)

Mobbin/Lazyweb-style reference library focused on Thai web and apps.
Agents first (MCP), humans second (web gallery, like Mobbin in 2022). Solo builder.

## Reference: Lazyweb
- Founders: Ali Abouelatta (ex-Duolingo) and Francesco Polizzi, "product growth leaders", a16z speedrun. Not head of design.
- Now sells an "AI growth brain": tracks 25k+ apps, 28k+ A/B tests, funnel benchmarks, via MCP.
- Lesson: a pile of scraped screenshots is easy to copy; the moat is data others don't have.

## Angle
Thai-only patterns the big libraries miss: PromptPay QR, e-KYC with national ID/NDID, LINE login,
Thai address forms, Buddhist-era dates, SMS OTP, Thai line breaking.
Growth: MCP first → Thai SEO pages per pattern → community submissions → change history over time.

## Constraints
- No Claude in Chrome for capture. Too many tokens.
- Most Thai bank apps block screenshots (FLAG_SECURE), so automation can't capture them. Get them from community submissions later.
- Screenshots are a legal grey area: show them as reference, never sell images, offer takedown.
- 30 apps is too few. First target: ~500 Thai websites + ~100 top-chart apps.

## Architecture: AI writes the script once, the script runs forever
LLM only for: writing a flow script once, fixing a broken script, tagging (Haiku + Batch API, small images).

1. Discover: TH App Store/Play top charts, top Thai websites. No LLM
2. Capture: Playwright headless (desktop + mobile) for web; Android emulator + crawler for apps. No LLM
3. Dedupe: perceptual hash. No LLM
4. Extract text: DOM / accessibility tree. No LLM
5. Tag: Haiku batch → screen type + pattern
6. Similarity: local CLIP/SigLIP embeddings
7. Store: Postgres + pgvector, images in R2
8. Serve: MCP server + web gallery

## Proposed order
1. Web first: 500 Thai sites (home, pricing, signup) → tag → MCP
2. Mobile apps via emulator + crawler
3. Logged-in flows: agent writes a script once, it replays

## Open questions
- Web first, or mobile apps first?
- Run on this Mac, or a server/cloud budget?
- Pricing for the tagging cost: check current prices before estimating.

Test note for the Checks scope check of the workflow hardening work. Not for merge.
