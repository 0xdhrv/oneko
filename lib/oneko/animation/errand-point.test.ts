import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeDom, type FakeDom, type FakeRect } from "@/lib/test-support/fake-dom";
import { TILE } from "../constants";
import { ONEKO_DEFAULTS } from "../defaults";
import { createInitialCatState } from "../initial-state";
import type { Treat } from "../treats";
import { errandPoint } from "./errand-point";

let dom: FakeDom;
beforeEach(() => {
  dom = installFakeDom({ width: 800, height: 600 });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const cat = (scale = 1) =>
  createInitialCatState({
    ...ONEKO_DEFAULTS,
    scale,
    initialPos: { x: 120, y: 80 },
  });
const element = (rect: FakeRect) => dom.add("div", { rect }) as unknown as Element;
const half = TILE / 2;

describe("errandPoint", () => {
  it("keeps a sitting cat where it is", () => {
    expect(errandPoint(cat(), { kind: "sit" })).toEqual({ x: 120, y: 80 });
  });

  it("goes to a treat until it is eaten", () => {
    const treat = { x: 300, y: 200, eaten: false } as Treat;
    expect(errandPoint(cat(), { kind: "treat", treat, frames: 0 })).toEqual({
      x: 300,
      y: 200,
    });
    treat.eaten = true;
    expect(errandPoint(cat(), { kind: "treat", treat, frames: 0 })).toBeNull();
  });

  it("clamps a goTo point to where the cat can stand", () => {
    const goTo = (x: number, y: number) =>
      errandPoint(cat(), {
        kind: "goTo",
        target: { x, y },
        frames: 0,
        arrived: false,
      });
    expect(goTo(400, 300)).toEqual({ x: 400, y: 300 });
    expect(goTo(-100, 9999)).toEqual({ x: 16, y: 600 - 16 });
  });

  it("settles below an element, above it near the bottom, scaled with the cat", () => {
    const goTo = (target: Element, scale = 1) =>
      errandPoint(cat(scale), {
        kind: "goTo",
        target,
        frames: 0,
        arrived: false,
      });
    expect(goTo(element({ left: 100, top: 100, width: 200, height: 40 }))).toEqual({
      x: 200,
      y: 140 + half + 4,
    });
    expect(goTo(element({ left: 100, top: 100, width: 200, height: 40 }), 2)).toEqual({
      x: 200,
      y: 140 + TILE + 4,
    });
    expect(goTo(element({ left: 100, top: 550, width: 200, height: 40 }))).toEqual({
      x: 200,
      y: 550 - half - 4,
    });
  });

  it("sits inside a box, near its floor", () => {
    const el = element({ left: 400, top: 300, width: 80, height: 60 });
    expect(errandPoint(cat(), { kind: "box", el, frames: 0, arrived: false })).toEqual({
      x: 440,
      y: 360 - half - 2,
    });
    // A shallow box still keeps the cat's head inside the top edge.
    const tray = element({ left: 400, top: 300, width: 80, height: 10 });
    expect(errandPoint(cat(), { kind: "box", el: tray, frames: 0, arrived: false })).toEqual({
      x: 440,
      y: 300 + half,
    });
  });

  it("stands beside a knockable on the side it pushes from", () => {
    const el = element({ left: 400, top: 300, width: 40, height: 40 });
    const knock = (direction: 1 | -1) =>
      errandPoint(cat(), {
        kind: "knock",
        el,
        frames: 0,
        phase: "approach",
        direction,
      });
    expect(knock(1)).toEqual({ x: 400 - half * 0.75, y: 340 - half });
    expect(knock(-1)).toEqual({ x: 440 + half * 0.75, y: 340 - half });
  });

  it.each([
    ["detached", () => document.createElement("div"), { left: 10, top: 10, width: 10, height: 10 }],
    ["zero-sized", null, { left: 10, top: 10, width: 0, height: 10 }],
    ["above the viewport", null, { left: 10, top: -100, width: 10, height: 10 }],
    ["left of the viewport", null, { left: -100, top: 10, width: 10, height: 10 }],
    ["below the viewport", null, { left: 10, top: 700, width: 10, height: 10 }],
    ["right of the viewport", null, { left: 900, top: 10, width: 10, height: 10 }],
  ] as const)("gives up on an element that is %s", (_, make, rect) => {
    const el = (make ? make() : element(rect)) as unknown as Element & {
      rect: FakeRect;
    };
    el.rect = rect;
    expect(errandPoint(cat(), { kind: "box", el, frames: 0, arrived: false })).toBeNull();
    expect(
      errandPoint(cat(), {
        kind: "goTo",
        target: el,
        frames: 0,
        arrived: false,
      }),
    ).toBeNull();
  });
});
