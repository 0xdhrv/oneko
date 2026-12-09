import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { installFakeDom, type FakeDom, type FakeElement } from "@/lib/test-support/fake-dom";
import { TILE } from "./constants";
import { createBubble, createCatElement } from "./dom";
import { ONEKO_DEFAULTS } from "./defaults";
import { createInitialCatState } from "./initial-state";

let dom: FakeDom;
beforeEach(() => {
  dom = installFakeDom();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const fake = (el: unknown) => el as FakeElement;

it("builds a hidden-from-assistive-tech cat sprite at the cat's position", () => {
  const state = createInitialCatState({
    ...ONEKO_DEFAULTS,
    initialPos: { x: 200, y: 120 },
  });
  const el = fake(createCatElement(state, 99));
  expect(el.hasAttribute("data-oneko-cat")).toBe(true);
  expect(el.getAttribute("aria-hidden")).toBe("true");
  expect(el.style).toMatchObject({
    position: "fixed",
    pointerEvents: "none",
    width: `${TILE}px`,
    height: `${TILE}px`,
    left: `${200 - TILE / 2}px`,
    top: `${120 - TILE / 2}px`,
    zIndex: "99",
    transform: "scale(1)",
  });
});

it("gives only the first cat on the page the historical id", () => {
  const state = createInitialCatState(ONEKO_DEFAULTS);
  const first = fake(createCatElement(state, 1));
  expect(first.id).toBe("oneko-react");
  dom.document.body.appendChild(first);
  const second = fake(createCatElement(state, 1));
  expect(second.id).toBe("");
  expect(second.hasAttribute("data-oneko-cat")).toBe(true);
});

it("builds a speech bubble with a text box and a tail, initially invisible", () => {
  const { wrapper, textEl, tailWrap } = createBubble(5);
  const box = fake(wrapper);
  expect(box.style).toMatchObject({
    position: "fixed",
    opacity: "0",
    zIndex: "5",
  });
  expect(box.getAttribute("aria-hidden")).toBe("true");
  expect(box.children).toEqual([fake(textEl), fake(tailWrap)]);
  expect(fake(tailWrap).querySelector("path")?.getAttribute("d")).toMatch(/^M /);
});
