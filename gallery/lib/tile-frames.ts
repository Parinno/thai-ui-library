// How much of a Screen a card shows. Taller images are cropped from the top.
export const tileFrame = {
  desktop: { aspectRatio: '16 / 10', heightPerWidth: 10 / 16 },
  mobile: { aspectRatio: '9 / 14', heightPerWidth: 14 / 9 },
} as const;

export const flavorPreviewFrame = { aspectRatio: '16 / 9', heightPerWidth: 9 / 16 } as const;
