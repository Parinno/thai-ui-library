// Whether a Section is blank: nearly one flat colour with almost nothing drawn on it. The collector asks before
// it keeps a shot, and the data service asks before it lists a Section, so both use this one measure.
import sharp from 'sharp';

export const MIN_ONE_COLOUR_SHARE = 0.97;
export const MAX_INK_SHARE = 0.002;

// Both shares are read at one width, so a Section measures the same from its full or its 720 px public image.
const MEASURE_WIDTH = 240;
// A step between neighbouring grey levels larger than this is an edge of something drawn; JPEG noise stays under it.
const INK_STEP = 12;

export async function measureSection(input) {
  const { data, info } = await sharp(input, { limitInputPixels: false })
    .flatten({ background: '#ffffff' })
    .toColourspace('srgb')
    .resize({ width: MEASURE_WIDTH })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const colours = new Map();
  let ink = 0;
  for (let y = 0; y < info.height; y++) {
    let previous = null;
    for (let x = 0; x < info.width; x++) {
      const at = (y * info.width + x) * info.channels;
      const [r, g, b] = [data[at], data[at + 1], data[at + 2]];
      const colour = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      colours.set(colour, (colours.get(colour) ?? 0) + 1);
      const grey = (r + g + b) / 3;
      if (previous !== null && Math.abs(grey - previous) > INK_STEP) ink++;
      previous = grey;
    }
  }
  return {
    oneColourShare: Math.max(...colours.values()) / (info.width * info.height),
    inkShare: ink / ((info.width - 1) * info.height),
  };
}

export const isBlankMeasure = ({ oneColourShare, inkShare }) => oneColourShare >= MIN_ONE_COLOUR_SHARE && inkShare <= MAX_INK_SHARE;

// Records whether the Section in `bytes` is blank. The first answer for an image stays, so one set back by hand is kept.
export async function recordSectionCheck(db, imageKey, bytes) {
  const blank = isBlankMeasure(await measureSection(bytes));
  await db.query('INSERT INTO section_check (image_key, blank) VALUES ($1, $2) ON CONFLICT (image_key) DO NOTHING', [imageKey, blank]);
  return blank;
}
