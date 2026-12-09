import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import classicSheet from "./oneko/skin-classic.json";
import { isOnekoSkin, type OnekoSkin } from "./oneko/skins";

/** A coat's sheet as a data URL, read synchronously from the repository for tests. */
export function getBundledSkinSource(skin: OnekoSkin = "classic"): string {
  if (!isOnekoSkin(skin) || skin === "classic") return classicSheet.classic;
  return JSON.parse(readFileSync(resolve("lib/oneko/skin-sheets", `${skin}.json`), "utf8"));
}
