import type { CatRuntimeState } from "./types";

/**
 * Tells cats to re-read their zones when the page changes in a way that can move, show, hide,
 * add, or remove one, instead of every cat polling the DOM twice a second.
 */
type Watcher = {
  state: () => CatRuntimeState;
  /** The cat's own elements; their per-tick style changes are never about zones. */
  own: readonly Element[];
  invalidate: () => void;
};

const DATA_ZONE = "[data-oneko-zone]";
const RUNTIME_NODES = "[data-oneko-cat],[data-oneko-treat],[data-oneko-debug]";

const watchers = new Set<Watcher>();
let mutations: MutationObserver | null = null;
let resizes: ResizeObserver | null = null;
const observed = new Set<Element>();
const sizes = new WeakMap<Element, string>();

function selectors(): string[] {
  const list = new Set([DATA_ZONE]);
  for (const watcher of watchers)
    for (const zone of watcher.state().zoneState.definitions)
      if (zone.selector) list.add(zone.selector);
  return [...list];
}

function tracked(): Set<Element> {
  const elements = new Set<Element>();
  for (const watcher of watchers)
    for (const element of watcher.state().zoneState.elements) elements.add(element);
  return elements;
}

/** Selectors can be invalid; such a zone simply never matches. */
function matches(element: Element, list: readonly string[]): boolean {
  return list.some((selector) => {
    try {
      return element.matches(selector) || element.querySelector(selector) !== null;
    } catch {
      return false;
    }
  });
}

function isRuntimeNode(node: Node): boolean {
  if (node.nodeType !== 1) return true;
  const element = node as Element;
  for (const watcher of watchers)
    if (watcher.own.some((root) => root.contains(element))) return true;
  return element.closest(RUNTIME_NODES) !== null;
}

/** A zone element (or one of its ancestors) changed, or a zone appeared or disappeared. */
function touchesZones(node: Node, list: readonly string[], zones: Set<Element>): boolean {
  if (isRuntimeNode(node)) return false;
  const element = node as Element;
  for (const zone of zones) if (element.contains(zone)) return true;
  return matches(element, list);
}

function invalidateAll() {
  for (const watcher of watchers) watcher.invalidate();
}

function onMutations(records: MutationRecord[]) {
  const list = selectors();
  const zones = tracked();
  // A batch often repeats one target (an animated style attribute); check each node once.
  const checked = new Set<Node>();
  const touches = (node: Node) => {
    if (checked.has(node)) return false;
    checked.add(node);
    return touchesZones(node, list, zones);
  };
  // Attribute changes count on the element itself; it may have become, or stopped being, a zone.
  const relevant = records.some((record) =>
    record.type === "attributes"
      ? touches(record.target)
      : [...record.removedNodes, ...record.addedNodes].some(touches),
  );
  if (relevant) invalidateAll();
}

function onResize(entries: ResizeObserverEntry[]) {
  let changed = false;
  for (const { target, contentRect } of entries) {
    const size = `${contentRect.width}x${contentRect.height}`;
    // The first report after observe() is the current size, not a change.
    if (sizes.has(target) && sizes.get(target) !== size) changed = true;
    sizes.set(target, size);
  }
  if (changed) invalidateAll();
}

/** Watch resizes of exactly the zone elements the cats last read. */
export function syncZoneElements(): void {
  if (!resizes) return;
  const zones = tracked();
  for (const element of observed)
    if (!zones.has(element)) {
      resizes.unobserve(element);
      observed.delete(element);
    }
  for (const element of zones)
    if (!observed.has(element)) {
      resizes.observe(element);
      observed.add(element);
    }
}

export function watchZones(watcher: Watcher): () => void {
  watchers.add(watcher);
  if (watchers.size === 1 && typeof MutationObserver !== "undefined") {
    mutations = new MutationObserver(onMutations);
    mutations.observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
    });
  }
  if (watchers.size === 1 && typeof ResizeObserver !== "undefined")
    resizes = new ResizeObserver(onResize);
  syncZoneElements();
  return () => {
    if (!watchers.delete(watcher)) return;
    if (watchers.size) {
      syncZoneElements();
      return;
    }
    mutations?.disconnect();
    resizes?.disconnect();
    mutations = resizes = null;
    observed.clear();
  };
}
