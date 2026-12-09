import { OBSTACLE_INTERVAL, OBSTACLE_SELECTOR } from "./constants";
import { collectObstacles } from "./pathfinding";
import type { ObstacleRect } from "./types";

type Scan = { rects: ObstacleRect[]; clock: number; version: number };

/** The page-wide scan is the same for every cat, so the pack shares one per refresh window. */
let scan: Scan | null = null;
let version = 0;

/**
 * Obstacle candidates near the viewport, kept current by an IntersectionObserver so a scan only
 * measures what is on screen instead of every match on a long page.
 */
type Watch = {
  visible: Set<Element>;
  /** False until the first report arrives; scans measure the whole page until then. */
  ready: boolean;
  intersections: IntersectionObserver;
  mutations: MutationObserver | null;
};
let watch: Watch | null = null;
let holders = 0;
/** Candidates this far outside the viewport are already known when a short scroll ends. */
const VIEWPORT_MARGIN = "200px";

/** Bumped by every fresh scan; a cat whose grid is older rebuilds it from the shared rects. */
export function obstacleScanVersion(): number {
  return version;
}

/** The page's obstacles, measured at most once per window of OBSTACLE_INTERVAL ticks. */
export function sharedObstacles(clock: number): Scan {
  if (!scan || clock - scan.clock >= OBSTACLE_INTERVAL || clock < scan.clock) {
    scan = {
      rects: collectObstacles(watch?.ready ? watch.visible : undefined),
      clock,
      version: ++version,
    };
  }
  return scan;
}

/** The page moved (scroll, resize): the next cat to refresh measures again. */
export function invalidateObstacleScan(): void {
  scan = null;
}

function candidatesIn(node: Node): Element[] {
  if (node.nodeType !== 1) return [];
  const element = node as Element;
  const found = [...element.querySelectorAll(OBSTACLE_SELECTOR)];
  if (element.matches(OBSTACLE_SELECTOR)) found.push(element);
  return found;
}

function startWatching(): Watch | null {
  if (typeof IntersectionObserver === "undefined") return null;
  const visible = new Set<Element>();
  const watching: Watch = {
    visible,
    ready: false,
    intersections: new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target);
          else visible.delete(entry.target);
        }
        watching.ready = true;
      },
      { rootMargin: VIEWPORT_MARGIN },
    ),
    mutations: null,
  };
  const { intersections } = watching;
  const forget = (element: Element) => {
    intersections.unobserve(element);
    visible.delete(element);
  };
  // Nodes added or removed later, and elements that gain or lose an obstacle attribute.
  if (typeof MutationObserver !== "undefined") {
    watching.mutations = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "attributes") {
          const target = record.target as Element;
          if (target.matches(OBSTACLE_SELECTOR)) intersections.observe(target);
          else forget(target);
          continue;
        }
        for (const node of record.removedNodes) candidatesIn(node).forEach(forget);
        for (const node of record.addedNodes)
          for (const element of candidatesIn(node)) intersections.observe(element);
      }
    });
    watching.mutations.observe(document, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["role", "data-oneko-obstacle"],
    });
  }
  for (const element of document.querySelectorAll(OBSTACLE_SELECTOR))
    intersections.observe(element);
  return watching;
}

/** Keep the candidate observers running while a cat needs them; the last release stops them. */
export function retainObstacleScan(): () => void {
  if (holders++ === 0) watch = startWatching();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--holders > 0) return;
    watch?.intersections.disconnect();
    watch?.mutations?.disconnect();
    watch = null;
    scan = null;
  };
}
