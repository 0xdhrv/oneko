import { MOUSE_LOOP_WINDING_DECAY } from "../../constants";
import type { CatRuntimeState } from "../../types";

export function tickPrelude(s: CatRuntimeState) {
  const step = s.frameStep;
  s.frameCount += step;
  s.mouseCircleWinding *= MOUSE_LOOP_WINDING_DECAY ** step;
  if (Math.abs(s.mouseCircleWinding) < 0.35) {
    s.mouseCircleWinding = 0;
    s.loopPrevAngle = null;
  }
  s.soundCooldown = Math.max(0, s.soundCooldown - step);
}

/** True on the tick that reaches a multiple of period, even when the tick covers several frames. */
export function reachedEvery(s: CatRuntimeState, period: number): boolean {
  return Math.floor(s.frameCount / period) > Math.floor((s.frameCount - s.frameStep) / period);
}

/** The chance something with a per-frame chance happens at least once during this tick. */
export function chanceThisTick(s: CatRuntimeState, perFrame: number): number {
  const p = Math.max(0, Math.min(1, perFrame));
  return s.frameStep === 1 ? p : 1 - (1 - p) ** s.frameStep;
}
