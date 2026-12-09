import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fire, installFakeDom, type FakeDom, type FakeElement } from "@/lib/test-support/fake-dom";
import { TILE } from "./constants";
import { setCatsHidden } from "./pack";
import { createOneko, type OnekoInstance } from "./vanilla";

let dom: FakeDom;
let cats: OnekoInstance[] = [];

beforeEach(() => {
  dom = installFakeDom({ width: 800, height: 600 });
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0.5);
});
afterEach(() => {
  for (const cat of cats) cat.destroy();
  cats = [];
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const mount = (...args: Parameters<typeof createOneko>) => {
  const cat = createOneko(...args);
  cats.push(cat);
  return cat;
};
const catEl = () => dom.document.querySelector("[data-oneko-cat]");
const calm = {
  persistPosition: false,
  seasonal: false,
  freerunChance: 0,
  bubbleEnabled: false,
};

describe("createOneko", () => {
  it("mounts a painted cat that chases the pointer", () => {
    const onStateChange = vi.fn();
    mount({ ...calm, initialPos: { x: 100, y: 100 }, onStateChange });
    const el = catEl()!;
    expect(el).not.toBeNull();
    expect(el.parentNode).toBe(dom.document.body);
    expect(el.style.backgroundImage).toMatch(/^url\("data:image\//);
    expect(el.style.transform).toBe("scale(1) rotate(0deg)");
    expect(el.style.opacity).toBe("1");
    expect(el.style.left).toBe(`${100 - TILE / 2}px`);

    fire(dom.document, "mousemove", { clientX: 600, clientY: 400 });
    vi.advanceTimersByTime(1000);
    expect(Number.parseFloat(el.style.left as string)).toBeGreaterThan(100);
    expect(onStateChange).toHaveBeenCalledWith("moving");
  });

  it("repaints in place for visual options and restarts for engine options", () => {
    const cat = mount({ ...calm });
    const first = catEl()!;
    cat.update({ scale: 2, opacity: 0.5, hueRotate: 90 });
    expect(catEl()).toBe(first);
    expect(first.style.transform).toBe("scale(2) rotate(0deg)");
    expect(first.style.opacity).toBe("0.5");
    expect(first.style.filter).toBe("hue-rotate(90deg)");

    cat.update({ zIndex: 5 });
    const second = catEl()!;
    expect(second).not.toBe(first);
    expect(first.isConnected).toBe(false);
    expect(second.style.zIndex).toBe("5");
    expect(dom.document.querySelectorAll("[data-oneko-cat]")).toHaveLength(1);
  });

  it("returns an option to its base value when updated with undefined", () => {
    const cat = mount({ ...calm, scale: 2 }, { scale: 3 });
    expect(catEl()!.style.transform).toBe("scale(2) rotate(0deg)");
    cat.update({ scale: undefined });
    expect(catEl()!.style.transform).toBe("scale(3) rotate(0deg)");
  });

  it("swaps the cursor for a laser dot while the laser toy is on", () => {
    const cat = mount({ ...calm, laserPointer: true });
    expect(dom.document.body.style.getPropertyValue("cursor")).toBe("none");
    cat.update({ paused: true });
    expect(dom.document.body.style.getPropertyValue("cursor")).toBe("");
    cat.update({ paused: false });
    expect(dom.document.body.style.getPropertyValue("cursor")).toBe("none");
    cat.destroy();
    expect(dom.document.body.style.getPropertyValue("cursor")).toBe("");
  });

  it("speaks through the controls API", () => {
    const cat = mount({ ...calm });
    cat.say("hello there");
    vi.advanceTimersByTime(200);
    expect(dom.document.body.descendants().some((el) => el.textContent === "hello there")).toBe(
      true,
    );
  });

  it("removes everything and saves the position on destroy", () => {
    const cat = mount({
      persistPosition: true,
      storageKey: "my-cat",
      initialPos: { x: 250, y: 200 },
    });
    expect(dom.document.body.children.length).toBeGreaterThan(0);
    cat.destroy();
    expect(dom.document.body.children).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
    expect(JSON.parse(dom.window.localStorage.getItem("my-cat")!)).toEqual({
      version: 1,
      x: 250,
      y: 200,
    });
    cat.update({ scale: 4 });
    cat.destroy();
    expect(dom.document.body.children).toEqual([]);
  });

  it("starts where the visitor last left it", () => {
    dom.window.localStorage.setItem("oneko", JSON.stringify({ version: 1, x: 321, y: 222 }));
    mount({ seasonal: false });
    expect(catEl()!.style.left).toBe(`${321 - TILE / 2}px`);
  });
});

describe("reduced motion", () => {
  it("hides the cat by default and shows it when the preference changes", () => {
    dom.window.reducedMotion = true;
    mount({ ...calm });
    expect(dom.document.body.children).toEqual([]);
    dom.window.reducedMotion = false;
    fire(dom.window.matchMedia("(prefers-reduced-motion: reduce)"), "change");
    expect(catEl()).not.toBeNull();
  });

  it("shows a still, sleeping cat when asked to rest", () => {
    dom.window.reducedMotion = true;
    const cat = mount({
      ...calm,
      reducedMotion: "rest",
      initialPos: { x: 200, y: 150 },
    });
    expect(catEl()).toBeNull();
    const [resting] = dom.document.body.children as FakeElement[];
    expect(resting.style).toMatchObject({
      left: `${200 - TILE / 2}px`,
      top: `${150 - TILE / 2}px`,
      backgroundPosition: `-${2 * TILE}px 0`,
      transform: "scale(1) rotate(0deg)",
    });
    expect(resting.style.backgroundImage).toMatch(/^url\(/);
    cat.destroy();
    expect(dom.document.body.children).toEqual([]);
  });
});

describe("hidden by the visitor", () => {
  it("leaves the page while cats are hidden and comes back when shown", () => {
    mount({ ...calm });
    expect(catEl()).not.toBeNull();
    setCatsHidden(true);
    expect(catEl()).toBeNull();
    setCatsHidden(false);
    expect(catEl()).not.toBeNull();
  });
});
