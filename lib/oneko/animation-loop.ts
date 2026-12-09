import type { CatRuntimeState } from "./types";

/** The sprite has ten frames per second; no need to wake on every screen refresh. */
export const TICK_MS = 100;

type Loop = { stateRef: { current: CatRuntimeState }; frame: () => void };

/** Every running cat ticks from one shared timer, in mount order. */
const loops: Loop[] = [];
// Restarting a cat (for example after a zIndex change) keeps its first place in line.
const firstSeen = new WeakMap<CatRuntimeState, number>();
let arrivals = 0;
let timer: ReturnType<typeof setInterval> | undefined;
/** Ticks run so far, counted in 100 ms frames; shared caches use it to know their age. */
let clock = 0;

export function loopClock(): number {
  return clock;
}

function tick() {
  clock += 1;
  // A copy, since a frame can stop a cat; one that left is skipped.
  for (const loop of loops.slice()) {
    const s = loop.stateRef.current;
    if (!loops.includes(loop) || s.paused || s.cfg.paused) continue;
    loop.frame();
  }
}

function syncTimer() {
  clearInterval(timer);
  timer = undefined;
  if (!loops.length || document.hidden) return;
  timer = setInterval(tick, TICK_MS);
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
    syncTimer();
  }
  return () => {
    const index = loops.indexOf(loop);
    if (index === -1) return;
    loops.splice(index, 1);
    if (loops.length) return;
    document.removeEventListener("visibilitychange", syncTimer);
    syncTimer();
  };
}
