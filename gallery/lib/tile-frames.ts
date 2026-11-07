// How much of a Screen a card shows: one frame per device, so every card of a kind has the same
// proportions and scale. Taller images are cropped (see representative-crops.ts for where).
export const tileFrame = {
  desktop: { aspectRatio: '16 / 10', heightPerWidth: 10 / 16 },
  mobile: { aspectRatio: '9 / 16', heightPerWidth: 16 / 9 },
} as const;

// A page type's preview on /flavors and the home page. Mobile previews are 3:4, shorter than a mobile
// card, so the pattern fills them; desktop previews keep the desktop card's frame (cut to 3:4, a desktop
// page would lose its sides).
export const flavorPreviewFrame = {
  desktop: tileFrame.desktop,
  mobile: { aspectRatio: '3 / 4', heightPerWidth: 4 / 3 },
} as const;

// A Screen in a Product page's pane: the phone frame is taller than a card's, as in the reference (256 by 554).
export const paneFrame = {
  desktop: tileFrame.desktop,
  mobile: { aspectRatio: '256 / 554', heightPerWidth: 554 / 256 },
} as const;
