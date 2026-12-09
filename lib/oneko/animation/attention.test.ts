import { afterEach, describe, expect, it, vi } from "vitest";
import { createCatHarness, type CatHarness } from "@/lib/test-support/cat-harness";
import { fire, type FakeElement } from "@/lib/test-support/fake-dom";
import { PET_MESSAGES, TILE } from "../constants";
import { joinPack } from "../pack";
import { makePettable, stopDistance, watchPage } from "./attention";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function watched(options: Parameters<typeof createCatHarness>[0]) {
  const cat = createCatHarness(options);
  const stop = watchPage(cat.deps);
  return { cat, stop };
}

const type = (cat: CatHarness, target: FakeElement, key = "a", extra = {}) =>
  fire(cat.document, "keydown", { target, key, ...extra });

describe("nap while typing", () => {
  it("naps in place while the visitor types, and wakes once the pointer really moves", () => {
    const { cat } = watched({ napWhileTyping: true });
    cat.pointTo(400, 300);
    type(cat, cat.add("input"));
    expect(cat.state.typingNap).toBe(true);
    cat.run(5);
    expect(cat.state.idleAnimation).toBe("sleeping");
    expect(cat.states).toEqual(["sleeping"]);
    expect([cat.state.nekoPosX, cat.state.nekoPosY]).toEqual([100, 100]);

    // Jitter without travel keeps it asleep.
    fire(cat.document, "mousemove", { clientX: 402, clientY: 301 });
    expect(cat.state.typingNap).toBe(true);
    fire(cat.document, "mousemove", { clientX: 420, clientY: 300 });
    expect(cat.state.typingNap).toBe(false);
    cat.pointTo(420, 300);
    cat.run(5);
    expect(cat.state.nekoPosX).toBeGreaterThan(100);
  });

  it.each([
    ["a textarea", () => "textarea", {}],
    ["a contenteditable element", () => "div", { isContentEditable: true }],
  ])("counts typing in %s", (_, tag, props) => {
    const { cat } = watched({ napWhileTyping: true });
    const field = Object.assign(cat.add(tag()), props);
    type(cat, field, "Backspace");
    expect(cat.state.typingNap).toBe(true);
  });

  it("ignores shortcuts, navigation keys, non-text inputs, and the option being off", () => {
    const { cat } = watched({ napWhileTyping: true });
    const input = cat.add("input");
    type(cat, input, "c", { metaKey: true });
    type(cat, input, "ArrowLeft");
    const checkbox = Object.assign(cat.add("input"), { type: "checkbox" });
    type(cat, checkbox, " ");
    type(cat, cat.add("div"), "a");
    expect(cat.state.typingNap).toBe(false);
    cat.state.cfg.napWhileTyping = false;
    type(cat, input, "a");
    expect(cat.state.typingNap).toBe(false);
  });

  it("stays awake while typing when sleep is disabled", () => {
    const { cat } = watched({ napWhileTyping: true, sleepEnabled: false });
    type(cat, cat.add("input"));
    cat.run(3);
    expect(cat.state.idleAnimation).toBeNull();
  });
});

describe("perch on hover", () => {
  it("sits on a link the pointer rests on, then leaves when the pointer moves", () => {
    vi.useFakeTimers();
    const { cat } = watched({ perchOnHover: true });
    const link = cat.add("a", {
      attrs: { href: "/docs" },
      rect: { left: 400, top: 300, width: 80, height: 20 },
    });
    const label = cat.add("span", {
      parent: link,
      rect: { left: 410, top: 302, width: 40, height: 16 },
    });
    fire(cat.document, "mousemove", { clientX: 420, clientY: 310 });
    cat.pointTo(420, 310);
    vi.advanceTimersByTime(699);
    expect(cat.state.perchTarget).toBeNull();
    vi.advanceTimersByTime(1);
    expect(cat.state.perchTarget).toEqual({ x: 440, y: 300 - TILE / 2 + 4 });
    expect(label.closest("a")).toBe(link);

    cat.run(200, () => cat.state.idleTime > 0);
    expect(cat.distanceTo(440, 300 - TILE / 2 + 4)).toBeLessThan(10);

    fire(cat.window, "scroll");
    expect(cat.state.perchTarget).toBeNull();
  });

  it("ignores wide elements, empty space, and the option being off", () => {
    vi.useFakeTimers();
    const { cat } = watched({ perchOnHover: true });
    cat.add("button", { rect: { left: 0, top: 300, width: 700, height: 40 } });
    fire(cat.document, "mousemove", { clientX: 100, clientY: 310 });
    vi.advanceTimersByTime(1000);
    fire(cat.document, "mousemove", { clientX: 100, clientY: 500 });
    vi.advanceTimersByTime(1000);
    expect(cat.state.perchTarget).toBeNull();

    cat.add("button", { rect: { left: 100, top: 450, width: 60, height: 30 } });
    cat.state.cfg.perchOnHover = false;
    fire(cat.document, "mousemove", { clientX: 110, clientY: 460 });
    vi.advanceTimersByTime(1000);
    expect(cat.state.perchTarget).toBeNull();
  });
});

