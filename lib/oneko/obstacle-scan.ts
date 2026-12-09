import { OBSTACLE_INTERVAL } from "./constants";
import { collectObstacles } from "./pathfinding";
import type { ObstacleRect } from "./types";

type Scan = { rects: ObstacleRect[]; clock: number; version: number };

/** The page-wide scan is the same for every cat, so the pack shares one per refresh window. */
let scan: Scan | null = null;
let version = 0;

/** Bumped by every fresh scan; a cat whose grid is older rebuilds it from the shared rects. */
export function obstacleScanVersion(): number {
  return version;
}

/** The page's obstacles, measured at most once per window of OBSTACLE_INTERVAL ticks. */
export function sharedObstacles(clock: number): Scan {
  if (!scan || clock - scan.clock >= OBSTACLE_INTERVAL || clock < scan.clock) {
    scan = { rects: collectObstacles(), clock, version: ++version };
  }
  return scan;
}

/** The page moved (scroll, resize): the next cat to refresh measures again. */
export function invalidateObstacleScan(): void {
  scan = null;
}
