# MCP access level

Status: accepted 2026-11-07. Supersedes the proposal of the same day (data-service agent, for #24), which capped MCP answers at `public` access and left `member` access to a later key or login decision.

Parin dropped membership on 2026-11-07 (gallery-ia ADR 0008, "No membership: no caps, full-resolution images"), and dropped the face blur and the watermark the same day. This changes what the MCP server serves:

- **No tiers, no caps.** Every servable Section is returned to every client. A search returns every match, paged by `limit` and `offset`; `total` is the full count. The server no longer states a limit of 12.
- **Full-resolution images for everyone.** Images are the `images/full/<sha256>.webp` files (`.jpg` for those published earlier), at `thai-ui-library://images/full/<file>`. The 720 px variant in `images/public` is no longer served, and the server refuses its address. Product icons are served from `images/icons` at `thai-ui-library://images/icons/<file>`.
- **No blur or watermark claims.** The server text no longer says images are blurred or watermarked.
- **`member` is gone from the server.** The server passes a fixed `public` to the query module, which still checks an `access` argument but answers the same for both values. No tool takes an access level, a key, a login or a file path, and the strict tool schemas refuse extra arguments, so a client cannot ask for anything else.
- **Same safety rules.** The query module's servable rule still decides what is shown (blur done, not blocked, not page chrome, not an error page). Blocked and quarantined hosts are never served. An image is read only when the query module resolves it and its real path is inside `images/full` or `images/icons` of the store.
- **Language and tools follow the gallery (ADR 0009).** A Screen is one whole captured page at one size; a Section is one slice of it. The tools are `list_flavors`, `list_products` (kind, page count, Section count, icon), `search_sections`, `get_section`, `get_section_image`, `list_screens`, `get_screen`, `list_flows` and `get_flow`. `search_screens`, `get_screen` and `get_screen_image` became `search_sections`, `get_section` and `get_section_image`; `get_screen` now returns a whole page. Nothing outside the repo depended on the old names.
- **Query module.** The server loads this checkout's `src/library-query.mjs`, the module the gallery reads too, so both answer with the same product and page names. `LIBRARY_QUERY_MODULE` points it at another copy.

Still open:
- **Hosted (Fly.io, ADR 0001):** a hosted server would need a transport other than stdio (Streamable HTTP), a decision on whether it needs any authorization now that there is no membership, and the hosted image store. That part is covered by #31.
- Whether the publisher keeps producing the 720 px variant (ADR 0008).
