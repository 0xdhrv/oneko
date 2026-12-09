import { expect, it } from "vitest";
import { defaultSpriteSets, TILE } from "./constants";
import { restingCatStyle } from "./resting-cat";

it("places the resting cat at its saved spot, centered on the point", () => {
  expect(restingCatStyle({ position: { x: 200, y: 150 }, scale: 1, zIndex: 7 })).toMatchObject({
    position: "fixed",
    left: `${200 - TILE / 2}px`,
    top: `${150 - TILE / 2}px`,
    right: "",
    bottom: "",
    width: `${TILE}px`,
    height: `${TILE}px`,
    pointerEvents: "none",
    zIndex: "7",
  });
});

it("tucks the cat into the bottom-right corner, inset by its scaled size", () => {
  const style = restingCatStyle({ position: null, scale: 1, zIndex: 1 });
  expect(style).toMatchObject({
    left: "",
    top: "",
    right: "16px",
    bottom: "16px",
  });
  // A larger cat sits further in, so its scaled box clears the corner.
  expect(restingCatStyle({ scale: 3, zIndex: 1 })).toMatchObject({
    right: `${(TILE * 3) / 2 + 16 - TILE / 2}px`,
    bottom: `${(TILE * 3) / 2 + 16 - TILE / 2}px`,
  });
});

it("shows the first sleeping frame of the sprite sheet", () => {
  const [x, y] = defaultSpriteSets.sleeping[0];
  const { backgroundPosition } = restingCatStyle({ scale: 1, zIndex: 1 });
  const [bx, by] = backgroundPosition.split(" ").map((value) => Number.parseFloat(value));
  expect(bx).toBe(x * TILE);
  expect(by).toBe(y * TILE);
});
