# MCP access level

Status: proposed 2026-11-07 (data-service agent, for #24). Only the local part is in effect; the member part needs Parin's decision.

- **Local, now:** the MCP server runs over stdio, as a subprocess of the client that starts it. It opens no port and has no key or login. Every answer is at `public` access, fixed in the server: no tool takes an access level, so a client cannot ask for more. That means at most 12 results per search, and only the 720 px watermarked public image. This is the same as what a signed-out gallery visitor sees.
- **Member access (full-res image URLs, uncapped search), later:** the build spec (#12, module 15) says MCP gets `member` image URLs, signed and short-lived. That needs two things that don't exist yet: an identity for the caller (an MCP key, or the Clerk login from #28), and a hosted image store that can sign URLs (R2, #31). Until both exist, the server stays `public`. Turning `member` on is a separate change. It must take the access level from a verified credential, never from a tool argument.
- **Hosted (Fly.io, ADR 0001):** a hosted server would need a transport other than stdio (Streamable HTTP), authorization (the MCP spec's OAuth-based flow, or an API key) and the hosted store. That part is covered by #31.
