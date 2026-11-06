# Is showing Thai website screenshots legal?

Research for issue #6. Researched 2026-11-06.

**This is research, not legal advice.** The author is not a lawyer. Thai fair use has little case law, and the statute translations below are unofficial. The items under "Ask a Thai lawyer" need a qualified Thai IP/PDPA lawyer before the product makes money.

## Short answer

Showing screenshots of public Thai websites is a grey area, not clearly legal. It is the same grey area Mobbin, Lazyweb and UI Pocket live in. The risks are manageable if we follow their playbook, and it's worth adding two Thai-specific steps:

1. **Copyright is the main risk.** A web page is a bundle of copyrighted works: photos, illustrations, marketing copy, the visual layout. Thai fair use (s.32/s.33) is narrow, and the Supreme Court read it strictly in a commercial case. "Reference only, not for profit, with credit and takedown" is our best position. It gets weaker once the library is paid.
2. **The 2022 notice-and-takedown safe harbor probably does not cover screenshots we capture ourselves.** It protects service providers for content their *users* upload. It may cover future community submissions.
3. **PDPA applies to any person visible in a screenshot** (names, faces, reviews, testimonials). Using a section 4 exemption is a stretch. Blur people and remove captures on request.
4. **Computer Crime Act:** capturing public pages without logging in or bypassing anything is low risk. Never get around logins, CAPTCHAs or bot walls, and never overload a site.
5. **Trademark (logos):** showing a logo to identify whose page it is is low risk. Never use a brand in a way that implies endorsement, and never use it in our own marketing.

## 1. Thai copyright: Copyright Act B.E. 2537 (1994), amended to No. 5 B.E. 2565 (2022)

**What is protected.** The Act protects literary and artistic works, including computer programs. Section 6 excludes "ideas, procedures, processes, systems, methods of use or operation, concepts, principles, discoveries". That supports our position that a *UI pattern* (a PromptPay QR step, a Thai address form) is not owned by anyone. The *screenshot* still copies the protected expression: photos, illustrations, copy, and arguably the page's artistic arrangement. Source: [WIPO Lex, Thailand Copyright Act, amended to 2022](https://www.wipo.int/wipolex/en/legislation/details/15713) (the English PDF was blocked to automated fetch, so the section 6 wording comes from the standard DIP translation and should be checked).

