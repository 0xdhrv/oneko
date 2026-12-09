import { mkdirSync, writeFileSync } from "node:fs";
import { readSkinSheets } from "./skin-sheets.mjs";

// The studio shows coats as plain images, so the page doesn't carry every sheet inline.
const sheets = await readSkinSheets();
mkdirSync("public/skins", { recursive: true });
for (const [id, png] of Object.entries(sheets)) writeFileSync(`public/skins/${id}.png`, png);
console.log(`Wrote ${Object.keys(sheets).length} sheets to public/skins`);
