# No member tier, no watermark

Status: accepted 2026-11-07, decided by Parin.

The library has one audience level. There is no login and no member tier, so nothing is held back for members and nothing on a public image points to a paid or signed-in version.

- **No login.** Clerk (ADR 0001) and the member gallery pages (#28) are dropped.
- **No watermark.** Public images are the face-blurred Screen scaled to at most 720 px wide, with nothing drawn on them. The 213 existing public images were rebuilt from their blurred full images on 2026-11-07; the data service's publisher is pinned to the new rule.
- **What still protects what is published:** face blur, the 720 px public size, the takedown route and the blocklist (ADR 0004). Full-resolution files stay unserved.

Supersedes: the Clerk line of ADR 0001, the member part of ADR 0005, and the member/watermark parts of #12.

Open, not decided here: whether the public size stays 720 px, and whether the per-request result caps that existed to separate public from member are still wanted.
