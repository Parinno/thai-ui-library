// Turns the bytes of a downloaded icon (PNG, JPEG, WebP, GIF, ICO or SVG) into one PNG, at most 256x256, transparency kept.
// SVG is rasterized rather than published as is: that way no script or external reference ever reaches the store.
import sharp from 'sharp';

export const MAX_ICON_SIZE = 256;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export class IconUnusableError extends Error {
  constructor(message) {
    super(message);
    this.name = 'IconUnusableError';
  }
}

const looksLikeSvg = (bytes) => /<svg[\s>]/i.test(bytes.subarray(0, 4096).toString('utf8'));
const looksLikeIco = (bytes) => bytes.length >= 6 && bytes.readUInt16LE(0) === 0 && bytes.readUInt16LE(2) === 1;

// An SVG may point at other files (including local ones) or run script; refuse any that does.
function assertSvgIsSelfContained(svg) {
  if (/<script|<foreignObject|<!ENTITY/i.test(svg)) throw new IconUnusableError('svg contains script, foreignObject or entities');
  for (const match of svg.matchAll(/(?:xlink:)?href\s*=\s*["']([^"']*)["']/gi)) {
    if (!/^(#|data:image\/)/i.test(match[1].trim())) throw new IconUnusableError('svg refers to an external file');
  }
  for (const match of svg.matchAll(/url\(\s*["']?([^)"']*)/gi)) {
    if (!/^(#|data:image\/)/i.test(match[1].trim())) throw new IconUnusableError('svg refers to an external file');
  }
}

async function rasterizeSvg(bytes) {
  assertSvgIsSelfContained(bytes.toString('utf8'));
  const { width, height } = await sharp(bytes).metadata();
  const density = Math.min(2400, Math.max(72, Math.round((72 * MAX_ICON_SIZE) / Math.max(width, height))));
  return sharp(bytes, { density }).png().toBuffer();
}

// The largest image inside an ICO: its PNG bytes as they are, or its bitmap decoded to a PNG.
async function pngFromIco(bytes) {
  const count = bytes.readUInt16LE(4);
  const entries = [];
  for (let index = 0; index < count; index++) {
    const at = 6 + index * 16;
    if (at + 16 > bytes.length) break;
    entries.push({ width: bytes[at] || 256, height: bytes[at + 1] || 256, bitCount: bytes.readUInt16LE(at + 6), size: bytes.readUInt32LE(at + 8), offset: bytes.readUInt32LE(at + 12) });
  }
  if (!entries.length) throw new IconUnusableError('ico has no images');
  const best = entries.sort((a, b) => (b.width * b.height - a.width * a.height) || (b.bitCount - a.bitCount))[0];
  const data = bytes.subarray(best.offset, best.offset + best.size);
  if (data.subarray(0, 8).equals(PNG_SIGNATURE)) return data;
  return sharp(decodeIcoBitmap(data), { raw: { width: best.width, height: best.height, channels: 4 } }).png().toBuffer();
}

// An ICO bitmap: a DIB header, an optional palette, bottom-up pixel rows, then a 1-bit transparency mask. -> RGBA bytes
function decodeIcoBitmap(data) {
  const headerSize = data.readUInt32LE(0);
  const width = data.readInt32LE(4);
  const height = data.readInt32LE(8) / 2;
  const bitCount = data.readUInt16LE(14);
  const compression = data.readUInt32LE(16);
  if (compression !== 0 || ![1, 4, 8, 24, 32].includes(bitCount)) throw new IconUnusableError(`ico bitmap not supported (${bitCount} bit, compression ${compression})`);
  const paletteLength = bitCount <= 8 ? (data.readUInt32LE(32) || 2 ** bitCount) : 0;
  const palette = data.subarray(headerSize, headerSize + paletteLength * 4);
  const pixelsAt = headerSize + paletteLength * 4;
  const rowBytes = Math.ceil((width * bitCount) / 32) * 4;
  const maskAt = pixelsAt + rowBytes * height;
  const maskRowBytes = Math.ceil(width / 32) * 4;
  const rgba = Buffer.alloc(width * height * 4);
  let anyAlpha = false;
  for (let y = 0; y < height; y++) {
    const row = pixelsAt + (height - 1 - y) * rowBytes;
    const maskRow = maskAt + (height - 1 - y) * maskRowBytes;
    for (let x = 0; x < width; x++) {
      const out = (y * width + x) * 4;
      let b, g, r, a = 255;
      if (bitCount <= 8) {
        const bitOffset = x * bitCount;
        const value = (data[row + (bitOffset >> 3)] >> (8 - bitCount - (bitOffset & 7))) & (2 ** bitCount - 1);
        [b, g, r] = [palette[value * 4], palette[value * 4 + 1], palette[value * 4 + 2]];
      } else {
        const at = row + x * (bitCount / 8);
        [b, g, r] = [data[at], data[at + 1], data[at + 2]];
        if (bitCount === 32) {
          a = data[at + 3];
          anyAlpha ||= a > 0;
        }
      }
      if (bitCount !== 32 && maskAt + maskRowBytes * height <= data.length && (data[maskRow + (x >> 3)] >> (7 - (x & 7))) & 1) a = 0;
      rgba.set([r, g, b, a], out);
    }
  }
  // A 32-bit icon whose alpha is all zero was drawn without alpha: show it opaque.
  if (bitCount === 32 && !anyAlpha) for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
  return rgba;
}

// -> { png, width, height, wasSvg }. Throws IconUnusableError when the bytes are not a usable icon.
export async function normalizeIcon(bytes) {
  const wasSvg = looksLikeSvg(bytes);
  try {
    let source = bytes;
    if (wasSvg) source = await rasterizeSvg(bytes);
    else if (looksLikeIco(bytes)) source = await pngFromIco(bytes);
    const { data, info } = await sharp(source)
      .resize(MAX_ICON_SIZE, MAX_ICON_SIZE, { fit: 'inside', withoutEnlargement: !wasSvg })
      .ensureAlpha()
      .png()
      .toBuffer({ resolveWithObject: true });
    if ((await sharp(data).stats()).channels[3].max === 0) throw new IconUnusableError('icon is fully transparent');
    return { png: data, width: info.width, height: info.height, wasSvg };
  } catch (error) {
    if (error instanceof IconUnusableError) throw error;
    throw new IconUnusableError(`not a readable image: ${error.message}`);
  }
}
