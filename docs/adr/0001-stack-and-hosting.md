# Stack and hosting for v1

Status: accepted 2026-11-06 (#7, decided by Orca Bro for Parin). Where capture runs and who writes is replaced by ADR 0011.

Capture runs on this Mac (Playwright headless, `launchd` monthly), but the gallery and MCP server must stay online while the Mac sleeps, so everything readers touch lives in hosted services:

- **Database:** Postgres + pgvector on Neon. Local Docker Postgres is fine while prototyping.
- **Images:** Backblaze B2 (S3 API), a private bucket. Local disk only for throwaway prototypes. Replaced Cloudflare R2 on 2026-11-07 (decided by Parin): B2 has hard usage caps (set to $0 here, so going over fails instead of billing) and R2 only has budget alerts that notify.
- **Gallery:** Next.js on Vercel.
- **Login:** Clerk (magic link + Google).
- **MCP server:** Node/TypeScript on Fly.io (Railway as fallback), always on, reading Neon + B2. Not on the Mac.

The Mac only writes: it captures, tags (Haiku Batch) and embeds (SigLIP 2 on MPS), then uploads to B2 and Neon.

Nothing has been signed up or deployed. Each service gets picked up when its build ticket starts.