describe("follow keyboard focus", () => {
  it("sits below the focused control without moving the pointer target", () => {
    const { cat } = watched({ followFocus: true });
    const field = cat.add("input", {
      rect: { left: 300, top: 200, width: 200, height: 30 },
    });
    cat.pointTo(100, 100);
    fire(cat.document, "focusin", { target: field });
    const reach = TILE / 2 + 8;
    expect(cat.state.focusTarget).toEqual({ x: 400, y: 230 + reach });
    cat.run(100, () => cat.state.idleTime > 0);
    expect(cat.distanceTo(400, 230 + reach)).toBeLessThan(25);
    expect([cat.state.mousePosX, cat.state.mousePosY]).toEqual([100, 100]);

    // Near the bottom of the viewport it sits above instead; any pointer movement hands back.
    const footer = cat.add("button", {
      rect: { left: 300, top: 560, width: 100, height: 30 },
    });
    fire(cat.document, "focusin", { target: footer });
    expect(cat.state.focusTarget).toEqual({ x: 350, y: 560 - reach });
    fire(cat.document, "mousemove", { clientX: 100, clientY: 100 });
    expect(cat.state.focusTarget).toBeNull();
  });

  it("ignores mouse focus, the cat itself, and the option being off", () => {
    const { cat } = watched({ followFocus: true });
    const clicked = cat.add("button", {
      rect: { left: 300, top: 200, width: 100, height: 30 },
    });
    clicked.focusVisible = false;
    fire(cat.document, "focusin", { target: clicked });
    fire(cat.document, "focusin", { target: cat.catEl });
    cat.state.cfg.followFocus = false;
    fire(cat.document, "focusin", {
      target: cat.add("input", {
        rect: { left: 0, top: 0, width: 10, height: 10 },
      }),
    });
    expect(cat.state.focusTarget).toBeNull();
  });
});

describe("watchPage cleanup", () => {
  it("stops listening and clears what it set", () => {
    vi.useFakeTimers();
    const { cat, stop } = watched({
      napWhileTyping: true,
      perchOnHover: true,
      followFocus: true,
    });
    cat.add("button", { rect: { left: 400, top: 300, width: 80, height: 20 } });
    fire(cat.document, "mousemove", { clientX: 420, clientY: 310 });
    type(cat, cat.add("input"));
    cat.state.held = true;
    stop();
    vi.advanceTimersByTime(1000);
    expect(cat.state).toMatchObject({
      typingNap: false,
      perchTarget: null,
      focusTarget: null,
      held: false,
    });
    type(cat, cat.add("input"));
    expect(cat.state.typingNap).toBe(false);
  });
});

describe("pettable cat", () => {
  it("is a focusable button that holds still while focused and purrs on Enter or Space", () => {
    const onPet = vi.fn();
    const cat = createCatHarness({ bubbleEnabled: true, onPet });
    const stop = makePettable(cat.deps);
    expect(cat.catEl.getAttribute("role")).toBe("button");
    expect(cat.catEl.getAttribute("aria-label")).toBe("Pet the cat");
    expect(cat.catEl.hasAttribute("aria-hidden")).toBe(false);
    expect(cat.catEl.tabIndex).toBe(0);
    const announcer = cat.catEl.querySelector("[aria-live]")!;
    expect(announcer.getAttribute("aria-live")).toBe("polite");

    cat.catEl.focus();
    expect(cat.state.held).toBe(true);
    expect(cat.catEl.style.outline).toContain("2px solid");
    cat.pointTo(500, 500);
    cat.run(5);
    expect([cat.state.nekoPosX, cat.state.nekoPosY]).toEqual([100, 100]);

    const enter = fire(cat.catEl, "keydown", { key: "Enter" });
    expect(enter.defaultPrevented).toBe(true);
    expect(onPet).toHaveBeenCalledWith({ affection: 1 });
    expect(announcer.textContent).toBe("The cat purrs.");
    expect(PET_MESSAGES).toContain(cat.bubbleText());
    fire(cat.catEl, "keydown", { key: " " });
    expect(announcer.textContent).toBe("The cat purrs happily.");
    fire(cat.catEl, "keydown", { key: " ", repeat: true });
    fire(cat.catEl, "keydown", { key: "Tab" });
    expect(onPet).toHaveBeenCalledTimes(2);

    cat.catEl.blur();
    expect(cat.state.held).toBe(false);
    expect(cat.catEl.style.outline).toBe("");

    stop();
    expect(announcer.isConnected).toBe(false);
    fire(cat.catEl, "keydown", { key: "Enter" });
    cat.catEl.focus();
    expect(onPet).toHaveBeenCalledTimes(2);
    expect(cat.state.held).toBe(false);
  });

  it("shows no focus ring when focused by mouse", () => {
    const cat = createCatHarness();
    makePettable(cat.deps);
    cat.catEl.focusVisible = false;
    cat.catEl.focus();
    expect(cat.state.held).toBe(true);
    expect(cat.catEl.style.outline ?? "").toBe("");
  });
});

describe("stop distance and following another cat", () => {
  it("gets close for errands and perches, and keeps a body length from a lead cat", () => {
    const cat = createCatHarness({ followDistance: 30, scale: 2 });
    expect(stopDistance(cat.state)).toBe(30);
    cat.state.perchTarget = { x: 0, y: 0 };
    expect(stopDistance(cat.state)).toBe(8);
    cat.state.perchTarget = null;
    cat.state.leaderTarget = { x: 0, y: 0 };
    expect(stopDistance(cat.state)).toBe(TILE * 2);
  });

  it("follows the cat ahead of it when chasing cats", () => {
    const lead = createCatHarness({ initialPos: { x: 600, y: 400 } });
    const leaveLead = joinPack(lead.state);
    const follower = createCatHarness({ chase: "cat" });
    const leaveFollower = joinPack(follower.state);
    follower.pointTo(50, 50);
    follower.run(200, () => follower.state.idleTime > 0);
    expect(follower.state.leaderTarget).toEqual({ x: 600, y: 400 });
    const gap = follower.distanceTo(600, 400);
    expect(gap).toBeGreaterThan(TILE - 16);
    expect(gap).toBeLessThan(TILE);
    leaveFollower();
    leaveLead();
  });
});
