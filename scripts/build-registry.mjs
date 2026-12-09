import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const CLASSIC_DESCRIPTION =
  "Same installation as oneko: the classic coat, custom sprites, keep-out zones, favorite spots, adjustable bubbles, and optional sounds that are off by default. Kept so existing oneko-classic links keep working.";
const CLASSIC_DOCS =
  'Same files as the oneko item, which now ships only the classic coat. Supports skin="classic" and custom spriteSrc. For the other 23 coats, also add https://oneko.dhrv.pw/r/oneko-skins.json. Sound is off by default; to enable it, supply sound assets and set meow={true}.';

/**
 * oneko-classic predates the split into oneko and oneko-skins. The base oneko item now carries
 * only the classic coat, so oneko-classic is the same item under its old name and URL.
 */
export function deriveClassicItem(base) {
  return {
    ...base,
    name: "oneko-classic",
    title: "Oneko Classic",
    description: CLASSIC_DESCRIPTION,
    docs: CLASSIC_DOCS,
    files: base.files.map((file) => ({ ...file })),
  };
}

export function buildClassicRegistry(root = process.cwd()) {
  const manifest = JSON.parse(readFileSync(resolve(root, "registry.json"), "utf8"));
  const baseManifestItem = manifest.items.find((item) => item.name === "oneko");
  if (!baseManifestItem) throw new Error("registry.json is missing the oneko item");
  const base = JSON.parse(readFileSync(resolve(root, "public/r/oneko.json"), "utf8"));
  const classic = deriveClassicItem(base);
  writeFileSync(
    resolve(root, "public/r/oneko-classic.json"),
    `${JSON.stringify(classic, null, 2)}\n`,
  );

  // Index descriptors share the canonical file list; only the generated item carries content.
  const classicManifestItem = {
    ...baseManifestItem,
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
