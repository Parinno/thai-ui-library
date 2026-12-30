# No membership: no caps, full-resolution images

Status: accepted 2026-11-07, decided by Parin. Membership is dropped.

- **No caps.** Every servable Screen is shown to everyone. The query service no longer caps counts or results at any access level, and the gallery has no "public sample" notice and no "the rest is for members" copy.
- **Full-resolution images for everyone.** `imageUrl` is the full image (`images/full/<sha256>.webp`, or `.jpg` for one published earlier), and the gallery's `/img/full/...` route serves it. Lists and grids use the 720 px public file when it exists. The Screen viewer uses the full file. As of 2026-11-14, next/image does not ask Vercel to resize them (`images.unoptimized`): the Hobby optimizer quota answers 402 and every thumbnail failed.
- **No member routes.** The `/login` page is removed.
- **Left open:** the 720 px public variant (`images/public/`) is still written by the publisher. The gallery's lists and grids load it (`gallery/lib/list-image.ts`); the MCP server does not serve it, so it has no address there. Whether the publisher keeps producing it is a follow-up. The `access` argument of the query service is now only validated; removing it needs the MCP server to change too.

Supersedes: the result cap and 720 px public-image points of ADR 0006 (not on this branch), and the Clerk line of ADR 0001.
