# Thai UI Library

A public, read-only reference of real Thai websites and apps. It shows how Thai products solve common screen problems, so designers and AI agents can look at real examples instead of guessing.

**สรุปภาษาไทย:** Thai UI Library คือคลังภาพหน้าจอของเว็บไซต์และแอปจริงในไทย เก็บไว้เพื่อให้นักออกแบบและ AI agent ดูได้ว่าแต่ละผลิตภัณฑ์แก้ปัญหา UI เช่น หน้าราคา ขั้นตอน OTP หรือฟอร์มที่อยู่ไทยอย่างไร ระบบเก็บภาพจากเว็บไซต์สาธารณะทุกวันผ่าน GitHub Actions แล้วเผยแพร่ที่ gallery และผ่าน MCP server ไม่มีการล็อกอินและไม่มีสมาชิก หากเจ้าของเว็บไซต์ขอให้นำภาพออก ระบบจะบล็อกภาพนั้น

Gallery: https://thai-ui-library.vercel.app

## Why it exists

Most UI libraries focus on products from outside Thailand, so they tend to miss patterns that only Thai products have:

- **PromptPay QR** payment screens
- **e-KYC** with a national ID card
- **LINE login** buttons
- **Thai address forms** (province, district, sub-district, postal code)
- **Buddhist-era dates** (2569 instead of 2026)
- **SMS OTP** steps

Example: you are designing a "forgot password" page for a Thai bank. You want to see how three Thai banks, one shop and one government service handle the OTP step on desktop and on a phone. In the gallery you pick the page type, choose Desktop, then compare the same kind of page side by side. Without this library you would open each site by hand and take your own screenshots.

## Who uses it

