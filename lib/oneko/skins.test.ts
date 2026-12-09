import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { defaultSpriteSets, TILE } from "./constants";
import { getBundledSkinSource } from "../bundled-skins";
import { getSkinSource, isOnekoSkin, loadSkinSource, ONEKO_SKINS, type OnekoSkin } from "./skins";
import classicSheet from "./skin-classic.json";
import { SKIN_SHEET_LOADERS } from "./skin-sheet-loaders";
import { SKIN_CATALOG } from "./skin-catalog";
import { loaderModule, optimizeSheet } from "../../scripts/skin-sheets.mjs";

const sheetFiles = readdirSync("lib/oneko/skin-sheets").map((file) => file.replace(/\.json$/, ""));

describe("bundled cat skins", () => {
  it("exposes exactly the bundled sheet IDs, without duplicate or missing catalog entries", () => {
    expect(ONEKO_SKINS.map(({ id }) => id).sort()).toEqual(["classic", ...sheetFiles].sort());
    expect(new Set(SKIN_CATALOG.map(({ id }) => id)).size).toBe(SKIN_CATALOG.length);
  });
  it.each(ONEKO_SKINS)(
    "$name contains every animation frame at the original pixel size",
    async ({ id }) => {
      const data = Buffer.from(getBundledSkinSource(id).split(",")[1], "base64");
      const metadata = await sharp(data).metadata();
      expect([metadata.width, metadata.height]).toEqual([256, 128]);
      expect(metadata.hasAlpha).toBe(true);
      for (const frames of Object.values(defaultSpriteSets)) {
        for (const [x, y] of frames) {
          const { data: pixels } = await sharp(data)
            .extract({
              left: -x * TILE,
              top: -y * TILE,
              width: TILE,
              height: TILE,
            })
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });
          expect(pixels.some((value, index) => index % 4 === 3 && value > 0)).toBe(true);
        }
      }
    },
  );
  it.each(ONEKO_SKINS)("$name is stored as its smallest lossless PNG", async ({ id }) => {
    const png = Buffer.from(getBundledSkinSource(id).split(",")[1], "base64");
    expect((await optimizeSheet(png)).equals(png), "Run node scripts/skin-sheets.mjs").toBe(true);
  });
  it("falls back to the classic cat for unknown skin IDs", async () => {
    expect(isOnekoSkin("__proto__")).toBe(false);
    expect(getSkinSource("unknown" as OnekoSkin)).toBe(classicSheet.classic);
    expect(await loadSkinSource("unknown" as OnekoSkin)).toBe(classicSheet.classic);
  });
  it("generates one loader per bundled sheet file", () => {
    expect(Object.keys(SKIN_SHEET_LOADERS).sort()).toEqual(sheetFiles.sort());
    expect(readFileSync("lib/oneko/skin-sheet-loaders.ts", "utf8")).toBe(
      loaderModule(sheetFiles.sort()),
    );
  });
  it("has classic ready immediately and loads only the requested coat", async () => {
    expect(getSkinSource("classic")).toBe(classicSheet.classic);
    expect(getSkinSource("calico")).toBeUndefined();
    const [first, second] = await Promise.all([loadSkinSource("calico"), loadSkinSource("calico")]);
    expect(first).toBe(getBundledSkinSource("calico"));
    expect(second).toBe(first);
    expect(getSkinSource("calico")).toBe(first);
    expect(getSkinSource("tora")).toBeUndefined();
  });
  it("retries a coat whose chunk failed to load", async () => {
    vi.resetModules();
    let attempts = 0;
    vi.doMock("./skin-sheet-loaders", () => ({
      SKIN_SHEET_LOADERS: {
        calico: async () => {
          if (attempts++ === 0) throw new Error("offline");
          return { default: "data:image/png;base64,calico" };
        },
      },
    }));
    try {
      const skins = await import("./skins");
      await expect(skins.loadSkinSource("calico")).rejects.toThrow("offline");
      expect(skins.getSkinSource("calico")).toBeUndefined();
      await expect(skins.loadSkinSource("calico")).resolves.toBe("data:image/png;base64,calico");
      expect(attempts).toBe(2);
    } finally {
      vi.doUnmock("./skin-sheet-loaders");
      vi.resetModules();
    }
  });
});
