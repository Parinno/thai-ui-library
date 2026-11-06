// Cuts one captured page image into Screens (#12 module 5).
// Tiles are 2,576 CSS px tall, at most 4 desktop / 6 mobile; a tail under 400 CSS px is dropped.
import sharp from 'sharp';
import { thaiRatio } from './thai-ratio.mjs';

export const TILE_CSS_HEIGHT = 2576;
export const MAX_TILES = { desktop: 4, mobile: 6 };
export const MIN_TAIL_CSS_HEIGHT = 400;

function planTiles(pageCssHeight, viewport) {
  const tiles = [];
  for (let top = 0; top < pageCssHeight && tiles.length < MAX_TILES[viewport]; top += TILE_CSS_HEIGHT) {
    const height = Math.min(TILE_CSS_HEIGHT, pageCssHeight - top);
    if (tiles.length > 0 && height < MIN_TAIL_CSS_HEIGHT) break;
    tiles.push({ top, height });
  }
  return tiles;
}

// A text box belongs to the tile its vertical centre falls in.
function textInTile(textBoxes, { top, height }) {
  return textBoxes
    .filter((box) => {
      const centre = (box.top + box.bottom) / 2;
      return centre >= top && centre < top + height;
    })
    .map((box) => box.text)
    .join(' ');
}

// page: { image (Buffer), cssHeight, scale, viewport, textBoxes: [{ text, top, bottom }] }
// returns [{ tileIndex, image (JPEG Buffer), text, thaiRatio }]
export async function cutScreens(page) {
  const { width: pixelWidth } = await sharp(page.image).metadata();
  const screens = [];
  for (const [tileIndex, tile] of planTiles(page.cssHeight, page.viewport).entries()) {
    const image = await sharp(page.image)
      .extract({ left: 0, top: tile.top * page.scale, width: pixelWidth, height: tile.height * page.scale })
      .jpeg({ quality: 85 })
      .toBuffer();
    const text = textInTile(page.textBoxes, tile);
    screens.push({ tileIndex, image, text, thaiRatio: thaiRatio(text) });
  }
  return screens;
}
