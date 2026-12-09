// Bundled coat sheets: lossless recompression and the per-coat modules the runtime loads.
//
//   node scripts/skin-sheets.mjs   re-encode every bundled sheet and regenerate the loader map
//
// Classic ships inline in lib/oneko/skin-classic.json. Every other coat is its own JSON module in
// lib/oneko/skin-sheets/, reached through an explicit import() in lib/oneko/skin-sheet-loaders.ts,
// so every bundler (Next, Vite, a shadcn install) splits it into a chunk of its own.
//
// The base `oneko` registry item installs registry/oneko/skin-sheet-loaders.ts, an empty map, in
// that file's place. The `oneko-skins` item adds the sheets and the full map; this script keeps its
// file list in registry.json in step with lib/oneko/skin-sheets/.
//
// Coats use a handful of colors, so an exact indexed PNG at the smallest bit depth beats a generic
// encoder. A candidate is kept only if it decodes to the same RGBA bytes as the input, transparent
// pixels included; otherwise the sheet keeps its current bytes. Metadata chunks are dropped.

import { execFileSync } from "node:child_process";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { constants, crc32, deflateSync } from "node:zlib";
import sharp from "sharp";

const root = fileURLToPath(new URL("../", import.meta.url));
const CLASSIC = resolve(root, "lib/oneko/skin-classic.json");
const SHEET_DIR = resolve(root, "lib/oneko/skin-sheets");
const LOADERS = resolve(root, "lib/oneko/skin-sheet-loaders.ts");
const CLASSIC_LOADERS = resolve(root, "registry/oneko/skin-sheet-loaders.ts");
const REGISTRY = resolve(root, "registry.json");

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

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** Source of lib/oneko/skin-sheet-loaders.ts for the given non-classic coats. */
export function loaderModule(ids) {
  if (!ids.length)
    return `// Generated by scripts/skin-sheets.mjs. Only classic is installed: add the oneko-skins registry
// item for the other coats, which replaces this file with one loader per coat.
export const SKIN_SHEET_LOADERS = {};
`;
  const key = (id) => (/^[a-z_$][\w$]*$/i.test(id) ? id : JSON.stringify(id));
  const entries = ids.map((id) => `  ${key(id)}: () => import("./skin-sheets/${id}.json"),\n`);
  return `// Generated by scripts/skin-sheets.mjs. One import() per coat, so each loads as its own chunk.
export const SKIN_SHEET_LOADERS = {\n${entries.join("")}};
`;
}

/** registry.json file entries for the oneko-skins item. */
export function skinRegistryFiles(ids) {
  return [
    "lib/oneko/skin-sheet-loaders.ts",
    ...ids.map((id) => `lib/oneko/skin-sheets/${id}.json`),
  ].map((path) => ({ path, type: "registry:lib", target: path }));
}

/** Re-encode the given sheets (id -> PNG bytes, classic included) and write every bundled file. */
export async function writeSkinSheets(sheets) {
  if (!sheets.classic) throw new Error("The classic sheet is required");
  const encoded = {};
  for (const [id, png] of Object.entries(sheets)) encoded[id] = toDataURL(await optimizeSheet(png));
  const ids = Object.keys(encoded)
    .filter((id) => id !== "classic")
    .sort();
  await writeFile(CLASSIC, `${JSON.stringify({ classic: encoded.classic }, null, 2)}\n`);
  await rm(SHEET_DIR, { recursive: true, force: true });
  await mkdir(SHEET_DIR);
  for (const id of ids)
    await writeFile(resolve(SHEET_DIR, `${id}.json`), `${JSON.stringify(encoded[id])}\n`);
  await writeFile(LOADERS, loaderModule(ids));
  await mkdir(resolve(CLASSIC_LOADERS, ".."), { recursive: true });
  await writeFile(CLASSIC_LOADERS, loaderModule([]));

  const manifest = JSON.parse(await readFile(REGISTRY, "utf8"));
  const skinsItem = manifest.items.find((item) => item.name === "oneko-skins");
  if (!skinsItem) throw new Error("registry.json is missing the oneko-skins item");
  skinsItem.files = skinRegistryFiles(ids);
  await writeFile(REGISTRY, `${JSON.stringify(manifest, null, 2)}\n`);
  execFileSync(resolve(root, "node_modules/.bin/oxfmt"), [REGISTRY]);
  return encoded;
}

/** Every bundled sheet as PNG bytes, classic first. */
export async function readSkinSheets() {
  const sheets = { classic: JSON.parse(await readFile(CLASSIC, "utf8")).classic };
  for (const file of (await readdir(SHEET_DIR)).filter((name) => name.endsWith(".json")).sort())
    sheets[file.slice(0, -5)] = JSON.parse(await readFile(resolve(SHEET_DIR, file), "utf8"));
  return Object.fromEntries(
    Object.entries(sheets).map(([id, source]) => [id, fromDataURL(source)]),
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const sheets = await readSkinSheets();
  const before = Object.values(sheets).reduce((sum, png) => sum + png.length, 0);
  const after = Object.values(await writeSkinSheets(sheets)).reduce(
    (sum, source) => sum + fromDataURL(source).length,
    0,
  );
  console.log(`Wrote ${Object.keys(sheets).length} skin sheets: ${before} -> ${after} PNG bytes`);
}
