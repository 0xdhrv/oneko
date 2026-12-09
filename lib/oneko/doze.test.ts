import { afterEach, expect, it, vi } from "vitest";
import { canDoze, DOZE_TICK_MS, startAnimationLoop, TICK_MS } from "./animation-loop";
import { updateBubble } from "./animation/bubbles";
import type { CatAnimationDeps } from "./animation/deps";
import { tickPrelude } from "./animation/frame/tick-prelude";
import { tickSounds } from "./animation/frame/tick-sounds";
import { updateIdleAnimation } from "./animation/idle";
import { createCatControls } from "./controls";
import { createInitialCatState } from "./initial-state";
import { DEFAULT_ONEKO_PLAYGROUND_STATE } from "./playground-defaults";
import type { CatActivityState } from "./types";

const STEP = DOZE_TICK_MS / TICK_MS;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function sleepingCat() {
  const state = createInitialCatState({
    ...DEFAULT_ONEKO_PLAYGROUND_STATE,
    meow: true,
  });
  state.idleAnimation = "sleeping";
  return state;
}

function deps(state = sleepingCat()) {
  return {
    stateRef: { current: state },
    el: { style: {} },
    bubbleEl: { style: {}, offsetWidth: 100, offsetHeight: 34 },
    bubbleTextEl: {},
    bubbleTail: { style: {} },
    lastStateRef: { current: "sleeping" as CatActivityState },
    onStateChangeRef: { current: undefined },
  } as unknown as CatAnimationDeps;
}

it("ticks every 500 ms while the whole pack sleeps, and wakes at once when needed", () => {
  vi.useFakeTimers();
  const doc = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("document", doc);
  const sleeper = { current: sleepingCat() };
  const steps: number[] = [];
  const stop = startAnimationLoop(sleeper, () => steps.push(sleeper.current.frameStep));
  vi.advanceTimersByTime(TICK_MS);
  expect(steps).toEqual([1]);
  vi.advanceTimersByTime(DOZE_TICK_MS - TICK_MS);
  expect(steps).toEqual([1]);
  vi.advanceTimersByTime(TICK_MS);
  expect(steps).toEqual([1, STEP]);
  expect(sleeper.current.frameStep).toBe(1);

  // The pointer moves: the next tick comes 100 ms later, standing for one frame.
  doc.dispatchEvent(new Event("mousemove"));
  vi.advanceTimersByTime(TICK_MS);
  expect(steps).toEqual([1, STEP, 1]);
  vi.advanceTimersByTime(DOZE_TICK_MS);
  expect(steps).toEqual([1, STEP, 1, STEP]);

  // A request through the API is answered at full speed.
  createCatControls(sleeper).say("hello");
  vi.advanceTimersByTime(TICK_MS);
  expect(steps).toEqual([1, STEP, 1, STEP, 1]);
  sleeper.current.sayRequest = null;

  // While another cat is awake, the sleeper ticks at full speed too.
  const awake = {
    current: createInitialCatState(DEFAULT_ONEKO_PLAYGROUND_STATE),
  };
  const stopAwake = startAnimationLoop(awake, () => {});
  steps.length = 0;
  vi.advanceTimersByTime(10 * TICK_MS);
  expect(steps).toEqual(Array(10).fill(1));
  stopAwake();

  stop();
  expect(vi.getTimerCount()).toBe(0);
  doc.dispatchEvent(new Event("mousemove"));
  expect(vi.getTimerCount()).toBe(0);
});

it("dozes only when nothing is in progress", () => {
  const s = sleepingCat();
  expect(canDoze(s)).toBe(true);
  for (const busy of [
    { idleAnimation: null },
    { paused: true },
    { debugMode: true },
    { petRequest: true },
    { freerunMode: true },
    { errand: { kind: "sit" as const } },
    { sayRequest: { text: "hi", frames: 10 } },
  ])
    expect(canDoze({ ...s, ...busy })).toBe(false);
  expect(canDoze({ ...s, cfg: { ...s.cfg, paused: true } })).toBe(false);
});

it("keeps the sleep sprite, purrs, and bubbles on the same clock at either tick rate", () => {
  const played: string[] = [];
  vi.stubGlobal(
    "Audio",
    class {
      volume = 1;
      constructor(public src: string) {
        played.push(src);
      }
      play = () => Promise.resolve();
    },
  );
  vi.stubGlobal("window", { innerWidth: 800, innerHeight: 600 });
  const run = (step: number, frames: number) => {
    const d = deps();
    const s = d.stateRef.current;
    s.bubbleVisible = true;
    s.bubbleTimer = 180;
    s.cfg.bubbleChance = 0;
    const sprites: string[] = [];
    played.length = 0;
    for (let frame = 0; frame < frames; frame += step) {
      s.frameStep = step;
      tickPrelude(s);
      updateBubble(d);
      updateIdleAnimation(d);
      tickSounds(d);
      // Sample once per half second, the slow tick's resolution.
      if (s.frameCount % STEP === 0) sprites.push(d.el.style.backgroundPosition);
    }
    return {
      sprites,
      purrs: played.length,
      frameCount: s.frameCount,
      idleAnimationFrame: s.idleAnimationFrame,
      bubbleVisible: s.bubbleVisible,
      bubbleCooldown: s.bubbleCooldown,
    };
  };
  const fast = run(1, 300);
  const slow = run(STEP, 300);
  expect(slow).toEqual(fast);
  expect(fast.purrs).toBe(3);
  expect(new Set(fast.sprites).size).toBe(2);
  expect(fast.bubbleVisible).toBe(false);
});
