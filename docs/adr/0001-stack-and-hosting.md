# Stack and hosting for v1

Status: accepted 2026-11-06 (#7, decided by Orca Bro for Parin)

Capture runs on this Mac (Playwright headless, `launchd` monthly), but the gallery and MCP server must stay online while the Mac sleeps, so everything readers touch lives in hosted services:

- **Database:** Postgres + pgvector on Neon. Local Docker Postgres is fine while prototyping.
- **Images:** Cloudflare R2. Local disk only for throwaway prototypes.
- **Gallery:** Next.js on Vercel.
- **Login:** Clerk (magic link + Google).
- **MCP server:** Node/TypeScript on Fly.io (Railway as fallback), always on, reading Neon + R2. Not on the Mac.

The Mac only writes: it captures, tags (Haiku Batch) and embeds (SigLIP 2 on MPS), then uploads to R2 and Neon.

Nothing has been signed up or deployed. Each service gets picked up when its build ticket starts.
