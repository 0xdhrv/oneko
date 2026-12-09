import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { startAnimationLoop } from "./animation-loop";
import type { CatAnimationDeps } from "./animation/deps";
import { refreshGridIfNeeded } from "./animation/grid";
import { OBSTACLE_INTERVAL } from "./constants";
import { createInitialCatState } from "./initial-state";
import { invalidateObstacleScan, retainObstacleScan, sharedObstacles } from "./obstacle-scan";
import { DEFAULT_ONEKO_PLAYGROUND_STATE } from "./playground-defaults";

const box = (left: number, top: number) => ({
  left,
  top,
  right: left + 100,
  bottom: top + 40,
  width: 100,
  height: 40,
});

beforeEach(() => {
  vi.useFakeTimers();
  invalidateObstacleScan();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function stubPage() {
  const nodes = [
    { closest: () => null, getBoundingClientRect: () => box(40, 40) },
    // Inside the second cat's favorite spot.
    { closest: () => null, getBoundingClientRect: () => box(300, 300) },
  ];
  const querySelectorAll = vi.fn(() => nodes);
  vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false, querySelectorAll }));
  vi.stubGlobal("window", { innerWidth: 800, innerHeight: 600 });
  return querySelectorAll;
}

function startCats(count: number) {
  return Array.from({ length: count }, () => {
    const deps = {
      stateRef: {
        current: createInitialCatState(DEFAULT_ONEKO_PLAYGROUND_STATE),
      },
    } as unknown as CatAnimationDeps;
    const stop = startAnimationLoop(deps.stateRef, () => {
      deps.stateRef.current.frameCount += 1;
      refreshGridIfNeeded(deps);
    });
    return { s: deps.stateRef.current, stop };
  });
}

it("measures the page once per refresh window for the whole pack", () => {
  const querySelectorAll = stubPage();
  const cats = startCats(3);
  cats[1].s.zoneState.favorites = [
    {
      id: "bed",
      type: "attract",
      rect: { left: 290, top: 290, right: 410, bottom: 350 },
    },
  ];
  cats[1].s.zoneState.blocked = [{ left: 600, top: 0, right: 700, bottom: 100 }];
  vi.advanceTimersByTime(100);
  expect(querySelectorAll).toHaveBeenCalledOnce();
  // Each cat still applies its own favorite spots and keep-out zones.
  expect(cats[0].s.obstacleRects).toHaveLength(2);
  expect(cats[1].s.obstacleRects).toEqual([
    { left: 40, top: 40, right: 140, bottom: 80 },
    { left: 600, top: 0, right: 700, bottom: 100 },
  ]);
  expect(cats[2].s.obstacleRects).toHaveLength(2);

  vi.advanceTimersByTime((OBSTACLE_INTERVAL - 1) * 100);
  expect(querySelectorAll).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(100);
  expect(querySelectorAll).toHaveBeenCalledTimes(2);

  // A cat that refreshes early (its zones changed) reuses the shared scan.
  cats[2].s.lastObstacleRefresh = -OBSTACLE_INTERVAL;
  vi.advanceTimersByTime(100);
  expect(querySelectorAll).toHaveBeenCalledTimes(2);

  // Scrolling invalidates the scan: the next refresh measures again, once.
  invalidateObstacleScan();
  for (const cat of cats) cat.s.lastObstacleRefresh = -OBSTACLE_INTERVAL;
  vi.advanceTimersByTime(100);
  expect(querySelectorAll).toHaveBeenCalledTimes(3);
  for (const cat of cats) cat.stop();
});

class FakeObserver {
  static made: FakeObserver[] = [];
  observed = new Set<unknown>();
  observe = vi.fn((target: unknown) => this.observed.add(target));
  unobserve = vi.fn((target: unknown) => this.observed.delete(target));
  disconnect = vi.fn(() => this.observed.clear());
  constructor(public callback: (entries: unknown[]) => void) {
    FakeObserver.made.push(this);
  }
}

function candidate(left: number) {
  return {
    nodeType: 1,
    matches: () => true,
    querySelectorAll: () => [],
    closest: () => null,
    getBoundingClientRect: vi.fn(() => box(left, 40)),
  };
}

it("measures only candidates the IntersectionObserver reports near the viewport", () => {
  const onScreen = candidate(40);
  const offScreen = candidate(5000);
  const querySelectorAll = vi.fn(() => [onScreen, offScreen]);
  vi.stubGlobal("document", { querySelectorAll });
  vi.stubGlobal("window", { innerWidth: 800, innerHeight: 600 });
  FakeObserver.made = [];
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  vi.stubGlobal("MutationObserver", FakeObserver);
  const release = retainObstacleScan();
  const releaseSecond = retainObstacleScan();
  const [intersections, mutations] = FakeObserver.made;
  expect(intersections.observed).toEqual(new Set([onScreen, offScreen]));
  expect(mutations.observe).toHaveBeenCalledWith(
    document,
    expect.objectContaining({ childList: true, subtree: true }),
  );

  // No report yet: measure the whole page rather than miss obstacles.
  expect(sharedObstacles(0).rects).toHaveLength(1);
  expect(offScreen.getBoundingClientRect).toHaveBeenCalledOnce();

  intersections.callback([
    { target: onScreen, isIntersecting: true },
    { target: offScreen, isIntersecting: false },
  ]);
  invalidateObstacleScan();
  expect(sharedObstacles(1).rects).toEqual([{ left: 40, top: 40, right: 140, bottom: 80 }]);
  expect(offScreen.getBoundingClientRect).toHaveBeenCalledOnce();
  expect(querySelectorAll).toHaveBeenCalledTimes(2);

  // Nodes added later are observed; removed ones are forgotten.
  const added = candidate(200);
  mutations.callback([{ type: "childList", addedNodes: [added], removedNodes: [onScreen] }]);
  expect(intersections.observed.has(added)).toBe(true);
  expect(intersections.observed.has(onScreen)).toBe(false);
  intersections.callback([{ target: added, isIntersecting: true }]);
  invalidateObstacleScan();
  expect(sharedObstacles(2).rects).toEqual([{ left: 200, top: 40, right: 300, bottom: 80 }]);

  release();
  release();
  expect(intersections.disconnect).not.toHaveBeenCalled();
  releaseSecond();
  expect(intersections.disconnect).toHaveBeenCalledOnce();
  expect(mutations.disconnect).toHaveBeenCalledOnce();

  // Without IntersectionObserver (jsdom, old browsers) every match is measured, as before.
  vi.stubGlobal("IntersectionObserver", undefined);
  const releaseFallback = retainObstacleScan();
  invalidateObstacleScan();
  expect(sharedObstacles(3).rects).toHaveLength(1);
  expect(offScreen.getBoundingClientRect).toHaveBeenCalledTimes(2);
  releaseFallback();
});

it("brings every grid up to the newest scan when cats joined at different times", () => {
  const querySelectorAll = stubPage();
  const [early] = startCats(1);
  vi.advanceTimersByTime(1500);
  const [late] = startCats(1);
  vi.advanceTimersByTime(100);
  expect(querySelectorAll).toHaveBeenCalledOnce();
  expect(late.s.obstacleVersion).toBe(early.s.obstacleVersion);
  vi.advanceTimersByTime(1500);
  expect(querySelectorAll).toHaveBeenCalledTimes(2);
  expect(late.s.obstacleVersion).toBe(early.s.obstacleVersion);
  early.stop();
  late.stop();
});
