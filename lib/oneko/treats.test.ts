import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { installFakeDom, type FakeDom, type FakeElement } from "@/lib/test-support/fake-dom";
import { clearTreats, dropTreat, eatTreat, nearestTreat } from "./treats";

let dom: FakeDom;
beforeEach(() => {
  dom = installFakeDom({ width: 400, height: 300 });
});
afterEach(() => {
  clearTreats();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const onFloor = () => dom.document.querySelectorAll("[data-oneko-treat]");

it("drops a pixel fish at a point, with a little bounce, above the page", () => {
  const treat = dropTreat(200, 150, 42);
  const el = treat.el as unknown as FakeElement;
  expect(treat).toMatchObject({ x: 200, y: 150, eaten: false });
  expect(onFloor()).toEqual([el]);
  expect(el.getAttribute("aria-hidden")).toBe("true");
  expect(el.innerHTML).toContain("<svg");
  expect(el.style).toMatchObject({
    position: "fixed",
    pointerEvents: "none",
    left: "191px",
    top: "143px",
    width: "18px",
    height: "14px",
    zIndex: "42",
  });
  expect(el.animations).toHaveLength(1);
  expect(el.animations[0].options).toMatchObject({ duration: 220 });
});

it("keeps treats fully on screen", () => {
  expect(dropTreat(-50, -50, 1)).toMatchObject({ x: 18, y: 14 });
  expect(dropTreat(5000, 5000, 1)).toMatchObject({ x: 400 - 18, y: 300 - 14 });
});

it("finds the closest uneaten treat, optionally skipping some", () => {
  expect(nearestTreat(0, 0)).toBeUndefined();
  const near = dropTreat(50, 50, 1);
  const far = dropTreat(300, 250, 1);
  expect(nearestTreat(40, 40)).toBe(near);
  expect(nearestTreat(290, 240)).toBe(far);
  expect(nearestTreat(40, 40, (treat) => treat === near)).toBe(far);
  expect(nearestTreat(40, 40, () => true)).toBeUndefined();
});

it("lets only the first cat eat a treat", () => {
  const treat = dropTreat(100, 100, 1);
  expect(eatTreat(treat)).toBe(true);
  expect(treat.eaten).toBe(true);
  expect(onFloor()).toEqual([]);
  expect(nearestTreat(100, 100)).toBeUndefined();
  expect(eatTreat(treat)).toBe(false);
});

it("keeps at most five treats, clearing the oldest first", () => {
  const treats = Array.from({ length: 7 }, (_, i) => dropTreat(20 + i * 40, 100, 1));
  expect(onFloor()).toHaveLength(5);
  expect(treats[0].eaten).toBe(true);
  expect(treats[1].eaten).toBe(true);
  expect(treats.slice(2).every((treat) => !treat.eaten)).toBe(true);
  clearTreats();
  expect(onFloor()).toEqual([]);
  expect(treats.every((treat) => treat.eaten)).toBe(true);
});
