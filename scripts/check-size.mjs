import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = fileURLToPath(new URL("../", import.meta.url));

/**
 * Byte ceilings for what visitors and installs download. Run after `build:vanilla` and
 * `registry:build`. Raise a limit only on purpose, in the same change that needs it.
 */
const BUDGETS = {
  "public/oneko.js (gzip)": 36_000,
  "largest public/oneko/*.js chunk (gzip)": 8_000,
  "public/r/oneko.json": 250_000,
  "public/r/oneko-skins.json": 140_000,
};

const gzip = (path) =>
  gzipSync(readFileSync(resolve(root, path)), { level: 9 }).length;
const raw = (path) => readFileSync(resolve(root, path)).length;

const chunks = readdirSync(resolve(root, "public/oneko")).map((name) => ({
  name,
  size: gzip(`public/oneko/${name}`),
}));
const largest = chunks.toSorted((a, b) => b.size - a.size)[0];

const measured = {
  "public/oneko.js (gzip)": gzip("public/oneko.js"),
  "largest public/oneko/*.js chunk (gzip)": largest?.size ?? 0,
  "public/r/oneko.json": raw("public/r/oneko.json"),
  "public/r/oneko-skins.json": raw("public/r/oneko-skins.json"),
};

let over = false;
for (const [label, limit] of Object.entries(BUDGETS)) {
  const size = measured[label];
  const ok = size <= limit;
  over ||= !ok;
  const note =
    label.startsWith("largest") && largest ? ` (${largest.name})` : "";
  console.log(
    `${ok ? "ok  " : "OVER"} ${label}: ${size} / ${limit} bytes${note}`,
  );
}
if (over) {
  console.error(
    "\nA size budget was exceeded. Shrink the change, or raise the limit in scripts/check-size.mjs on purpose.",
  );
  process.exit(1);
}
