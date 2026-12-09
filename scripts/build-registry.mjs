import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loaderModule } from "./skin-sheets.mjs";

const LOADERS_PATH = "lib/oneko/skin-sheet-loaders.ts";
const SHEETS_DIR = "lib/oneko/skin-sheets/";
const CLASSIC_DESCRIPTION =
  "Pixel cat for React with the classic coat, custom sprites, keep-out zones, favorite spots, adjustable bubbles, and optional sounds that are off by default.";
const CLASSIC_DOCS =
  'Classic-only installation of Oneko. Supports skin="classic" and custom spriteSrc; use the full oneko registry item for all 24 named skins. Includes the same animation, controls, zones, and public behavior as the full installation. Sound is off by default; to enable it, supply sound assets and set meow={true}.';

/**
 * shadcn builds the full item from registry.json's single canonical file list.
 * This post-step drops the per-coat sheets and empties their loader map: every other
 * runtime source file remains byte-for-byte identical. The catalog filters against the loaders.
 */
export function deriveClassicItem(full) {
  if (!full.files.some((file) => file.path === LOADERS_PATH))
    throw new Error(`Registry is missing ${LOADERS_PATH}`);
  return {
    ...full,
    name: "oneko-classic",
    title: "Oneko Classic",
    description: CLASSIC_DESCRIPTION,
    docs: CLASSIC_DOCS,
    files: full.files
      .filter((file) => !file.path.startsWith(SHEETS_DIR))
      .map((file) =>
        file.path === LOADERS_PATH ? { ...file, content: loaderModule([]) } : { ...file },
      ),
  };
}

export function buildClassicRegistry(root = process.cwd()) {
  const manifest = JSON.parse(readFileSync(resolve(root, "registry.json"), "utf8"));
  const fullManifestItem = manifest.items.find((item) => item.name === "oneko");
  if (!fullManifestItem) throw new Error("registry.json is missing the full oneko item");
  const full = JSON.parse(readFileSync(resolve(root, "public/r/oneko.json"), "utf8"));
  const classic = deriveClassicItem(full);
  writeFileSync(
    resolve(root, "public/r/oneko-classic.json"),
    `${JSON.stringify(classic, null, 2)}\n`,
  );

  // Index descriptors share the canonical file list; only the generated item carries content.
  const classicManifestItem = {
    ...fullManifestItem,
    name: classic.name,
    title: classic.title,
    description: classic.description,
    docs: classic.docs,
  };
  const index = {
    ...manifest,
    items: [...manifest.items, classicManifestItem],
  };
  writeFileSync(resolve(root, "public/r/registry.json"), `${JSON.stringify(index, null, 2)}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildClassicRegistry();
}
