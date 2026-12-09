import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ONEKO_DEFAULTS } from "./defaults";
import { createInitialCatState } from "./initial-state";
import { startCatAnimation } from "./start-cat-animation";
import { packSize } from "./pack";
import { mountLaserCursor } from "./laser-cursor-dom";
import type { CatActivityState } from "./types";

vi.mock("./zone-runtime", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./zone-runtime")>()),
  refreshZones: vi.fn(),
}));
vi.mock("./animation/frame", () => ({ createFrameLoop: () => vi.fn() }));
const play = vi.hoisted(() => ({
  upkeep: () => {},
  tickGrab: () => false,
  tickErrand: () => {},
  dispose: () => {},
}));
vi.mock("./animation/play", () => ({ createPlay: () => play, restoreKnocked: vi.fn() }));
vi.mock("./debug-controls/index", () => ({
  createDebugControls: () => document.createElement("div"),
}));
vi.mock("./dom", () => ({
  createCatElement: () => document.createElement("div"),
  createBubble: () => ({
    wrapper: document.createElement("div"),
    textEl: document.createElement("div"),
    tailWrap: document.createElement("div"),
  }),
}));

type FakeElement = {
  parentNode: FakeElement | null;
  children: FakeElement[];
  style: {
    cssText: string;
    transform: string;
    setProperty: (key: string, value: string, priority?: string) => void;
    getPropertyValue: (key: string) => string;
    getPropertyPriority: (key: string) => string;
    removeProperty: (key: string) => void;
  };
  setAttribute: ReturnType<typeof vi.fn>;
  appendChild: (child: FakeElement) => void;
  insertBefore: (child: FakeElement, before: FakeElement | null) => void;
  removeChild: (child: FakeElement) => void;
};

function element(): FakeElement {
  const properties = new Map<string, { value: string; priority: string }>();
  return {
    parentNode: null as FakeElement | null,
    children: [],
    style: {
      cssText: "",
      transform: "",
      setProperty: (key: string, value: string, priority = "") =>
        properties.set(key, { value, priority }),
      getPropertyValue: (key: string) => properties.get(key)?.value ?? "",
      getPropertyPriority: (key: string) => properties.get(key)?.priority ?? "",
      removeProperty: (key: string) => properties.delete(key),
    },
    setAttribute: vi.fn(),
    appendChild(child: FakeElement) {
      this.insertBefore(child, null);
    },
    insertBefore(child: FakeElement, before: FakeElement | null) {
      child.parentNode = this;
      const index = before ? this.children.indexOf(before) : -1;
      this.children.splice(index === -1 ? this.children.length : index, 0, child);
    },
    removeChild(child: FakeElement) {
      child.parentNode = null;
      this.children.splice(this.children.indexOf(child), 1);
    },
  };
}

const storage = { getItem: vi.fn(), setItem: vi.fn() };
let created: FakeElement[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  created = [];
  vi.stubGlobal(
    "document",
    Object.assign(new EventTarget(), {
      body: element(),
      hidden: false,
      createElement: () => {
        const made = element();
        created.push(made);
        return made;
      },
      createElementNS: () => element(),
    }),
  );
  vi.stubGlobal(
    "window",
    Object.assign(new EventTarget(), {
      innerWidth: 500,
      innerHeight: 500,
      localStorage: storage,
      requestAnimationFrame: vi.fn(() => 1),
      cancelAnimationFrame: vi.fn(),
    }),
  );
  storage.getItem.mockReturnValue(null);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function options(persistPosition = true) {
  return {
    stateRef: { current: createInitialCatState(ONEKO_DEFAULTS) },
    elRef: { current: null as HTMLDivElement | null },
    lastStateRef: { current: "idle" as CatActivityState },
    onStateChangeRef: { current: undefined },
    persistPosition,
    storageKey: "test-cat",
    zIndex: 10,
  };
}

it("saves current position on hidden/pagehide/unmount and removes listeners and DOM refs", () => {
  const dispose = vi.spyOn(play, "dispose");
  const opts = options();
  const stop = startCatAnimation(opts);
  expect(packSize()).toBe(1);
  const body = (document as unknown as { body: FakeElement }).body;
  const onPage = created.filter((made) => made.parentNode === body);
  opts.stateRef.current.nekoPosX = 230;
  document.dispatchEvent(new Event("visibilitychange"));
  expect(storage.setItem).not.toHaveBeenCalled();
  Object.assign(document, { hidden: true });
  document.dispatchEvent(new Event("visibilitychange"));
  expect(storage.setItem).toHaveBeenCalledTimes(1);
  window.dispatchEvent(new Event("pagehide"));
  expect(storage.setItem).toHaveBeenCalledTimes(2);
  opts.stateRef.current.bubbleVisible = true;
  opts.stateRef.current.bubbleTimer = 20;
  stop();
  expect(storage.setItem).toHaveBeenCalledTimes(3);
  expect(JSON.parse(storage.setItem.mock.calls[2][1])).toEqual({
    version: 1,
    x: 230,
    y: opts.stateRef.current.nekoPosY,
  });
  expect(opts.elRef.current).toBeNull();
  expect(dispose).toHaveBeenCalledOnce();
  expect(packSize()).toBe(0);
  // Everything the cat added to the page is gone; children of removed nodes may keep their parent.
  expect(onPage.length).toBeGreaterThan(0);
  expect(onPage.filter((made) => made.parentNode !== null)).toEqual([]);
  expect(opts.stateRef.current.bubbleVisible).toBe(false);
  expect(opts.stateRef.current.bubbleTimer).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
  document.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new Event("pagehide"));
  expect(storage.setItem).toHaveBeenCalledTimes(3);
});