**Fair use, section 32.** The first paragraph is a general clause based on the Berne three-step test. An act is not infringement if it "does not conflict with a normal exploitation of the copyright work by the owner" and "does not unreasonably prejudice the legitimate rights of the owner". The second paragraph lists protected acts, including "research or study of the work which is not for profit" and "comment, criticism or introduction of the work with an acknowledgement of the ownership of copyright". Source: [Tilleke & Gibbins, "Fair Use: A Narrow Exception to Copyright Infringement in Thailand" (2010)](https://www.tilleke.com/wp-content/uploads/2011/05/informed_counsel_vol1_no4_p10.pdf).

**Section 33** allows a "reasonable recitation, quotation, copy, emulation or reference in parts" of a work, with acknowledgement of ownership, if section 32 paragraph 1 is met. This is relevant because each screenshot is credited to its source.

**How courts read it.** In Supreme Court Decision No. 5843/2543 (2000), the photocopy-shop case, the IP&IT Court accepted the general clause on its own, and the Supreme Court reversed. It required evidence that copying was actually for research or study, and found that commercial gain defeated the defence. Tilleke reads this as: an act outside the enumerated list in paragraph 2 may not be protected by paragraph 1 alone. Source: [Tilleke & Gibbins (2010)](https://www.tilleke.com/wp-content/uploads/2011/05/informed_counsel_vol1_no4_p10.pdf).

What this means for us:
- Free, reference/education framing ("study of UI", "comment/introduction", credit to the owner) fits the enumerated exceptions best.
- A login wall doesn't change the analysis much. **Charging money for access to the screenshots** weakens it, and the 2000 case turned on commercial gain. The business should charge for what we add (tags, search, MCP, Thai pattern analysis), not for the images.
- Showing a whole page at full resolution is harder to call a "part" (s.33) than a cropped section. Prefer section crops, modest resolution, and no download of originals.

**Penalties.** Infringement: fine of 20,000–200,000 baht. For commercial purposes: 6 months–4 years in prison and/or 100,000–800,000 baht. Copyright infringement in Thailand is a **criminal** offence, and rights holders often use criminal complaints as leverage. Source: [Wikipedia, Copyright law of Thailand](https://en.wikipedia.org/wiki/Copyright_law_of_Thailand) (secondary; check against s.69 of the Act).

**2022 notice-and-takedown (Copyright Act No. 5 B.E. 2565).** Published in the Royal Gazette 24 Feb 2022, in force 23 Aug 2022. It adds a Part on "exemptions of liability of service providers" (s.43/1 onward) for four kinds of provider: intermediary, caching, hosting and search engine (s.43/2–43/5). It replaces the old court-order route in s.32/3. A hosting provider escapes liability for *users'* infringement if it removes or disables content promptly on the owner's notice, notifies the user, and handles counter-notices. It must also publish and enforce a repeat-infringer policy. Sources: [LawPlus, "Copyright Act (No. 5)"](https://www.lawplusltd.com/2022/03/copyright-act-no-5-further-changes-and-additions-to-copyright-act-be-2537/), [DIP English text (PDF)](https://ipthailand.go.th/images/26669/2566/laws/COPYRIGHT%20ACT%20(NO.%205),2022.pdf) (not fetchable by script; exact notice contents and deadlines not verified).

What this means for us: the safe harbor protects platforms from what **users** upload. Screenshots our own crawler captures are our own act, so the safe harbor probably does not apply. A takedown process still matters in practice: it is how disputes end before anyone files a complaint. Future **community submissions** could fall under the hosting safe harbor if we follow s.43 (published notice route, prompt removal, a counter-notice flow, and a repeat-infringer policy).

## 2. PDPA (Personal Data Protection Act B.E. 2562, 2019)

Source for all quotes: [PDPA, unofficial English translation (KMUTT copy of the Gazette text)](https://cc.kmutt.ac.th/Files/Act%20Eng/personal-data-protection-act-2019-en.pdf).

- **s.6:** "Personal Data" means any information relating to a natural person "which enables the identification of such Person, whether directly or indirectly". Names, faces, testimonials with photos, staff pages, review widgets, user avatars and chat transcripts on a captured page all count. Company data doesn't.
- **s.4 exemptions** don't fit well. s.4(3) covers "mass media, fine arts, or literature" only "in accordance with professional ethics or for public interest". A UI library is unlikely to qualify.
- **s.24 lawful basis without consent:** (1) research/statistics "with suitable measures to safeguard the data subject's rights", or (5) legitimate interests "except where such interests are overridden by the fundamental rights of the data subject". Legitimate interest is the realistic basis. It is easier to defend if personal data is incidental and minimised (blurred).
- **s.25:** collecting personal data "from any other source, apart from the data subject directly" requires informing the data subject within 30 days *unless* a s.24 exception applies, and then the s.23 notice rules apply with exceptions where notice is "impossible". This is why blurring matters: blurred data is no longer something we hold.
- **s.26 sensitive data** (race, religion, health, disability, biometric, etc.) needs explicit consent. Health or religion sites (hospitals, temples) may show it, so blur by default.
- **s.33:** right to erasure. Expect "remove my face" requests and honour them fast.
- **Penalties:** administrative fines up to 3M baht (s.83, including breaches of s.24/s.25) and up to 5M baht (s.84, sensitive data). Criminal penalties (s.79) apply to misuse of sensitive data.

What this means for us: blur faces and names of private individuals before publishing (staff, customers, reviewers, influencers in banners are grey). Keep raw unblurred captures out of the public bucket, publish a privacy notice that names a contact, and remove on request. Celebrity/brand-ambassador photos in ads are a copyright and personality issue more than a PDPA one, but blur or crop them too if it's cheap.

## 3. Computer Crime Act B.E. 2550 (2007, amended 2017) and site terms

- **s.5** punishes accessing a computer system "for which a specific access prevention measure has been put in place, and that measure is not intended for [one's] own use". **s.7** does the same for computer data, and **s.10** punishes acts that "suspend, delay, hinder or disrupt" a system. Penalties rose in the 2017 amendment (s.5: up to 2 years and/or 40,000 baht per the Council of Europe profile). Sources: [ICJ English translation (2007)](https://www.icj.org/wp-content/uploads/2012/12/Thailand-Computer-Crime-Act-2007-eng.pdf), [Council of Europe Octopus legal profile, Thailand](https://rm.coe.int/octocom-legal-profile-thailand-version-11apr2020/16809e9271), [MDES official listing](https://www.mdes.go.th/law/detail/3618-COMPUTER-RELATED-CRIME-ACT-B-E--2550--2007).
- A public page with no login is not behind an "access prevention measure", so headless capture is low risk. Risk rises when we bypass logins, CAPTCHAs, bot protection (Cloudflare challenges), or IP blocks, or when we crawl hard enough to slow a site (s.10).
- **Site ToS** often forbid automated access. Breaching ToS is a contract issue, and whether browsewrap terms bind a crawler is uncertain. Practice: respect robots.txt, rate-limit, use an honest User-Agent with a contact URL, and stop crawling any site that asks.
- **Logged-in flows** (the plan's step 3) carry much more risk: account terms clearly bind us, and the pages may show our test account's personal data. Treat them as a separate decision.

## 4. Trademark (logos and brand names)

The Trademark Act B.E. 2534 (1991) protects registered marks against use on goods or services that confuses the public about source or endorsement. Showing a logo inside a screenshot, and naming the company to identify whose page it is, is descriptive/nominative use, and the three comparators all rely on it. The risks are implying partnership or endorsement, using brand logos in our own ads or landing pages ("trusted by SCB, KBank…"), or SEO pages that look like the brand's official page. Not verified against the Act's text in this pass; standard reading only.

What this means for us: add a "not affiliated, marks belong to their owners" line on every brand page, keep brand logos out of our own marketing, and title SEO pages "<Brand> signup UI examples", not "<Brand> signup".

## 5. How Mobbin, UI Pocket and Lazyweb handle it

| | Mobbin | UI Pocket | Lazyweb |
|---|---|---|---|
| Company / law | Mobbin Pte. Ltd., Singapore law, Singapore courts | Anonymous operator ("運営者"), Japanese law | Lazyweb Group Inc., Delaware law |
| Claim over screenshots | Doesn't claim ownership of third-party "Materials"; they "may contain images, artwork or information that are copyright and/or trademark protected by their respective owners" | "画像の著作権や肖像権は各デザインの権利者様に帰属します" (copyright and portrait rights belong to the design owners) | "Third-party product interfaces shown in the library remain their owners'"; screenshots are "for research, commentary, and education" |
| Legal basis named | Fair Use provisions of Singapore Copyright Act 2021 | None | None by name (research, commentary, education) |
| Takedown route | Postal address or Help Center (cl. 10.3) | Contact form; "できる限り早急に対応" (will respond as quickly as possible) | Email ali@lazyweb.com with URL, the work, name/role, and a good-faith sworn statement. Counter-notices accepted; bad-faith requests may be ignored |
| Endorsement disclaimer | Implicit | No | Yes: listing "does not imply affiliation or endorsement" |
| Pushes risk to users | Yes: users indemnify Mobbin *and the IP Holders*; reuse outside Mobbin is the user's responsibility; citations only "in limited extent" and "crediting the respective IP Holders" | No | Bans bulk-scraping/redistributing the library |
| Anti-scraping of own library | Yes (mirroring, scrapers banned without consent) | General ban on infringing the service's IP | Yes |
| Sells access? | Yes (Pro/Team/Enterprise plans) | Yes (paid plans) | Yes |

Sources: [Mobbin Terms](https://mobbin.com/terms) clauses 10.3, 10.4, the indemnity clause, and 19; [UI Pocket 利用規約](https://ui-pocket.com/terms), [UI Pocket about/免責事項](https://ui-pocket.com/about), [UI Pocket contact form](https://ui-pocket.com/contact); [Lazyweb Terms](https://www.lazyweb.com/terms) §4, §5, §13; [Lazyweb Copyright page](https://www.lazyweb.com/copyright). Fetched 2026-11-06.

Notes:
- All three sell access and none has a formal DMCA-agent filing visible in its terms. The industry norm is "owner keeps rights, we're for reference, contact us to remove".
- None of them is incorporated in the countries whose apps they show, so local-law exposure is mostly theoretical for them. **We will be a Thai operator showing Thai companies' pages, which means Thai criminal copyright law applies directly and plaintiffs are local.** Our exposure is real, unlike theirs.
- Not found in their public terms: any explicit policy on blurring personal data. Mobbin and Lazyweb are known to capture with dummy accounts, but that is unverified here.

## 6. Practices to copy

1. **Takedown form plus a named email**, linked on every screenshot page. Fields: URL, rights claimed, name/company/role, good-faith statement (Lazyweb's list). Hide the item within 24–48h while reviewing, then confirm by email. Keep a log.
2. **Opt-out list**: a removed company is never recrawled (domain blocklist in the discover step).
3. **Ownership and no-affiliation notice** on every brand page and in the terms (Mobbin 10.3 + Lazyweb wording).
4. **No image sales**: never sell or license screenshots, offer no bulk downloads of originals, and say "for reference" in the terms. If we charge later, charge for search, tags, MCP and analysis.
5. **Blur personal data** before publishing: faces and names of private individuals, reviews, testimonials, staff photos. Blur by default on health and religion sites. Raw captures stay private.
6. **Crop to sections** where possible, at modest resolution. Avoid full-page high-res mirrors.
7. **Crawl politely**: public pages only, no bypassing logins or bot walls, respect robots.txt, rate-limit, honest User-Agent with a contact URL.
8. **User terms** like Mobbin's: reference use only, no redistribution, the user is responsible for reuse, and no scraping of our library (this also protects the MCP).
9. For **community submissions** later: a s.43-style notice-and-counter-notice flow and a published repeat-infringer policy, to qualify for the Thai hosting safe harbor.

## Ask a Thai lawyer

- Does s.32 paragraph 2 ("research or study … not for profit", "comment, criticism or introduction") cover a free, login-gated reference library? Does it still cover one with a paid tier for tags/MCP?
- Is a self-crawled library a "service provider" under s.43/1–43/5 for any purpose, or only for user uploads? What exact notice contents and deadlines does the No. 5 Act require?
- Which PDPA lawful basis to use (s.24(1) research vs s.24(5) legitimate interest), whether a legitimate interest assessment is needed, and whether blurred captures are out of PDPA scope.
- Whether a Thai company could bring a criminal complaint over screenshots, and how to structure the business (company vs individual) to limit personal exposure.
- Trademark Act wording on descriptive use of marks on SEO pages.
