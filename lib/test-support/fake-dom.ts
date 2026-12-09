/**
 * Just enough of a browser for the cat engine to run under Vitest's node environment: elements
 * with styles, attributes, a tree, settable layout rects, and simple selectors, plus a window
 * with storage, animation frames, and a recording Audio. Test-only; not shipped.
 */
import { vi } from "vitest";

export type FakeRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

const camel = (name: string) => name.replace(/-([a-z])/g, (_, char: string) => char.toUpperCase());
const kebab = (name: string) => name.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);
const priorities = new WeakMap<FakeStyle, Map<string, string>>();

export class FakeStyle {
  [property: string]: unknown;

  get cssText(): string {
    return Object.entries(this)
      .filter(([, value]) => value !== "" && value !== undefined)
      .map(([key, value]) => `${kebab(key)}:${String(value)}`)
      .join(";");
  }

  set cssText(text: string) {
    for (const key of Object.keys(this)) delete this[key];
    for (const declaration of text.split(";")) {
      const colon = declaration.indexOf(":");
      if (colon === -1) continue;
      this[camel(declaration.slice(0, colon).trim())] = declaration.slice(colon + 1).trim();
    }
  }

  setProperty(name: string, value: string, priority = "") {
    this[camel(name)] = value;
    if (!priorities.has(this)) priorities.set(this, new Map());
    priorities.get(this)!.set(name, priority);
  }

  getPropertyValue(name: string): string {
    return (this[camel(name)] as string | undefined) ?? "";
  }

  getPropertyPriority(name: string): string {
    return priorities.get(this)?.get(name) ?? "";
  }

  removeProperty(name: string) {
    delete this[camel(name)];
    priorities.get(this)?.delete(name);
  }
}

export class FakeAnimation {
  playbackRate = 1;
  reversed = false;
  cancelled = false;
  readonly finished: Promise<void>;
  private settle!: () => void;

  constructor(
    readonly keyframes: Keyframe[],
    readonly options: KeyframeAnimationOptions | number | undefined,
  ) {
    this.finished = new Promise((resolve) => (this.settle = resolve));
  }

  reverse() {
    this.reversed = !this.reversed;
  }

  cancel() {
    this.cancelled = true;
  }

  /** Let the animation run to its end. */
  finish() {
    this.settle();
  }
}

type Predicate = (el: FakeElement) => boolean;
const TOKEN =
  /^(?:([a-zA-Z][\w-]*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|([\w-]+)))?\]|(:focus-visible))/;
const parsed = new Map<string, Predicate[][][]>();

/** Comma lists of descendant chains of compound selectors: tags, ids, classes, attributes. */
function parseSelector(selector: string): Predicate[][][] {
  const cached = parsed.get(selector);
  if (cached) return cached;
  const result = selector.split(",").map((chain) =>
    chain
      .trim()
      .split(/\s+/)
      .map((compound) => {
        const predicates: Predicate[] = [];
        let rest = compound;
        if (!rest) throw new SyntaxError(`Empty selector in "${selector}"`);
        while (rest) {
          const m = TOKEN.exec(rest);
          if (!m) throw new SyntaxError(`Unsupported selector "${selector}"`);
          rest = rest.slice(m[0].length);
          const [, tag, id, className, attr, dq, sq, bare, focusVisible] = m;
          if (tag) predicates.push((el) => el.localName === tag.toLowerCase());
          else if (id) predicates.push((el) => el.id === id);
          else if (className)
            predicates.push((el) =>
              (el.getAttribute("class") ?? "").split(/\s+/).includes(className),
            );
          else if (attr) {
            const value = dq ?? sq ?? bare;
            predicates.push((el) =>
              value === undefined ? el.hasAttribute(attr) : el.getAttribute(attr) === value,
            );
          } else if (focusVisible) predicates.push((el) => el.focusVisible);
        }
        return predicates;
      }),
  );
  parsed.set(selector, result);
  return result;
}