it("disconnects the shared page observers when the last cat stops", () => {
  const made: FakeObserver[] = [];
  class FakeObserver {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
    constructor() {
      made.push(this);
    }
  }
  for (const name of ["IntersectionObserver", "MutationObserver", "ResizeObserver"])
    vi.stubGlobal(name, FakeObserver);
  Object.assign(document, { querySelectorAll: () => [] });
  const first = startCatAnimation(options(false));
  const second = startCatAnimation(options(false));
  // Obstacles: intersections and added nodes. Zones: page mutations and zone resizes.
  expect(made).toHaveLength(4);
  first();
  expect(made.filter((observer) => observer.disconnect.mock.calls.length)).toEqual([]);
  second();
  expect(made.every((observer) => observer.disconnect.mock.calls.length === 1)).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

it("does not access storage when persistence is disabled, including teardown", () => {
  const stop = startCatAnimation(options(false));
  Object.assign(document, { hidden: true });
  document.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new Event("pagehide"));
  stop();
  expect(storage.getItem).not.toHaveBeenCalled();
  expect(storage.setItem).not.toHaveBeenCalled();
});

it("starts remounted bubble DOM with matching transient state", () => {
  const opts = options(false);
  opts.stateRef.current.bubbleVisible = true;
  opts.stateRef.current.bubbleTimer = 90;
  const stop = startCatAnimation(opts);
  expect(opts.stateRef.current.bubbleVisible).toBe(false);
  expect(opts.stateRef.current.bubbleTimer).toBe(0);
  stop();
});

it("restores the host cursor value and priority after laser cleanup", () => {
  document.body.style.setProperty("cursor", "crosshair", "important");
  const stop = mountLaserCursor(10);
  expect(document.body.style.getPropertyValue("cursor")).toBe("none");
  stop();
  expect(document.body.style.getPropertyValue("cursor")).toBe("crosshair");
  expect(document.body.style.getPropertyPriority("cursor")).toBe("important");
  expect(window.cancelAnimationFrame).toHaveBeenCalledWith(1);
});

const KONAMI = [
  "ArrowUp",
  "ArrowUp",
  "ArrowDown",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowLeft",
  "ArrowRight",
  "KeyB",
  "KeyA",
];

function enterKonami() {
  for (const code of KONAMI) document.dispatchEvent(Object.assign(new Event("keydown"), { code }));
}

const display = (node: FakeElement) => (node.style as { display?: string }).display;

async function settleDebugImport() {
  await vi.dynamicImportSettled();
  await new Promise((resolve) => setTimeout(resolve));
}

it("adds no debug nodes until the Konami code loads the debug tools", async () => {
  vi.useRealTimers();
  const opts = options(false);
  const stop = startCatAnimation(opts);
  const body = (document as unknown as { body: FakeElement }).body;
  const [cat, bubble] = body.children;
  expect(body.children).toHaveLength(2);

  enterKonami();
  expect(opts.stateRef.current.debugMode).toBe(true);
  await settleDebugImport();
  // Overlay and panel go in ahead of the cat, as they did when created eagerly.
  expect(body.children).toHaveLength(4);
  expect(body.children.slice(2)).toEqual([cat, bubble]);
  const [svg, wrapper] = body.children;
  expect([display(svg), display(wrapper)]).toEqual(["block", "flex"]);

  enterKonami();
  expect(opts.stateRef.current.debugMode).toBe(false);
  expect([display(svg), display(wrapper)]).toEqual(["none", "none"]);

  stop();
  expect(body.children).toEqual([]);
});

it("does not attach debug tools that finish loading after teardown", async () => {
  vi.useRealTimers();
  const stop = startCatAnimation(options(false));
  const body = (document as unknown as { body: FakeElement }).body;
  enterKonami();
  stop();
  await settleDebugImport();
  expect(body.children).toEqual([]);
});
