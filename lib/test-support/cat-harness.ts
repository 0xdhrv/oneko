/**
 * Runs one cat's frame loop against the fake DOM: real elements from dom.ts, real play, a fixed
 * viewport. Test-only; not shipped.
 */
import { vi } from "vitest";
import { createFrameLoop } from "@/lib/oneko/animation/frame";
import type { CatAnimationDeps } from "@/lib/oneko/animation/deps";
import { createPlay } from "@/lib/oneko/animation/play";
import { ONEKO_DEFAULTS } from "@/lib/oneko/defaults";
import { createBubble, createCatElement } from "@/lib/oneko/dom";
import { createInitialCatState, type InitialCatStateOptions } from "@/lib/oneko/initial-state";
import { invalidateObstacleScan } from "@/lib/oneko/obstacle-scan";
import type { CatActivityState, CatLiveState } from "@/lib/oneko/types";
import { asDom, type FakeElement, installFakeDom } from "./fake-dom";

export type HarnessOptions = Partial<InitialCatStateOptions> & {
  viewport?: { width: number; height: number };
  /** Build play (grabs, errands, treats) into the loop. Default true. */
  play?: boolean;
};

export function createCatHarness({
  viewport = { width: 800, height: 600 },
  play: withPlay = true,
  ...options
}: HarnessOptions = {}) {
  const dom = installFakeDom(viewport);
  // The pack shares one obstacle scan per loop window; frames here never advance that clock.
  invalidateObstacleScan();
  // A calm, predictable cat: no freeruns, idle animations, bubbles, or errands unless asked.
  const random = vi.spyOn(Math, "random").mockReturnValue(0.5);
  const state = createInitialCatState({
    ...ONEKO_DEFAULTS,
    seasonal: false,
    freerunChance: 0,
    bubbleEnabled: false,
    initialPos: { x: 100, y: 100 },
    ...options,
  });
  const el = createCatElement(state, 10);
  const bubble = createBubble(10);
  const states: CatActivityState[] = [];
  const liveStateRef = { current: {} as CatLiveState };
  const deps: CatAnimationDeps = {
    stateRef: { current: state },
    el,
    bubbleEl: bubble.wrapper,
    bubbleTextEl: bubble.textEl,
    bubbleTail: bubble.tailWrap,
    lastStateRef: { current: "idle" },
    onStateChangeRef: { current: (next) => states.push(next) },
    liveStateRef,
  };
  dom.document.body.appendChild(el as unknown as FakeElement);
  dom.document.body.appendChild(bubble.wrapper as unknown as FakeElement);
  const play = withPlay ? createPlay(deps) : undefined;
  const frame = createFrameLoop(deps, play);

  return {
    ...dom,
    random,
    state,
    deps,
    play,
    frame,
    states,
    live: liveStateRef,
    catEl: el as unknown as FakeElement,
    bubbleText: () => deps.bubbleTextEl.textContent,
    /** Run `count` ticks, stopping early once `until` holds. Returns ticks run. */
    run(count: number, until?: () => boolean): number {
      for (let i = 0; i < count; i++) {
        if (until?.()) return i;
        frame();
      }
      return count;
    },
    pointTo(x: number, y: number) {
      state.mousePosX = x;
      state.mousePosY = y;
    },
    distanceTo(x: number, y: number) {
      return Math.hypot(state.nekoPosX - x, state.nekoPosY - y);
    },
    asDom,
  };
}

export type CatHarness = ReturnType<typeof createCatHarness>;