function matchesChain(el: FakeElement, chain: Predicate[][]): boolean {
  const own = chain.at(-1)!;
  if (!own.every((test) => test(el))) return false;
  let index = chain.length - 2;
  for (let node = el.parentNode; node && index >= 0; node = node.parentNode)
    if (chain[index].every((test) => test(node))) index--;
  return index < 0;
}

let activeDocument: FakeDocument | null = null;

const listenerOptions = (options?: boolean | AddEventListenerOptions) =>
  typeof options === "boolean" ? { capture: options } : options;

/** Node's EventTarget ignores a boolean `useCapture` on removal; browsers honor it. */
class FakeEventTarget extends EventTarget {
  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ) {
    super.addEventListener(type, listener, listenerOptions(options));
  }

  removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions,
  ) {
    super.removeEventListener(type, listener, listenerOptions(options));
  }
}

export class FakeElement extends FakeEventTarget {
  readonly localName: string;
  parentNode: FakeElement | null = null;
  children: FakeElement[] = [];
  style = new FakeStyle();
  textContent: string | null = "";
  tabIndex = -1;
  title = "";
  isContentEditable = false;
  /** Whether `:focus-visible` matches. */
  focusVisible = true;
  /** Layout box returned by getBoundingClientRect. */
  rect: FakeRect = { left: 0, top: 0, width: 0, height: 0 };
  animations: FakeAnimation[] = [];
  private attributes = new Map<string, string>();
  private html = "";

  constructor(tag: string) {
    super();
    this.localName = tag.toLowerCase();
  }

  get tagName() {
    return this.localName.toUpperCase();
  }

  get nodeType() {
    return 1;
  }

  get id() {
    return this.getAttribute("id") ?? "";
  }

  set id(value: string) {
    this.setAttribute("id", value);
  }

  get innerHTML() {
    return this.html;
  }

  set innerHTML(value: string) {
    for (const child of this.children) child.parentNode = null;
    this.children = [];
    this.html = value;
  }

  get offsetWidth() {
    return this.rect.width;
  }

  get offsetHeight() {
    return this.rect.height;
  }

