import { KONAMI_SEQUENCE, KONAMI_TARGET } from "./constants";
import type { CatRuntimeState } from "./types";

export interface DebugTools {
  /** Put the overlay and panel on the page and start drawing them. */
  attach(): void;
  show(open: boolean): void;
  remove(): void;
}

/**
 * The Konami code toggles debug mode. The tools are loaded on the first toggle,
 * so pages that never enter the code never download or attach them.
 */
export function createKonamiHandler(
  stateRef: { current: CatRuntimeState },
  loadDebugTools: () => Promise<DebugTools>,
): { onKeyDown: (e: KeyboardEvent) => void; dispose: () => void } {
  const konamiBuffer: string[] = [];
  let tools: DebugTools | undefined;
  let loading = false;
  let disposed = false;

  const close = () => {
    stateRef.current.debugMode = false;
    stateRef.current.paused = false;
    stateRef.current.stateLocked = false;
    stateRef.current.noFollow = false;
  };

  const open = () => {
    if (tools) {
      tools.show(true);
      return;
    }
    if (loading) return;
    loading = true;
    loadDebugTools().then(
      (loaded) => {
        loading = false;
        if (disposed) return;
        tools = loaded;
        tools.attach();
        tools.show(stateRef.current.debugMode);
      },
      () => {
        loading = false;
        // Nothing opened; reset so the code can be entered again.
        if (!disposed && stateRef.current.debugMode) close();
      },
    );
  };

  const onKeyDown = (e: KeyboardEvent) => {
    konamiBuffer.push(e.code);
    if (konamiBuffer.length > KONAMI_SEQUENCE.length) {
      konamiBuffer.shift();
    }
    if (konamiBuffer.join(",") !== KONAMI_TARGET) {
      return;
    }

    if (!stateRef.current.debugMode) {
      stateRef.current.debugMode = true;
      open();
      return;
    }

    tools?.show(false);
    close();
  };

  const dispose = () => {
    disposed = true;
    tools?.remove();
    tools = undefined;
  };

  return { onKeyDown, dispose };
}
