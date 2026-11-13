// Image keys look like images/<variant>/<file>; the gallery serves them from /img/<variant>/<file>.
export function imageUrlFor(key: string) {
  return `/${key.replace(/^images\//, 'img/')}`;
}

export type StoredVersion = {
  imageKeyFull?: string | null;
  imageKeyPublic?: string | null;
};

export type StoredScreen = {
  id: string;
  versions?: StoredVersion[];
};

// A grid, list or thumbnail loads the ~720px public file. The full capture stays on the Screen page.
// A version with no public file keeps the full image URL, so older library.json rows still render.
export function listImageUrl(fullImageUrl: string, version: StoredVersion | undefined): string {
  const key = version?.imageKeyPublic;
  if (typeof key === 'string' && key.length > 0) return imageUrlFor(key);
  return fullImageUrl;
}

// Match the version the query already chose (its full-image URL), not a newer pending row with no file.
export function listImageUrlFromScreens(section: { id: string; imageUrl: string }, screens: readonly StoredScreen[]): string {
  const screen = screens.find((item) => item.id === section.id);
  const version = screen?.versions?.find((item) => typeof item.imageKeyFull === 'string'
    && item.imageKeyFull.length > 0
    && imageUrlFor(item.imageKeyFull) === section.imageUrl);
  return listImageUrl(section.imageUrl, version);
}