- **Designers** find a page type, compare several Thai products on one device size, then open one page to inspect it.
- **AI agents** search the same library through an MCP server (see [Using the library from an agent](#using-the-library-from-an-agent)).

## Key terms

The same words appear in the gallery, the MCP tools and the data. Full definitions are in [`GLOSSARY.md`](GLOSSARY.md).

| Term | Meaning | Example |
|---|---|---|
| **Product** | One Thai digital product in the library | Example Bank |
| **Product Kind** | Where a capture comes from: Website, Web App or Mobile App | Website |
| **Screen** | One whole captured page at one size | The fund list page of Example Bank at Desktop |
| **Section** | One slice of a Screen, cut from a long page in reading order | The top banner of that fund list page |
| **Screen Version** | How a Section looked on the date its page was captured. No change detector runs: a page the library already holds at a size is not shot again | The fund list as captured on 2026-10-01 |
| **Flavor** | The kind of Section. The gallery calls these patterns | `fund-list`, `checkout`, `otp-step` |
| **Flow** | A sequence of Sections for one task, such as onboarding | Open an account, step 1 to 5 |

Mobile App captures are not collected yet, so the Mobile App pages show an empty state.

## What the gallery shows

- **Website, Web App, Mobile App** at the top level. Today only Website has data.
- **Products**: a grid with a representative Screen, the domain, the category and the page count.
- **A Product page** for one capture month, with three tabs:
  - **Pages**: each page of the Product as one long image, Sections stacked.
  - **Patterns**: the Product's Sections grouped by Flavor.
  - **Flows**: each Flow with its Sections in order.
- **Desktop or Mobile** is a switch on each Product page. Lists never mix the two sizes, so like is always compared with like.
- **Takedown**: a form on the site to ask for a page to be removed. Accepted requests are blocked.

## How a page gets into the library

Here is the path for one site, `example-bank.test`, from start to finish.

1. **Choose a site.** A weekly search looks at Thai sites from public top-site lists and adds new domains to a queue. Each day the capture takes the next sites from the queue.
2. **Check it.** The collector reads the site's `robots.txt` first. If the site asks robots to stay out, nothing is loaded from it. Adult, gambling and piracy sites are skipped, and so is any site in the takedown blocklist.
3. **Visit the pages.** A visit takes the home page, then one page of each kind it finds in the site's links, such as pricing, the account opening page, FAQ, contact and news. It also takes the site's own "not found" page. Each visit adds at most 10 pages. A site keeps at most 30.
4. **Take the shots.** Each page is shot at Desktop and at Mobile size. A shot is dropped when it is blank, shows an error screen, asks to sign in, or looks almost the same as a page already kept.
5. **Cut the Sections.** A long page is cut into Sections. A Section that is blank is not listed.
6. **Publish.** New images are saved, then the library index (`library.json`) is written last, so the gallery never links to an image that does not exist yet.
7. **Show it.** The gallery checks the index for a new version about every five minutes, so a publish shows up on the next request after that.

Example: the first time `example-bank.test` is captured, the run keeps its home, fund list, pricing and "not found" pages at both sizes. Two days later the run does not shoot those pages again, because the library already holds them. If the fund list has changed since, the library does not notice, and its one Version stays.

## Technical overview

The full specification is in [`SPEC.md`](SPEC.md), with the Mermaid flow at its top. Decisions are in [`docs/adr/`](docs/adr). This section is the short version.

### Components

| Component | Where it runs | What it does |
|---|---|---|
| Capture workflow | GitHub Actions, one job, twice a day (Asia/Bangkok) | Runs the whole daily line |
| Collector | In the job (`collector/collect.mjs`) | Visits sites with Playwright and takes the shots |
| Data service | In the job (`scripts/data-service.mjs`) | Records shots in Postgres, cuts Sections, publishes `library.json` |
| Publisher | In the job (`publisher/`, Python with Pillow) | Blurs nothing, resizes and writes WebP images |
| Postgres | A service container with pgvector | Restored from the saved dump at the start of each run and dropped when the job ends |
| State and images | Backblaze B2, a private bucket | `state/` holds the saved dump and queue. `published/` holds the images and `library.json` |
| Gallery | Vercel (Next.js, `gallery/`) | Reads `library.json` and images from B2 through a read-only key |
| MCP server | Node (`scripts/mcp-server.mjs`) | Serves the same library to AI agents over stdio |
| Name lists | In the repository (`data/names/`) | Hand-written site and page names. They win over the rules |

### Safety rules

- **One writer.** A marker in the bucket says which side may publish. Only one side can write at a time.
- **No shrinking.** A publish stops when more than 2% of entries would disappear, apart from blocklisted sites.
- **No login, no tiers.** Every servable Section is shown to everyone, at full resolution.
- **Blocklist.** Domains in [`data/blocklist.txt`](data/blocklist.txt) are never captured or published.
- **No bypass.** A site that blocks the runner, or asks for a Thai connection, is put on a list and skipped. Nothing is done to get around the block.
- **Storage guard.** Writes stop at 9 GiB of bucket storage. From 8 GB the run posts a warning on the tracking issue.

### Names

Names are worked out when the library is read, so the gallery and the MCP server always agree. The rules are in [`SPEC.md`](SPEC.md), Names. A line in `data/names/sites.tsv` or `data/names/pages.tsv` always wins. For example:

```tsv
# data/names/sites.tsv  (domain <TAB> name)
example-bank.test	Example Bank
```

A site or page with no line gets a name by rule, as `SPEC.md` describes.

### Repository layout

| Path | What is in it |
|---|---|
| `collector/` | The capture: site visits, page choice, ledger, run records |
| `scripts/` | Run driver, data service, seed refresh, MCP server and smoke test |
| `src/` | Shared code: the query service, storage, writer marker, name rules, exclusion rules |
| `publisher/` | Python image step: cuts images, writes WebP files, handles icons |
| `gallery/` | The Next.js gallery |
| `db/` | Postgres schema |
| `data/` | Blocklist, site editions, name lists, the seed queue |
| `docs/` | Specs, decisions (ADRs), agent notes |
| `tests/` | Node and Python tests, with small fixture stores |

## Using the library from an agent

The MCP server reads the library and serves it over stdio. It opens no port. An MCP client starts it as a subprocess.

Point a client at the server with a local sample store (the fixture in `tests/fixtures/library` has a few example Products):

```json
{
  "mcpServers": {
    "thai-ui-library": {
      "command": "node",
      "args": ["/absolute/path/to/thai-ui-library/scripts/mcp-server.mjs"],
      "env": { "PUBLISHED_STORE": "/absolute/path/to/thai-ui-library/tests/fixtures/library" }
    }
  }
}
```

To read the live library, set the five `B2_*` variables with a read-only key instead of `PUBLISHED_STORE`. The server then reads `library.json` from B2 and images from the public gallery.

Tools:

| Tool | What it answers |
|---|---|
| `list_flavors` | Every Flavor (pattern) and how many Sections it has |
| `list_products` | Products with their kinds, category, page and Section counts |
| `search_sections` | Sections matching words, with filters: `flavor`, `product`, `category`, `kind`, `month`, `viewport`, `limit`, `offset` |
| `get_section` | One Section with its Screen Versions |
| `get_section_image` | The image of a Section or a Product icon |
| `list_screens` / `get_screen` | Pages (Screens) and the Sections on each one |
| `list_flows` / `get_flow` | Flows and their Sections in order |

Example: an agent that needs fund list pages on desktop calls `search_sections` with `{"flavor": "fund-list", "viewport": "desktop"}`. The reply has `total` (every match) and `results` (one page of them, newest first). It pages with `limit` and `offset`.

Every tool refuses keys it does not know, so a typo is an error, not a silent empty answer.

## Run it on your machine

You need Node 24 and, for tests, Docker and Python 3.12.

Gallery against the sample store:

```bash
cd gallery
npm install
PUBLISHED_STORE=../tests/fixtures/library npm run dev   # http://localhost:3140
```

Gallery against the live library (read-only B2 key needed):

```bash
cd gallery
npm install
PUBLISHED_STORE_B2_PREFIX=published/ npm run dev
```

Tests:

```bash
npm install
npm test                 # starts Postgres in Docker, applies the schema, runs the Node tests
npm run test:python      # needs the Python environment in .venv
```

The gallery needs exactly one store setting: `PUBLISHED_STORE` (a folder) or `PUBLISHED_STORE_B2_PREFIX` with the five `B2_*` variables. With none, or both, it stops at start with a message.

## Contributing

- Read [`AGENTS.md`](AGENTS.md) first. It names the rules and the files they point to.
- Language: the library's interface and names are in English. Product names and page words stay in their own language, Thai or English, so search works in both.
- Any change to a job, schedule, path, guard or key updates [`SPEC.md`](SPEC.md) in the same commit.
- Issues and pull requests live in GitHub Issues on this repository.
- Do not commit captured images, keys or tokens. Captures stay in the bucket, and secrets stay in GitHub Actions secrets.
