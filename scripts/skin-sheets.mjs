// Lossless recompression for the bundled coat sheets.
//
//   node scripts/skin-sheets.mjs   re-encode every bundled sheet in place
//
// Coats use a handful of colors, so an exact indexed PNG at the smallest bit depth beats a generic
// encoder. A candidate is kept only if it decodes to the same RGBA bytes as the input, transparent
// pixels included; otherwise the sheet keeps its current bytes. Metadata chunks are dropped.

import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { constants, crc32, deflateSync } from "node:zlib";
import sharp from "sharp";

const root = fileURLToPath(new URL("../", import.meta.url));
const SHEETS = resolve(root, "lib/oneko/skin-sheets.json");
const CLASSIC = resolve(root, "lib/oneko/skin-classic.json");

/** The smallest PNG that decodes to exactly the same pixels as `png`. */
export async function optimizeSheet(png) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const candidates = [
    png,
    ...indexedEncodings(data, info.width, info.height),
    await sharp(png).png({ palette: true, compressionLevel: 9, effort: 10 }).toBuffer(),
    await sharp(png).png({ compressionLevel: 9, adaptiveFiltering: false }).toBuffer(),
  ].sort((a, b) => a.length - b.length);
  for (const candidate of candidates) {
    if (candidate === png) return png;
    const pixels = await sharp(candidate).ensureAlpha().raw().toBuffer();
    if (pixels.equals(data)) return candidate;
  }
  return png;
}

export const toDataURL = (png) => `data:image/png;base64,${png.toString("base64")}`;
export const fromDataURL = (source) => Buffer.from(source.split(",")[1], "base64");

// Indexed PNGs whose palette holds every RGBA value exactly, so nothing is quantized.
function indexedEncodings(pixels, width, height) {
  const counts = new Map();
  for (let i = 0; i < pixels.length; i += 4) {
    const color = pixels.readUInt32BE(i);
    counts.set(color, (counts.get(color) ?? 0) + 1);
  }
  if (counts.size > 256) return [];
  const minDepth = counts.size <= 2 ? 1 : counts.size <= 4 ? 2 : counts.size <= 16 ? 4 : 8;
  const firstSeen = [...counts.keys()];
  const byFrequency = firstSeen.toSorted((a, b) => counts.get(b) - counts.get(a));
  const encodings = [];
  for (const order of [firstSeen, byFrequency])
    for (const depth of new Set([minDepth, 8]))
      for (const strategy of [constants.Z_DEFAULT_STRATEGY, constants.Z_FILTERED])
        encodings.push(encodeIndexed(pixels, width, height, order, depth, strategy));
  return encodings;
}

function encodeIndexed(pixels, width, height, order, depth, strategy) {
  // Translucent entries first, so tRNS can stop at the last one.
  const colors = order.toSorted((a, b) => ((a & 255) === 255) - ((b & 255) === 255));
  const index = new Map(colors.map((color, i) => [color, i]));
  const stride = Math.ceil((width * depth) / 8);
  const scanlines = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const bit = x * depth;
      scanlines[y * (stride + 1) + 1 + (bit >> 3)] |=
        index.get(pixels.readUInt32BE((y * width + x) * 4)) << (8 - depth - (bit & 7));
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = depth;
  header[9] = 3;
  const alphas = colors.map((color) => color & 255);
  const translucent = alphas.findLastIndex((alpha) => alpha !== 255) + 1;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk(
      "PLTE",
      Buffer.from(colors.flatMap((c) => [c >>> 24, (c >>> 16) & 255, (c >>> 8) & 255])),
    ),
    ...(translucent ? [chunk("tRNS", Buffer.from(alphas.slice(0, translucent)))] : []),
    chunk("IDAT", deflateSync(scanlines, { level: 9, memLevel: 9, strategy })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** Re-encode the given sheets (id -> PNG bytes) and write the bundled catalog. */
export async function writeSkinSheets(sheets) {
  const encoded = {};
  for (const [id, png] of Object.entries(sheets)) encoded[id] = toDataURL(await optimizeSheet(png));
  await writeFile(SHEETS, `${JSON.stringify(encoded, null, 2)}\n`);
  await writeFile(CLASSIC, `${JSON.stringify({ classic: encoded.classic }, null, 2)}\n`);
  return encoded;
}

export async function readSkinSheets() {
  const sheets = JSON.parse(await readFile(SHEETS, "utf8"));
  return Object.fromEntries(
    Object.entries(sheets).map(([id, source]) => [id, fromDataURL(source)]),
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const before = Object.values(await readSkinSheets()).reduce((sum, png) => sum + png.length, 0);
  const after = Object.values(await writeSkinSheets(await readSkinSheets())).reduce(
    (sum, source) => sum + fromDataURL(source).length,
    0,
  );
  console.log(`Wrote skin sheets: ${before} -> ${after} PNG bytes`);
}
