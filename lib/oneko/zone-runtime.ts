import { wakeAnimationLoop } from "./animation-loop";
import { OBSTACLE_INTERVAL, PATH_RECALC_INTERVAL, TILE, ZONE_INTERVAL } from "./constants";
import {
  catZoneRadius,
  collectZones,
  containsPoint,
  expandRect,
  nearestSafePoint,
  type OnekoZone,
  type ResolvedZone,
} from "./zones";
import type { CatRuntimeState, ObstacleRect, PathPoint } from "./types";
import type { CatAnimationDeps } from "./animation/deps";
import { errandPoint } from "./animation/errand-point";
import { syncZoneElements } from "./zone-watch";

export const EMPTY_ZONES: readonly OnekoZone[] = [];
export type ZoneRuntimeState = {
  definitions: readonly OnekoZone[];
  blocked: ObstacleRect[];
  favorites: ResolvedZone[];
  signature: string;
  /** Frame the zone rects were last read from the DOM; -Infinity forces a re-read. */
  collectedFrame: number;
  /** Elements the last read looked at, watched for changes that move or hide them. */
  elements: Element[];
  targetId: string | null;
  visitFrames: number;
  cooldownFrames: number;
  chance: number;
  duration: number;
  movementTarget: PathPoint;
};

export function createZoneState(): ZoneRuntimeState {
  return {
    definitions: EMPTY_ZONES,
    blocked: [],
    favorites: [],
    signature: "",
    collectedFrame: -Infinity,
    elements: [],
    targetId: null,
    visitFrames: 0,
    cooldownFrames: 50,
    chance: 0.3,
    duration: 40,
    movementTarget: { x: 0, y: 0 },
  };
}

/** Zones may have changed: re-read them on the next tick, which comes at full speed. */
export function invalidateZones(s: CatRuntimeState): void {
  s.zoneState.collectedFrame = -Infinity;
  wakeAnimationLoop();
}

/** Read zone rects from the DOM, and rebuild paths only when they moved. */
function collect(s: CatRuntimeState, radius: number) {
  const zones = s.zoneState;
  zones.collectedFrame = s.frameCount;
  const elements: Element[] = [];
  const resolved = collectZones(zones.definitions, elements);
  if (
    elements.length !== zones.elements.length ||
    elements.some((element, index) => element !== zones.elements[index])
  ) {
    zones.elements = elements;
    syncZoneElements();
  }
  const signature = JSON.stringify([resolved, radius]);
  if (signature === zones.signature) return;
  zones.signature = signature;
  zones.blocked = resolved
    .filter((zone) => zone.type === "avoid")
    .map((zone) => expandRect(zone.rect, radius));
  zones.favorites = resolved.filter((zone) => zone.type === "attract");
  s.lastObstacleRefresh = -OBSTACLE_INTERVAL;
  s.lastPathRecalcFrame = -PATH_RECALC_INTERVAL;
}

export function refreshZones(deps: CatAnimationDeps): boolean {
  const s = deps.stateRef.current,
    zones = s.zoneState;
  const radius = catZoneRadius(s.cfg.scale);
  if (s.frameCount - zones.collectedFrame >= ZONE_INTERVAL) collect(s, radius);
  if (!zones.blocked.length) {
    deps.el.style.visibility = "";
    deps.bubbleEl.style.visibility = "";
    return true;
  }
  const safe = nearestSafePoint(
    { x: s.nekoPosX, y: s.nekoPosY },
    zones.blocked,
    window.innerWidth,
    window.innerHeight,
    radius,
  );
  deps.el.style.visibility = safe ? "" : "hidden";
  deps.bubbleEl.style.visibility = safe ? "" : "hidden";
  if (!safe) {
    s.nekoVelX = 0;
    s.nekoVelY = 0;
    return false;
  }
  if (safe.x !== s.nekoPosX || safe.y !== s.nekoPosY) {
    s.nekoPosX = safe.x;
    s.nekoPosY = safe.y;
    s.nekoVelX = 0;
    s.nekoVelY = 0;
    deps.el.style.left = `${safe.x - TILE / 2}px`;
    deps.el.style.top = `${safe.y - TILE / 2}px`;
    s.lastPathRecalcFrame = -PATH_RECALC_INTERVAL;
  }
  return true;
}

/** Favorites are sampled every five seconds, with a quiet gap after each visit. */
export function updateZoneTarget(
  s: CatRuntimeState,
  width: number,
  height: number,
  random = Math.random,
): void {
  const zones = s.zoneState;
  const oldId = zones.targetId;
  const radius = catZoneRadius(s.cfg.scale);
  const favorites = zones.favorites.filter((zone) => {
    const point = {
      x: (zone.rect.left + zone.rect.right) / 2,
      y: (zone.rect.top + zone.rect.bottom) / 2,
    };
    return (
      point.x >= radius &&
      point.x <= width - radius &&
      point.y >= radius &&
      point.y <= height - radius &&
      !zones.blocked.some((rect) => containsPoint(rect, point))
    );
  });
  // The laser toy and explicit debug controls keep priority over occasional visits.
  if (
    !s.cfg.followCursor ||
    s.cfg.laserPointer ||
    s.noFollow ||
    s.stateLocked ||
    zones.chance === 0
  ) {
    zones.targetId = null;
    zones.visitFrames = 0;
    zones.cooldownFrames = 50;
  } else if (zones.targetId) {
    zones.visitFrames -= s.frameStep;
    if (zones.visitFrames <= 0 || !favorites.some((zone) => zone.id === zones.targetId)) {
      zones.targetId = null;
      zones.cooldownFrames = 80;
    }
  } else if ((zones.cooldownFrames -= s.frameStep) <= 0) {
    zones.cooldownFrames = 50;
    if (favorites.length && random() < zones.chance) {
      const index = Math.min(favorites.length - 1, Math.floor(random() * favorites.length));
      zones.targetId = favorites[index].id;
      zones.visitFrames = zones.duration;
    }
  }
  const favorite = favorites.find((zone) => zone.id === zones.targetId);
  // Priority: an API request (goTo, sit), stay put, an errand (treat, box, knockable), a perch the
  // pointer rests on, a favorite spot, the lead cat, the focused element, the cursor.
  const errand = s.errand && errandPoint(s, s.errand);
  const requested = s.errand?.kind === "goTo" || s.errand?.kind === "sit";
  const desired =
    errand && requested
      ? errand
      : !s.cfg.followCursor || s.typingNap || s.held
        ? { x: s.nekoPosX, y: s.nekoPosY }
        : (errand ??
          s.perchTarget ??
          (favorite
            ? {
                x: (favorite.rect.left + favorite.rect.right) / 2,
                y: (favorite.rect.top + favorite.rect.bottom) / 2,
              }
            : (s.leaderTarget ?? s.focusTarget ?? { x: s.mousePosX, y: s.mousePosY })));
  zones.movementTarget = zones.blocked.length
    ? (nearestSafePoint(desired, zones.blocked, width, height, radius) ?? {
        x: s.nekoPosX,
        y: s.nekoPosY,
      })
    : desired;
  if (oldId !== zones.targetId) s.lastPathRecalcFrame = -PATH_RECALC_INTERVAL;
}
