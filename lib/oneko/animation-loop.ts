import type { CatRuntimeState } from "./types";

/** The sprite has ten frames per second; no need to wake on every screen refresh. */
export const TICK_MS = 100;
/** While every cat sleeps, tick this slowly; each tick then stands for several frames. */
export const DOZE_TICK_MS = 500;
const DOZE_STEP = DOZE_TICK_MS / TICK_MS;
/** Page events that may need a sleeping cat's attention right away. */
const WAKE_EVENTS = ["mousemove", "pointerdown", "focusin"] as const;

type Loop = { stateRef: { current: CatRuntimeState }; frame: () => void };

/** Every running cat ticks from one shared timer, in mount order. */
const loops: Loop[] = [];
// Restarting a cat (for example after a zIndex change) keeps its first place in line.
const firstSeen = new WeakMap<CatRuntimeState, number>();
let arrivals = 0;
let timer: ReturnType<typeof setInterval> | undefined;
let dozing = false;
/** Ticks run so far, counted in 100 ms frames; shared caches use it to know their age. */
let clock = 0;

export function loopClock(): number {
  return clock;
}

/**
 * Asleep with nothing in progress: no toss, errand, request, zoomies, favorite-spot visit, or
 * debugging. Bubbles, sounds, and the sleep sprite count frames, so they keep their timing.
 */
export function canDoze(s: CatRuntimeState): boolean {
  return (
    s.idleAnimation === "sleeping" &&
    !s.paused &&
    !s.cfg.paused &&
    !s.debugMode &&
    !s.grab &&
    !s.errand &&
    !s.sayRequest &&
    !s.petRequest &&
    !s.freerunMode &&
    !s.zoneState.targetId
  );
}

function tick() {
  const step = dozing ? DOZE_STEP : 1;
  clock += step;
  // A copy, since a frame can stop a cat; one that left is skipped.
  for (const loop of loops.slice()) {
    const s = loop.stateRef.current;
    if (!loops.includes(loop) || s.paused || s.cfg.paused) continue;
    s.frameStep = step;
    try {
      loop.frame();
    } catch (error) {
      // One cat's failure must not stop the others, as when each had its own timer.
      queueMicrotask(() => {
        throw error;
      });
    }
    s.frameStep = 1;
  }
  const doze = loops.length > 0 && loops.every((loop) => canDoze(loop.stateRef.current));
  if (doze !== dozing) {
    dozing = doze;
    syncTimer();
  }
}

function syncTimer() {
  clearInterval(timer);
  timer = undefined;
  if (!loops.length || document.hidden) return;
  timer = setInterval(tick, dozing ? DOZE_TICK_MS : TICK_MS);
}

/** Something happened that a cat may react to: go back to full speed now. */
export function wakeAnimationLoop(): void {
  if (!dozing) return;
  dozing = false;
  if (timer !== undefined) syncTimer();
}

export function startAnimationLoop(
  stateRef: { current: CatRuntimeState },
  frame: () => void,
): () => void {
  const state = stateRef.current;
  if (!firstSeen.has(state)) firstSeen.set(state, arrivals++);
  const loop = { stateRef, frame };
  loops.push(loop);
  loops.sort((a, b) => firstSeen.get(a.stateRef.current)! - firstSeen.get(b.stateRef.current)!);
  if (loops.length === 1) {
    document.addEventListener("visibilitychange", syncTimer);
    for (const type of WAKE_EVENTS)
      document.addEventListener(type, wakeAnimationLoop, {
        capture: true,
        passive: true,
      });
    dozing = false;
    syncTimer();
  } else wakeAnimationLoop();
  return () => {
    const index = loops.indexOf(loop);
    if (index === -1) return;
    loops.splice(index, 1);
    if (loops.length) return;
    document.removeEventListener("visibilitychange", syncTimer);
    for (const type of WAKE_EVENTS)
      document.removeEventListener(type, wakeAnimationLoop, { capture: true });
    dozing = false;
    syncTimer();
  };
}
