// Names that pair the same image across pages, so it moves from a card to the Screen page and back
// instead of being swapped. Each name may appear only once on a page.
export function screenImageName(screenId: string) {
  return `screen-${screenId.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
}
