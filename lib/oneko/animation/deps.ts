import type { CatActivityState, CatLiveState, CatRuntimeState } from "../types";

export interface CatAnimationDeps {
  stateRef: { current: CatRuntimeState };
  el: HTMLDivElement;
  bubbleEl: HTMLDivElement;
  bubbleTextEl: HTMLDivElement;
  bubbleTail: HTMLDivElement;
  lastStateRef: { current: CatActivityState };
  onStateChangeRef: { current: ((state: CatActivityState) => void) | undefined };
  liveStateRef?: { current: CatLiveState };
  /** Seasonal hat drawn on the cat, repositioned with every sprite frame. */
  hat?: HTMLDivElement;
  /** Draws the debug overlay; set once the Konami code has loaded the debug tools. */
  renderDebug?: () => void;
}
