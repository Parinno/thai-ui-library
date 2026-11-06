// Change detector (#12 module 6). Each tile gets a perceptual hash; a tile counts as
// changed only when its hash is more than CHANGE_THRESHOLD bits away from the
// Screen's latest Version. Small noise such as a date-only banner stays under it.
import sharp from 'sharp';

// The one tuning knob. Tune on the first two real runs (#12).
// Fixtures: a date-only banner moves 2–6 bits, a rewritten heading 30 or more.
export const CHANGE_THRESHOLD = 12;

// Difference hash on a 32 × 64 grid: 2,048 bits, as 512 hex characters.
// Each bit says whether a cell is brighter than its right-hand neighbour, so the hash
// follows edges (text, layout) and not colour: a flat area recoloured alone barely moves it.
// A 16 × 32 grid was too coarse: a rewritten 48 px desktop heading moved only 5 bits.
const HASH_COLUMNS = 32;
const HASH_ROWS = 64;

export async function perceptualHash(image) {
  const pixels = await sharp(image)
    .grayscale()
    .resize(HASH_COLUMNS + 1, HASH_ROWS, { fit: 'fill' })
    .raw()
    .toBuffer();
  let bits = '';
  for (let row = 0; row < HASH_ROWS; row++) {
    for (let column = 0; column < HASH_COLUMNS; column++) {
      const at = row * (HASH_COLUMNS + 1) + column;
      bits += pixels[at] > pixels[at + 1] ? '1' : '0';
    }
  }
  return bits.match(/.{4}/g).map((nibble) => parseInt(nibble, 2).toString(16)).join('');
}

export function hashDistance(a, b) {
  let distance = 0;
  for (let i = 0; i < a.length; i++) {
    let differing = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (differing) {
      distance += differing & 1;
      differing >>= 1;
    }
  }
  return distance;
}

// latestHash is null when the Screen has no Version yet, or its Version predates hashing.
export function hasChanged(latestHash, newHash, threshold = CHANGE_THRESHOLD) {
  return latestHash == null || hashDistance(latestHash, newHash) > threshold;
}
