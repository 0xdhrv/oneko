import { afterEach, describe, expect, it, vi } from "vitest";
import { createCatHarness, type CatHarness } from "@/lib/test-support/cat-harness";
import { fire } from "@/lib/test-support/fake-dom";
import { GREETINGS } from "../affection";
import { defaultSpriteSets, PET_MESSAGES, TILE } from "../constants";
import { createCatControls } from "../controls";
import {
  BOX_MESSAGES,
  FOND_PET_MESSAGES,
  KNOCK_MESSAGES,
  KNOCK_STARE_MESSAGES,
  TOSS_HARD_MESSAGES,
  TOSS_SOFT_MESSAGES,
  TREAT_MESSAGES,
} from "../play-messages";
import { clearTreats, nearestTreat } from "../treats";
import { restoreKnocked } from "./play";

afterEach(() => {
  clearTreats();
  restoreKnocked();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const sprite = (name: keyof typeof defaultSpriteSets, index = 0) => {
  const [x, y] = defaultSpriteSets[name][index];
  return `${x * TILE}px ${y * TILE}px`;
};

function pointer(cat: CatHarness, type: string, x: number, y: number, timeStamp: number) {
  return fire(cat.catEl, type, {
    button: 0,
    pointerId: 1,
    clientX: x,
    clientY: y,
    timeStamp,
  });
}

/** Run animation frames until the toss lands. */
function flyUntilLanded(cat: CatHarness, limit = 500) {
  for (let i = 0; i < limit && cat.window.pendingFrames; i++) cat.window.flushFrame();
}

describe("grab and toss", () => {
  it("only takes the pointer when grabbable, and says how to use it", () => {
    const off = createCatHarness();
    expect(off.catEl.style.pointerEvents).toBe("none");
    pointer(off, "pointerdown", 100, 100, 0);
    expect(off.state.grab).toBeNull();

    const cat = createCatHarness({ grabbable: true });
    expect(cat.catEl.style.pointerEvents).toBe("auto");
    expect(cat.catEl.style.cursor).toBe("grab");
    expect(cat.catEl.style.touchAction).toBe("none");
    expect(cat.catEl.title).toBe("Drag to toss, click to pet");
    cat.state.cfg.grabbable = false;
    cat.frame();
    expect(cat.catEl.style.pointerEvents).toBe("none");
    expect(cat.catEl.hasAttribute("title")).toBe(false);
  });

  it("carries the cat with the pointer and reports it as alert", () => {
    const cat = createCatHarness({ grabbable: true });
    const down = pointer(cat, "pointerdown", 100, 100, 0);
    expect(down.defaultPrevented).toBe(true);
    expect(cat.state.grab?.phase).toBe("held");
    expect(cat.catEl.style.cursor).toBe("grabbing");
    expect(cat.catEl.style.backgroundPosition).toBe(sprite("alert"));
    pointer(cat, "pointermove", 250, 180, 40);
    expect(cat.state.nekoPosX).toBe(250);
    expect(cat.state.nekoPosY).toBe(180);
    expect(cat.catEl.style.left).toBe(`${250 - TILE / 2}px`);
    // Dropped where it is, the cat should not run back to where the pointer was before.
    expect([cat.state.mousePosX, cat.state.mousePosY]).toEqual([250, 180]);
    // Held near the edge, the cat stays on screen.
    pointer(cat, "pointermove", 5000, -20, 60);
    expect([cat.state.nekoPosX, cat.state.nekoPosY]).toEqual([800 - 16, 16]);
    cat.run(3);
    expect(cat.states).toEqual(["alert"]);
    expect([cat.state.nekoPosX, cat.state.nekoPosY]).toEqual([800 - 16, 16]);
  });

  it("throws the cat on a fast release: it flies, bounces, lands with a hiss, then recovers", () => {
    const onToss = vi.fn();
    const cat = createCatHarness({
      grabbable: true,
      meow: true,
      bubbleEnabled: true,
      onToss,
    });
    pointer(cat, "pointerdown", 100, 300, 0);
    pointer(cat, "pointermove", 200, 300, 40);
    pointer(cat, "pointermove", 300, 300, 80);
    pointer(cat, "pointerup", 300, 300, 90);
    expect(cat.state.grab).toMatchObject({ phase: "flying", hard: true });
    expect(onToss).toHaveBeenCalledWith({ speed: 2222 });
    expect(cat.catEl.style.cursor).toBe("grab");

    cat.window.flushFrame();
    expect(cat.state.nekoPosX).toBeGreaterThan(300);
    flyUntilLanded(cat);
    expect(cat.state.grab).toEqual({ phase: "landed", frames: 8 });
    // It hit the right edge and stays inside the viewport.
    expect(cat.state.nekoPosX).toBeLessThanOrEqual(800 - 16);
    expect(cat.state.nekoPosX).toBeGreaterThan(600);
    expect(TOSS_HARD_MESSAGES).toContain(cat.bubbleText());
    expect(cat.sounds.at(-1)?.src).toMatch(/Cat_hiss\d\.ogg$/);
    expect(cat.state.currentRotation).toBe(0);

    cat.run(1);
    expect(cat.catEl.style.backgroundPosition).toBe(sprite("idle"));
    cat.run(8);
    expect(cat.state.grab).toBeNull();
  });

  it("lands softly when let go slowly, and when the pointer is cancelled", () => {
    const cat = createCatHarness({ grabbable: true, bubbleEnabled: true });
    pointer(cat, "pointerdown", 100, 100, 0);
    pointer(cat, "pointermove", 140, 100, 400);
    pointer(cat, "pointerup", 141, 100, 900);
    expect(cat.state.grab).toEqual({ phase: "landed", frames: 8 });
    expect(TOSS_SOFT_MESSAGES).toContain(cat.bubbleText());

    cat.run(10);
    expect(cat.state.grab).toBeNull();
    pointer(cat, "pointerdown", 140, 100, 1000);
    fire(cat.catEl, "pointercancel");
    expect(cat.state.grab).toEqual({ phase: "landed", frames: 8 });
  });

  it("pauses a toss mid-air while the cat is paused", () => {
    const cat = createCatHarness({ grabbable: true });
    pointer(cat, "pointerdown", 100, 300, 0);
    pointer(cat, "pointermove", 300, 300, 80);
    pointer(cat, "pointerup", 300, 300, 90);
    cat.window.flushFrame();
    cat.state.cfg.paused = true;
    const x = cat.state.nekoPosX;
    for (let i = 0; i < 5; i++) cat.window.flushFrame();
    expect(cat.state.nekoPosX).toBe(x);
    expect(cat.window.pendingFrames).toBe(1);
    expect(cat.state.grab?.phase).toBe("flying");
    // A paused cat cannot be picked up.
    cat.state.grab = null;
    pointer(cat, "pointerdown", 100, 300, 200);
    expect(cat.state.grab).toBeNull();
  });

  it("pets the cat on a click instead of grabbing it", () => {
    const onPet = vi.fn();
    const cat = createCatHarness({
      grabbable: true,
      meow: true,
      bubbleEnabled: true,
      onPet,
    });
    pointer(cat, "pointerdown", 100, 100, 0);
    pointer(cat, "pointerup", 102, 101, 120);
    expect(cat.state.grab).toBeNull();
    expect(onPet).toHaveBeenCalledWith({ affection: 1 });
    expect(PET_MESSAGES).toContain(cat.bubbleText());
    expect(cat.sounds.at(-1)?.src).toMatch(/Cat_purr/);
  });
});

describe("petting", () => {
  it("answers controls.pet() on the next tick, fonder as affection grows", () => {
    const onPet = vi.fn();
    const cat = createCatHarness({
      affection: true,
      bubbleEnabled: true,
      onPet,
    });
    cat.state.idleAnimation = "sleeping";
    cat.state.affection = 4;
    cat.state.affectionLoaded = true;
    createCatControls(cat.deps.stateRef).pet();
    cat.frame();
    expect(onPet).toHaveBeenCalledWith({ affection: 5 });
    expect(cat.state.idleAnimation).toBeNull();
    expect(FOND_PET_MESSAGES).toContain(cat.bubbleText());
    expect(JSON.parse(cat.window.localStorage.getItem("oneko:affection")!)).toMatchObject({
      version: 1,
      affection: 5,
    });
  });
});

describe("treats", () => {
  it("drops a treat on double-click and the cat goes to eat it", () => {
    const onTreat = vi.fn();
    const cat = createCatHarness({
      treats: true,
      meow: true,
      bubbleEnabled: true,
      onTreat,
    });
    fire(cat.document, "dblclick", {
      target: cat.document.body,
      clientX: 400,
      clientY: 300,
    });
    const treatEl = cat.document.querySelector("[data-oneko-treat]")!;
    expect(treatEl).not.toBeNull();
    expect(treatEl.style.left).toBe(`${400 - 9}px`);

    cat.run(1);
    expect(cat.state.errand).toMatchObject({ kind: "treat" });
    cat.run(200, () => !cat.state.errand);
    expect(cat.state.errand).toBeNull();
    expect(cat.distanceTo(400, 300)).toBeLessThan(14);
    expect(treatEl.isConnected).toBe(false);
    expect(nearestTreat(0, 0)).toBeUndefined();
    expect(onTreat).toHaveBeenCalledWith({ affection: 1 });
    expect(TREAT_MESSAGES).toContain(cat.bubbleText());
    expect(cat.sounds.some((audio) => /Cat_eat/.test(audio.src))).toBe(true);
  });

  it("leaves reading, typing, and keep-out zones alone", () => {
    const cat = createCatHarness({
      treats: true,
      zones: [
        {
          id: "nav",
          type: "avoid",
          rect: { left: 0, top: 0, right: 800, bottom: 50 },
        },
      ],
    });
    cat.run(1);
    const button = cat.add("button");
    const label = cat.add("span", { parent: button });
    fire(cat.document, "dblclick", {
      target: label,
      clientX: 400,
      clientY: 300,
    });
    fire(cat.document, "dblclick", {
      target: cat.document.body,
      clientX: 400,
      clientY: 20,
    });
    cat.window.selection = "a word";
    fire(cat.document, "dblclick", {
      target: cat.document.body,
      clientX: 400,
      clientY: 300,
    });
    expect(cat.document.querySelectorAll("[data-oneko-treat]")).toHaveLength(0);

    cat.window.selection = "";
    cat.state.cfg.treats = false;
    fire(cat.document, "dblclick", {
      target: cat.document.body,
      clientX: 400,
      clientY: 300,
    });
    expect(cat.document.querySelectorAll("[data-oneko-treat]")).toHaveLength(0);
  });

  it("gives up on a treat it cannot reach and does not go back for it", () => {
    const cat = createCatHarness({
      initialPos: { x: 100, y: 300 },
      zones: [
        {
          id: "wall",
          type: "avoid",
          rect: { left: 300, top: 0, right: 340, bottom: 600 },
        },
      ],
    });
    const controls = createCatControls(cat.deps.stateRef);
    controls.dropTreat(600, 300);
    cat.run(1);
    expect(cat.state.errand?.kind).toBe("treat");
    cat.run(400, () => !cat.state.errand);
    expect(cat.state.errand).toBeNull();
    expect(nearestTreat(0, 0)).toBeDefined();
    cat.run(20);
    expect(cat.state.errand).toBeNull();
  });
});

describe("errands", () => {
  /** Let the next errand roll succeed: the cat is resting and the dice say yes. */
  function readyForErrand(cat: CatHarness) {
    cat.pointTo(cat.state.nekoPosX, cat.state.nekoPosY);
    cat.run(3);
    cat.state.errandCooldown = 1;
    cat.random.mockReturnValue(0.2);
  }

  it("goes to sit in a box, naps there, and gets up again", () => {
    const cat = createCatHarness({ bubbleEnabled: true });
    const box = cat.add("div", {
      attrs: { "data-oneko-box": "" },
      rect: { left: 500, top: 400, width: 60, height: 40 },
    });
    readyForErrand(cat);
    cat.run(1);
    expect(cat.state.errand).toMatchObject({
      kind: "box",
      el: box,
      arrived: false,
    });
    cat.random.mockReturnValue(0.5);
    cat.run(200, () => cat.state.errand?.kind === "box" && cat.state.errand.arrived);
    expect(cat.distanceTo(530, 422)).toBeLessThan(64);
    expect(BOX_MESSAGES).toContain(cat.bubbleText());
    cat.run(1);
    expect(cat.states.at(-1)).toBe("sleeping");
    cat.run(400, () => !cat.state.errand);
    expect(cat.state.errand).toBeNull();
  });

  it("ignores boxes too small for the cat and things off screen", () => {
    const cat = createCatHarness();
    cat.add("div", {
      attrs: { "data-oneko-box": "" },
      rect: { left: 500, top: 400, width: 10, height: 10 },
    });
    cat.add("div", {
      attrs: { "data-oneko-knockable": "" },
      rect: { left: 900, top: 400, width: 30, height: 30 },
    });
    readyForErrand(cat);
    cat.run(1);
    expect(cat.state.errand).toBeNull();
  });

  it("stares, then knocks a knockable off its shelf; it comes back later", async () => {
    vi.useFakeTimers();
    const cat = createCatHarness({
      bubbleEnabled: true,
      meow: true,
      initialPos: { x: 100, y: 230 },
    });
    const vase = cat.add("div", {
      attrs: { "data-oneko-knockable": "" },
      rect: { left: 400, top: 200, width: 40, height: 40 },
    });
    readyForErrand(cat);
    cat.run(1);
    expect(cat.state.errand).toMatchObject({
      kind: "knock",
      el: vase,
      direction: 1,
    });
    cat.random.mockReturnValue(0.5);
    cat.run(200, () => cat.state.errand?.kind === "knock" && cat.state.errand.phase === "stare");
    // It stands on the left, the side it will push from.
    expect(cat.state.nekoPosX).toBeLessThan(400);
    expect(KNOCK_STARE_MESSAGES).toContain(cat.bubbleText());
    expect(vase.animations).toHaveLength(0);

    cat.run(20, () => !cat.state.errand);
    expect(cat.state.errand).toBeNull();
    expect(vase.animations).toHaveLength(1);
    const [fall] = vase.animations;
    expect(JSON.stringify(fall.keyframes.at(-1))).toContain("translate(48px, 356px)");
    expect(KNOCK_MESSAGES).toContain(cat.bubbleText());

    // Knocked over, it is not a target until it is tidied up.
    readyForErrand(cat);
    cat.run(1);
    expect(cat.state.idleTime).toBeGreaterThan(0);
    expect(cat.state.errand).toBeNull();

    vi.advanceTimersByTime(5000);
    expect(fall.reversed).toBe(true);
    expect(fall.playbackRate).toBe(2);
    fall.finish();
    await fall.finished;
    await Promise.resolve();
    expect(fall.cancelled).toBe(true);
    readyForErrand(cat);
    cat.run(1);
    expect(cat.state.errand).toMatchObject({ kind: "knock", el: vase });
  });

  // BUG: the knock's hiss is swallowed by the shared 20-tick sound cooldown. Arriving beside the
  // knockable flips the state from "moving" to "idle", which meows and starts the cooldown; the
  // paw swipe comes 12 ticks later (KNOCK_STARE_FRAMES), so playSound(deps, "hiss") is skipped.
  // With meow on, knocking something over is silent in practice.
  it.fails("hisses as it knocks something over", () => {
    const cat = createCatHarness({
      meow: true,
      initialPos: { x: 100, y: 230 },
    });
    const vase = cat.add("div", {
      attrs: { "data-oneko-knockable": "" },
      rect: { left: 400, top: 200, width: 40, height: 40 },
    });
    readyForErrand(cat);
    cat.run(1);
    cat.random.mockReturnValue(0.5);
    cat.run(300, () => vase.animations.length > 0);
    expect(vase.animations).toHaveLength(1);
    expect(cat.sounds.at(-1)?.src).toMatch(/Cat_hiss/);
  });

  it("knocks toward the left when the cat comes from the right", () => {
    const cat = createCatHarness({ initialPos: { x: 700, y: 230 } });
    cat.add("div", {
      attrs: { "data-oneko-knockable": "" },
      rect: { left: 400, top: 200, width: 40, height: 40 },
    });
    readyForErrand(cat);
    cat.run(1);
    expect(cat.state.errand).toMatchObject({ kind: "knock", direction: -1 });
  });

  it("puts every knocked thing back when restoreKnocked runs", () => {
    vi.useFakeTimers();
    const cat = createCatHarness({ initialPos: { x: 380, y: 230 } });
    const vase = cat.add("div", {
      attrs: { "data-oneko-knockable": "" },
      rect: { left: 400, top: 200, width: 40, height: 40 },
    });
    readyForErrand(cat);
    cat.random.mockReturnValue(0.2);
    cat.run(1);
    cat.random.mockReturnValue(0.5);
    cat.run(200, () => vase.animations.length > 0);
    expect(vase.animations).toHaveLength(1);
    restoreKnocked();
    expect(vase.animations[0].cancelled).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("drops a box or knock errand when picked up", () => {
    const cat = createCatHarness({ grabbable: true });
    const box = cat.add("div", {
      attrs: { "data-oneko-box": "" },
      rect: { left: 500, top: 400, width: 60, height: 40 },
    });
    cat.state.errand = {
      kind: "box",
      el: box as unknown as Element,
      frames: 0,
      arrived: false,
    };
    pointer(cat, "pointerdown", 100, 100, 0);
    expect(cat.state.errand).toBeNull();
  });

  it("abandons an errand whose element disappears", () => {
    const cat = createCatHarness();
    const box = cat.add("div", {
      attrs: { "data-oneko-box": "" },
      rect: { left: 500, top: 400, width: 60, height: 40 },
    });
    cat.state.errand = {
      kind: "box",
      el: box as unknown as Element,
      frames: 0,
      arrived: false,
    };
    cat.run(2);
    expect(cat.state.errand).not.toBeNull();
    box.remove();
    cat.run(1);
    expect(cat.state.errand).toBeNull();
  });
});

describe("controls: goTo and sit", () => {
  it("walks to a point and settles the promise on arrival", async () => {
    const cat = createCatHarness();
    const controls = createCatControls(cat.deps.stateRef);
    const trip = controls.goTo({ x: 600, y: 400 });
    cat.pointTo(50, 50);
    cat.run(300, () => cat.state.errand?.kind === "goTo" && cat.state.errand.arrived);
    await expect(trip).resolves.toBe(true);
    expect(cat.distanceTo(600, 400)).toBeLessThan(14);
    // It stays there, ignoring the pointer, until told to follow.
    cat.run(20);
    expect(cat.distanceTo(600, 400)).toBeLessThan(14);
    controls.follow();
    cat.run(100);
    expect(cat.distanceTo(50, 50)).toBeLessThan(30);
  });

  it("settles just below an element, or above it when there is no room", async () => {
    const cat = createCatHarness();
    const controls = createCatControls(cat.deps.stateRef);
    const card = cat.add("div", {
      attrs: { id: "card" },
      rect: { left: 300, top: 100, width: 100, height: 50 },
    });
    const trip = controls.goTo("#card");
    cat.run(300, () => cat.state.errand?.kind === "goTo" && cat.state.errand.arrived);
    await expect(trip).resolves.toBe(true);
    expect(cat.distanceTo(350, 150 + TILE / 2 + 4)).toBeLessThan(14);

    card.rect = { left: 300, top: 540, width: 100, height: 50 };
    void controls.goTo(card as unknown as Element);
    cat.run(300, () => cat.state.errand?.kind === "goTo" && cat.state.errand.arrived);
    expect(cat.distanceTo(350, 540 - TILE / 2 - 4)).toBeLessThan(14);
  });

  it("reports false when the element leaves the page", async () => {
    const cat = createCatHarness();
    const card = cat.add("div", {
      rect: { left: 300, top: 100, width: 100, height: 50 },
    });
    const trip = createCatControls(cat.deps.stateRef).goTo(card as unknown as Element);
    cat.run(2);
    card.remove();
    cat.run(1);
    await expect(trip).resolves.toBe(false);
    expect(cat.state.errand).toBeNull();
  });

  it("sits still when asked, wherever the pointer goes", () => {
    const cat = createCatHarness();
    createCatControls(cat.deps.stateRef).sit();
    cat.pointTo(600, 500);
    cat.run(30);
    expect([cat.state.nekoPosX, cat.state.nekoPosY]).toEqual([100, 100]);
  });
});

describe("page reactions in play", () => {
  it("says an element's data-oneko-say text after a short hover, or at once on focus", () => {
    vi.useFakeTimers();
    const cat = createCatHarness({ bubbleEnabled: true });
    const link = cat.add("a", {
      attrs: { "data-oneko-say": "  read this!  " },
      rect: { left: 120, top: 100, width: 50, height: 20 },
    });
    const icon = cat.add("span", { parent: link });
    fire(cat.document, "mouseover", { target: icon });
    vi.advanceTimersByTime(300);
    cat.frame();
    expect(cat.state.bubbleVisible).toBe(false);
    vi.advanceTimersByTime(100);
    cat.frame();
    expect(cat.bubbleText()).toBe("read this!");

    cat.state.bubbleVisible = false;
    link.setAttribute("data-oneko-say", "focused");
    fire(cat.document, "focusin", { target: link });
    cat.frame();
    expect(cat.bubbleText()).toBe("focused");
  });

  it("stays quiet for say text when bubbles are off, or when the hover moves away", () => {
    vi.useFakeTimers();
    const cat = createCatHarness({ bubbleEnabled: true });
    const link = cat.add("a", { attrs: { "data-oneko-say": "hi" } });
    fire(cat.document, "mouseover", { target: link });
    fire(cat.document, "mouseover", { target: cat.document.body });
    vi.advanceTimersByTime(1000);
    expect(cat.state.sayRequest).toBeNull();

    cat.state.cfg.bubbleEnabled = false;
    fire(cat.document, "focusin", { target: link });
    expect(cat.state.sayRequest).toBeNull();
  });

  it("greets a returning visitor and remembers the visit", () => {
    const cat = createCatHarness({ affection: true, bubbleEnabled: true });
    cat.window.localStorage.setItem(
      "oneko:affection",
      JSON.stringify({ version: 1, affection: 20, lastVisit: 0 }),
    );
    cat.frame();
    expect(cat.state.affection).toBe(20);
    expect(GREETINGS[3]).toContain(cat.bubbleText());
    expect(JSON.parse(cat.window.localStorage.getItem("oneko:affection")!).affection).toBe(20);
  });

  it("follows the visitor's clock when time of day is on", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 5, 2, 0));
    const cat = createCatHarness({ timeOfDay: true });
    cat.frame();
    expect(cat.state.mood).toEqual({ speed: 0.7, freerun: 0.25, idle: 0.35 });
    cat.state.cfg.timeOfDay = false;
    cat.frame();
    expect(cat.state.mood).toEqual({ speed: 1, freerun: 1, idle: 1 });
  });

  it("wears a seasonal hat that moves with the sprite and comes off on dispose", () => {
    const cat = createCatHarness({ seasonal: "winter" });
    cat.pointTo(400, 100);
    cat.frame();
    const hat = cat.catEl.querySelector("[data-oneko-hat]");
    expect(hat?.getAttribute("data-oneko-hat")).toBe("winter");
    expect(cat.state.season).toBe("winter");
    expect(hat?.style.transform).toMatch(/^translate\(/);
    cat.play!.dispose();
    expect(hat?.isConnected).toBe(false);
    expect(cat.state.season).toBeNull();
  });

  it("calls onCatchCursor when it catches up after a long chase", () => {
    const onCatchCursor = vi.fn();
    const cat = createCatHarness({ onCatchCursor });
    cat.pointTo(600, 100);
    cat.run(300, () => cat.state.idleTime > 1);
    expect(onCatchCursor).toHaveBeenCalledOnce();
    // A short hop does not count.
    cat.pointTo(cat.state.nekoPosX + 60, cat.state.nekoPosY);
    cat.run(100, () => cat.state.idleTime > 1);
    expect(onCatchCursor).toHaveBeenCalledOnce();
  });
});

describe("dispose", () => {
  it("stops listening, cancels requests, and saves affection", async () => {
    const cat = createCatHarness({
      grabbable: true,
      treats: true,
      affection: true,
    });
    cat.frame();
    cat.state.affection = 7;
    const trip = createCatControls(cat.deps.stateRef).goTo({ x: 500, y: 500 });
    cat.play!.dispose();
    await expect(trip).resolves.toBe(false);
    expect(cat.state.errand).toBeNull();
    expect(JSON.parse(cat.window.localStorage.getItem("oneko:affection")!).affection).toBe(7);

    pointer(cat, "pointerdown", 100, 100, 0);
    expect(cat.state.grab).toBeNull();
    fire(cat.document, "dblclick", {
      target: cat.document.body,
      clientX: 400,
      clientY: 300,
    });
    expect(cat.document.querySelectorAll("[data-oneko-treat]")).toHaveLength(0);
  });

  it("drops a grab in progress", () => {
    const cat = createCatHarness({ grabbable: true });
    pointer(cat, "pointerdown", 100, 300, 0);
    pointer(cat, "pointermove", 300, 300, 80);
    pointer(cat, "pointerup", 300, 300, 90);
    cat.play!.dispose();
    expect(cat.state.grab).toBeNull();
    expect(cat.window.pendingFrames).toBe(0);
  });
});
