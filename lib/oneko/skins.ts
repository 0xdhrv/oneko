import classicSheet from "./skin-classic.json";
import { SKIN_SHEET_LOADERS } from "./skin-sheet-loaders";
import { SKIN_CATALOG } from "./skin-catalog";

/** Classic plus every coat with a sheet loader in this installation. */
export type OnekoSkin = "classic" | keyof typeof SKIN_SHEET_LOADERS;

type AvailableSkin = Extract<(typeof SKIN_CATALOG)[number], { id: OnekoSkin }>;
type SheetLoader = () => Promise<{ default: string }>;

const loaders: Partial<Record<string, SheetLoader>> = SKIN_SHEET_LOADERS;
const installed = new Set<string>(["classic", ...Object.keys(loaders)]);

/** Only expose coats included in this installation. See docs/oneko-skins.md for credits. */
export const ONEKO_SKINS = SKIN_CATALOG.filter((entry): entry is AvailableSkin =>
  isOnekoSkin(entry.id),
);

export function isOnekoSkin(value: unknown): value is OnekoSkin {
  return typeof value === "string" && installed.has(value);
}

// The classic coat ships inline; every other sheet is its own chunk, fetched on first use.
const loaded = new Map<string, string>([["classic", classicSheet.classic]]);
const pending = new Map<string, Promise<string>>();

/** Sprite sheet for a skin if it is ready, otherwise undefined. Unknown IDs use classic. */
export function getSkinSource(skin: OnekoSkin = "classic"): string | undefined {
  return loaded.get(isOnekoSkin(skin) ? skin : "classic");
}

/** Resolve a skin's sprite sheet, loading only that coat's sheet when needed. */
export async function loadSkinSource(skin: OnekoSkin = "classic"): Promise<string> {
  const id = isOnekoSkin(skin) ? skin : "classic";
  const ready = loaded.get(id);
  if (ready) return ready;
  const load = loaders[id];
  if (!load) return classicSheet.classic;
  let request = pending.get(id);
  if (!request) {
    request = load().then(
      ({ default: source }) => {
        loaded.set(id, source);
        return source;
      },
      (error: unknown) => {
        // Let the next request try again after a failed chunk load.
        pending.delete(id);
        throw error;
      },
    );
    pending.set(id, request);
  }
  return request;
}
