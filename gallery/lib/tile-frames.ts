// How much of a Screen a card shows: one frame per device, so every card of a kind has the same
// proportions and scale. Taller images are cropped (see representative-crops.ts for where).
export const tileFrame = {
  desktop: { aspectRatio: '16 / 10', heightPerWidth: 10 / 16 },
  mobile: { aspectRatio: '9 / 16', heightPerWidth: 16 / 9 },
} as const;

// A page type's preview on /flavors and the home page.
export const flavorPreviewFrame = { aspectRatio: '3 / 4', heightPerWidth: 4 / 3 } as const;
