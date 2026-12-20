# Published images are read from Backblaze, not from the local folder

Status: accepted 2026-11-14. Follows ADR 0001 (B2 is the image store) and the open question in `SPEC.md` that `published-sample/images` had to stay on the Mac because four readers used it.

The local directory (`PUBLISHED_STORE`, today `~/thai-ui-library-data/published-sample`) is about 1.7 GB because it kept every published image. Prod already serves those bytes from B2 prefix `published/`, with `/img/...` cached on Vercel's CDN for a year. The folder stayed only so publish, the local gallery, the MCP server and the icon step could see the files.

- **Staging, not an archive.** The publisher still writes new full and public images, new icons and `library.json` into `PUBLISHED_STORE`. Upload sends only the keys the bucket does not have, then `library.json` last. It does not delete objects that are not in the local folder.
- **One listing says what is already published.** `storeHas` and the icon step treat a key as present when it is in that listing or a file just written locally. There is no HEAD or GET per image. `library.json` is downloaded only when the staging copy is missing.
- **A failed or unrelated listing does not publish.** A cap error, or a listing that shares no key with the current library while the local files are gone, writes nothing and does not upload. The previous library on B2 stays.
- **Gallery.** Vercel reads B2, as it already did. A gallery process that is not on Vercel reads `library.json` from B2 and image bytes from the prod CDN (`/img/...`), one request and no retry.
- **MCP.** With the five `B2_*` settings set, it GETs `library.json` once at startup and HEADs it only when a tool is called after five minutes. Images come from the same CDN URL. `PUBLISHED_STORE` is not read in that mode.
- **Raw-shot cleanup** no longer needs the local published file when the content-addressed key is listed. A local file that is still there must still match the listed size.

The B2 account cap is $0. A 403 is not retried (`maxAttempts: 1` on the Mac client, same as the gallery reader). What is already cached (CDN, or a library this process already loaded) is served; the next attempt waits.

The launchd job runs a pinned copy. That pin has to be this behaviour before `published-sample` is deleted. The previous pin would omit every Screen whose file was missing and the next upload would remove them from prod.