  get isConnected(): boolean {
    return activeDocument?.documentElement.contains(this) ?? false;
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  setAttribute(name: string, value: string) {
    this.attributes.set(name, String(value));
  }

  hasAttribute(name: string) {
    return this.attributes.has(name);
  }

  removeAttribute(name: string) {
    this.attributes.delete(name);
  }

  appendChild<T extends FakeElement>(child: T): T {
    child.remove();
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  /** Strings become stand-in text nodes that no selector matches. */
  append(...nodes: (FakeElement | string)[]) {
    for (const node of nodes) {
      if (typeof node !== "string") this.appendChild(node);
      else this.appendChild(Object.assign(new FakeElement("#text"), { textContent: node }));
    }
  }

  removeChild<T extends FakeElement>(child: T): T {
    const index = this.children.indexOf(child);
    if (index !== -1) this.children.splice(index, 1);
    child.parentNode = null;
    return child;
  }

  remove() {
    this.parentNode?.removeChild(this);
  }

  contains(other: FakeElement | null): boolean {
    for (let node = other; node; node = node.parentNode) if (node === this) return true;
    return false;
  }

  matches(selector: string): boolean {
    return parseSelector(selector).some((chain) => matchesChain(this, chain));
  }

  closest(selector: string): FakeElement | null {
    return this.matches(selector) ? this : (this.parentNode?.closest(selector) ?? null);
  }

  /** Every descendant, depth first in document order. */
  descendants(): FakeElement[] {
    return this.children.flatMap((child) => [child, ...child.descendants()]);
  }

  querySelectorAll(selector: string): FakeElement[] {
    const chains = parseSelector(selector);
    return this.descendants().filter((el) => chains.some((chain) => matchesChain(el, chain)));
  }

  querySelector(selector: string): FakeElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  getBoundingClientRect() {
    const { left, top, width, height } = this.rect;
    return {
      left,
      top,
      width,
      height,
      x: left,
      y: top,
      right: left + width,
      bottom: top + height,
    };
  }

  animate(keyframes: Keyframe[], options?: KeyframeAnimationOptions | number) {
    const animation = new FakeAnimation(keyframes, options);
    this.animations.push(animation);
    return animation;
  }

  setPointerCapture() {}

  releasePointerCapture() {}

  focus() {
    if (activeDocument) activeDocument.activeElement = this;
    this.dispatchEvent(new Event("focus"));
  }

  blur() {
    if (activeDocument?.activeElement === this) activeDocument.activeElement = null;
    this.dispatchEvent(new Event("blur"));
  }
}

export class FakeHTMLElement extends FakeElement {}
export class FakeSVGElement extends FakeElement {}
export class FakeInputElement extends FakeHTMLElement {
  type = "text";
  value = "";
  checked = false;
}
export class FakeTextAreaElement extends FakeHTMLElement {
  value = "";
}

export class FakeDocument extends FakeEventTarget {
  readonly documentElement = new FakeHTMLElement("html");
  readonly body = new FakeHTMLElement("body");
  activeElement: FakeElement | null = null;
  hidden = false;
  readyState = "complete";

  constructor() {
    super();
    this.documentElement.appendChild(this.body);
  }

  createElement(tag: string): FakeElement {
    const name = tag.toLowerCase();
    if (name === "input") return new FakeInputElement(name);
    if (name === "textarea") return new FakeTextAreaElement(name);
    return new FakeHTMLElement(name);
  }

  createElementNS(_namespace: string, tag: string): FakeElement {
    return new FakeSVGElement(tag);
  }

  getElementById(id: string): FakeElement | null {
    return this.documentElement.descendants().find((el) => el.id === id) ?? null;
  }

  querySelectorAll(selector: string): FakeElement[] {
    return this.documentElement.querySelectorAll(selector);
  }

  querySelector(selector: string): FakeElement | null {
    return this.documentElement.querySelector(selector);
  }

  /** The last element in document order whose rect holds the point, like a top-most hit. */
  elementFromPoint(x: number, y: number): FakeElement | null {
    const hits = this.documentElement.descendants().filter((el) => {
      const rect = el.getBoundingClientRect();
      return (
        rect.width > 0 && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
      );
    });
    return hits.at(-1) ?? null;
  }

  createRange() {
    return { selectNodeContents() {}, getClientRects: () => [] };
  }
}

export class FakeStorage {
  private items = new Map<string, string>();
  get length() {
    return this.items.size;
  }
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.items.set(key, String(value));
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
  clear() {
    this.items.clear();
  }
  key(index: number) {
    return [...this.items.keys()][index] ?? null;
  }
}

class FakeMediaQueryList extends FakeEventTarget {
  constructor(
    readonly media: string,
    private read: () => boolean,
  ) {
    super();
  }
  get matches() {
    return this.read();
  }
}

export class FakeWindow extends FakeEventTarget {
  localStorage = new FakeStorage();
  /** What `(prefers-reduced-motion: reduce)` reports. */
  reducedMotion = false;
  selection = "";
  /** Clock shared by animation frames and performance.now(). */
  clock = 1000;
  private frames = new Map<number, FrameRequestCallback>();
  private nextFrameId = 1;
  private queries = new Map<string, FakeMediaQueryList>();

  constructor(
    public innerWidth: number,
    public innerHeight: number,
  ) {
    super();
  }

  matchMedia = (query: string) => {
    if (!this.queries.has(query))
      this.queries.set(
        query,
        new FakeMediaQueryList(
          query,
          () => query.includes("prefers-reduced-motion") && this.reducedMotion,
        ),
      );
    return this.queries.get(query)!;
  };

  requestAnimationFrame = (callback: FrameRequestCallback) => {
    const id = this.nextFrameId++;
    this.frames.set(id, callback);
    return id;
  };

  cancelAnimationFrame = (id: number) => {
    this.frames.delete(id);
  };

  getSelection = () => ({ toString: () => this.selection });

  get pendingFrames() {
    return this.frames.size;
  }

  /** Run one round of animation-frame callbacks, `ms` after the last. */
  flushFrame(ms = 16) {
    this.clock += ms;
    const due = [...this.frames.values()];
    this.frames.clear();
    for (const callback of due) callback(this.clock);
  }
}

export class FakeAudio {
  static played: FakeAudio[] = [];
  /** When set, play() rejects as a browser does without a user gesture. */
  static blocked = false;
  volume = 1;
  constructor(readonly src: string) {
    FakeAudio.played.push(this);
  }
  play() {
    return FakeAudio.blocked ? Promise.reject(new Error("NotAllowedError")) : Promise.resolve();
  }
}

class FakeNode {
  static readonly ELEMENT_NODE = 1;
  static readonly TEXT_NODE = 3;
}

class FakeObserver {
  constructor(readonly callback: (...args: unknown[]) => void) {}
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

export type FakeDom = {
  document: FakeDocument;
  window: FakeWindow;
  /** Every Audio the page created, in order. */
  sounds: FakeAudio[];
  /** Create an element, optionally with attributes and a layout rect, and attach it. */
  add: (
    tag: string,
    options?: {
      attrs?: Record<string, string>;
      rect?: FakeRect;
      parent?: FakeElement;
    },
  ) => FakeElement;
};

/** Replace the browser globals with fakes. Pair with vi.unstubAllGlobals and vi.restoreAllMocks. */
export function installFakeDom({ width = 800, height = 600 } = {}): FakeDom {
  const document = new FakeDocument();
  const window = new FakeWindow(width, height);
  activeDocument = document;
  FakeAudio.played = [];
  FakeAudio.blocked = false;
  const globals: Record<string, unknown> = {
    document,
    window,
    localStorage: window.localStorage,
    Node: FakeNode,
    Element: FakeElement,
    HTMLElement: FakeHTMLElement,
    SVGElement: FakeSVGElement,
    HTMLInputElement: FakeInputElement,
    HTMLTextAreaElement: FakeTextAreaElement,
    Audio: FakeAudio,
    requestAnimationFrame: window.requestAnimationFrame,
    cancelAnimationFrame: window.cancelAnimationFrame,
    getComputedStyle: (el: FakeElement) => ({
      visibility: (el.style.visibility as string | undefined) ?? "visible",
      display: (el.style.display as string | undefined) ?? "block",
    }),
    MutationObserver: FakeObserver,
    ResizeObserver: FakeObserver,
    IntersectionObserver: FakeObserver,
  };
  for (const [name, value] of Object.entries(globals)) vi.stubGlobal(name, value);
  vi.spyOn(performance, "now").mockImplementation(() => window.clock);
  return {
    document,
    window,
    sounds: FakeAudio.played,
    add(tag, { attrs = {}, rect, parent = document.body } = {}) {
      const el = document.createElement(tag);
      for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
      if (rect) el.rect = rect;
      parent.appendChild(el);
      return el;
    },
  };
}

/**
 * Dispatch an event carrying the given fields (clientX, key, pointerId, timeStamp, ...). Pass
 * `target` to report a different event target than the one dispatched on, as bubbling would.
 */
export function fire(on: EventTarget, type: string, fields: Record<string, unknown> = {}): Event {
  const event = new Event(type, { cancelable: true });
  for (const [key, value] of Object.entries(fields))
    Object.defineProperty(event, key, { value, configurable: true });
  on.dispatchEvent(event);
  return event;
}

/** Cast a fake element to the DOM type a source function expects. */
export const asDom = <T = HTMLDivElement>(el: FakeElement) => el as unknown as T;
