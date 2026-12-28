// Lets hosts back in that the collector stopped taking. On GitHub the list it keeps lives in the saved state, which no pull
// request can edit, so after a fix to a false refusal the host is named in the repository's data/released-hosts.txt instead:
// one line each, the host and the date its list line carries.
// Only a list line of that date or earlier goes. A host that refuses again after its release is listed under a later date and
// stays out, so a release is used once and can stay in the file as a record.

const DAY = /^\d{4}-\d{2}-\d{2}$/;
// A line the collector writes: `<host> # <YYYY-MM-DD> <why>`.
const LISTED = /^(\S+)\s+#\s+(\d{4}-\d{2}-\d{2})\b/;

// The release file's text → Map(host → date). A line that is not a host and a date stops the run: a mistyped release would
// otherwise keep the host out with nothing said.
export function readReleases(text) {
  const releases = new Map();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const [host, day, ...rest] = line.split(/\s+/);
    if (!DAY.test(day ?? '') || rest.length) throw new Error(`released hosts: expected "<host> <YYYY-MM-DD>", got "${raw.trim()}"`);
    releases.set(host.toLowerCase(), day);
  }
  return releases;
}

// The list's text without the lines the releases name, and the hosts those lines were for.
export function releaseHosts(listText, releases) {
  const released = [];
  const kept = listText.split('\n').filter((line) => {
    const [, listedHost, listedOn] = line.match(LISTED) ?? [];
    const host = listedHost?.toLowerCase();
    if (!host || !releases.has(host) || listedOn > releases.get(host)) return true;
    released.push(host);
    return false;
  });
  return { text: kept.join('\n'), released };
}
