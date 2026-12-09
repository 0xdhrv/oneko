/**
 * Debug overlay, HUD, and controls. Loaded with import() the first time someone
 * enters the Konami code, so regular page loads never download it.
 */
import { createDebugRenderer } from "./animation/debug-render";
import { hideBubble, showBubble } from "./animation/bubbles";
import type { CatAnimationDeps } from "./animation/deps";
import { BUBBLE_DISPLAY_FRAMES, CELL_SIZE } from "./constants";
import { createDebugControls } from "./debug-controls/index";
import { debugColor } from "./debug-controls/ui";
import type { DebugTools } from "./konami";

const SVG_NS = "http://www.w3.org/2000/svg";

function createDebugSVG(zIndex: number): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.style.cssText = [
    "position:fixed",
    "top:0",
    "left:0",
    "width:100vw",
    "height:100vh",
    "pointer-events:none",
    `z-index:${zIndex - 1}`,
    "display:none",
  ].join(";");

  const defs = document.createElementNS(SVG_NS, "defs");
  const pattern = document.createElementNS(SVG_NS, "pattern");
  pattern.id = "oneko-grid";
  pattern.setAttribute("width", String(CELL_SIZE));
  pattern.setAttribute("height", String(CELL_SIZE));
  pattern.setAttribute("patternUnits", "userSpaceOnUse");
  const patternRect = document.createElementNS(SVG_NS, "rect");
  patternRect.setAttribute("width", String(CELL_SIZE));
  patternRect.setAttribute("height", String(CELL_SIZE));
  patternRect.setAttribute("fill", "none");
  patternRect.setAttribute("stroke", debugColor.gridStroke);
  patternRect.setAttribute("stroke-width", "0.5");
  pattern.appendChild(patternRect);
  defs.appendChild(pattern);
  svg.appendChild(defs);

  const gridBg = document.createElementNS(SVG_NS, "rect");
  gridBg.setAttribute("width", "100%");
  gridBg.setAttribute("height", "100%");
  gridBg.setAttribute("fill", "url(#oneko-grid)");
  svg.appendChild(gridBg);

  const blockedGroup = document.createElementNS(SVG_NS, "g");
  blockedGroup.id = "oneko-blocked";
  svg.appendChild(blockedGroup);

  const obstacleGroup = document.createElementNS(SVG_NS, "g");
  obstacleGroup.id = "oneko-obstacles";
  svg.appendChild(obstacleGroup);

  const pathGroup = document.createElementNS(SVG_NS, "g");
  pathGroup.id = "oneko-path";
  svg.appendChild(pathGroup);

  return svg;
}

function createDebugHUD(): HTMLDivElement {
  const hud = document.createElement("div");
  hud.setAttribute("aria-hidden", "true");
  hud.style.cssText = [
    "pointer-events:none",
    "font-family:var(--font-mono), monospace",
    "font-size:11px",
    "line-height:1.6",
    "padding:10px 14px",
    "border-radius:6px",
    `background-color:${debugColor.panelBg}`,
    `border:1px solid ${debugColor.panelBorder}`,
    `color:${debugColor.panelText}`,
    "width:190px",
  ].join(";");
  return hud;
}

function createDebugWrapper(
  zIndex: number,
  debugHUD: HTMLDivElement,
  debugControls: HTMLDivElement,
) {
  const debugWrapper = document.createElement("div");
  debugWrapper.setAttribute("aria-hidden", "true");
  debugWrapper.style.cssText = [
    "position:fixed",
    "top:10px",
    "left:10px",
    `z-index:${zIndex}`,
    "display:none",
    "flex-direction:column",
    "gap:6px",
    "pointer-events:none",
  ].join(";");
  debugWrapper.appendChild(debugHUD);
  debugWrapper.appendChild(debugControls);
  return debugWrapper;
}

export function createDebugTools(
  deps: CatAnimationDeps,
  frame: () => void,
  zIndex: number,
): DebugTools {
  const svg = createDebugSVG(zIndex);
  const hud = createDebugHUD();
  const controls = createDebugControls({
    stateRef: deps.stateRef,
    el: deps.el,
    bubbleEl: deps.bubbleEl,
    bubbleTextEl: deps.bubbleTextEl,
    frame,
    showBubble: () => showBubble(deps, { forced: true }),
    hideBubble: () => hideBubble(deps),
    bubbleDisplayFrames: BUBBLE_DISPLAY_FRAMES,
  });
  const wrapper = createDebugWrapper(zIndex, hud, controls);
  const render = createDebugRenderer(deps, svg, hud);

  return {
    attach() {
      // Marked so the zone watcher ignores the panel's per-tick updates.
      svg.setAttribute("data-oneko-debug", "");
      wrapper.setAttribute("data-oneko-debug", "");
      // Ahead of the cat in the body, so the cat paints over the panel at equal z-index.
      const before = deps.el.parentNode === document.body ? deps.el : null;
      document.body.insertBefore(svg, before);
      document.body.insertBefore(wrapper, before);
      deps.renderDebug = render;
    },
    show(open) {
      svg.style.display = open ? "block" : "none";
      wrapper.style.display = open ? "flex" : "none";
    },
    remove() {
      deps.renderDebug = undefined;
      svg.parentNode?.removeChild(svg);
      wrapper.parentNode?.removeChild(wrapper);
    },
  };
}
