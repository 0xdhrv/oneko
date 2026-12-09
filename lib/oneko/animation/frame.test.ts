import { afterEach, describe, expect, it, vi } from "vitest";
import { createCatHarness } from "@/lib/test-support/cat-harness";
import { defaultSpriteSets, TILE } from "../constants";
import { clearTreats } from "../treats";
import { restoreKnocked } from "./play";

afterEach(() => {
  clearTreats();
  restoreKnocked();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The CSS background-position for a sprite frame. */
const sprite = (name: keyof typeof defaultSpriteSets, index = 0) => {
  const [x, y] = defaultSpriteSets[name][index];
  return `${x * TILE}px ${y * TILE}px`;
};
const spritesOf = (name: keyof typeof defaultSpriteSets) =>
  defaultSpriteSets[name].map((_, index) => sprite(name, index));

describe("frame loop: chasing", () => {
  it("runs toward the pointer, faces it, and stops within the follow distance", () => {
    const cat = createCatHarness();
    cat.pointTo(500, 100);
    cat.run(3);
    expect(cat.state.nekoPosX).toBeGreaterThan(100);
    expect(cat.state.nekoPosY).toBeCloseTo(100, 0);
    expect(spritesOf("E")).toContain(cat.catEl.style.backgroundPosition);
    expect(cat.catEl.style.left).toBe(`${Math.floor(cat.state.nekoPosX - TILE / 2)}px`);
    expect(cat.catEl.style.transform).toMatch(/^scale\(1\) rotate\(/);

    cat.run(200, () => cat.state.idleTime > 0);
    expect(cat.distanceTo(500, 100)).toBeLessThan(cat.state.cfg.followDistance);
    const restingAt = { x: cat.state.nekoPosX, y: cat.state.nekoPosY };
    cat.run(5);
    expect(cat.state.nekoPosX).toBe(restingAt.x);
    expect(cat.state.nekoPosY).toBe(restingAt.y);
    expect(cat.catEl.style.backgroundPosition).toBe(sprite("idle"));
    expect(cat.state.idleTime).toBeGreaterThan(5);
  });

  it.each([
    ["N", 0, -200],
    ["NE", 200, -200],
    ["E", 200, 0],
    ["SE", 200, 200],
    ["S", 0, 200],
    ["SW", -200, 200],
    ["W", -200, 0],
    ["NW", -200, -200],
  ] as const)("uses the %s running sprite for that heading", (dir, dx, dy) => {
    const cat = createCatHarness({ initialPos: { x: 400, y: 300 } });
    cat.pointTo(400 + dx, 300 + dy);
    cat.run(2);
    expect(spritesOf(dir)).toContain(cat.catEl.style.backgroundPosition);
  });

  it("does not leave the viewport when the pointer is outside it", () => {
    const cat = createCatHarness({ viewport: { width: 300, height: 200 } });
    cat.pointTo(5000, -5000);
    cat.run(100);
    expect(cat.state.nekoPosX).toBe(300 - 16);
    expect(cat.state.nekoPosY).toBe(16);
  });

  it("walks around an obstacle on the page instead of through it", () => {
    const cat = createCatHarness({ initialPos: { x: 100, y: 300 } });
    // A tall paragraph between the cat and the pointer.
    cat.add("p", { rect: { left: 300, top: 150, width: 100, height: 300 } });
    cat.pointTo(600, 300);
    let crossed = false;
    const ticks = cat.run(400, () => {
      const { nekoPosX: x, nekoPosY: y } = cat.state;
      if (x > 300 && x < 400 && y > 150 && y < 450) crossed = true;
      return cat.state.idleTime > 0;
    });
    expect(ticks).toBeLessThan(400);
    expect(crossed).toBe(false);
    expect(cat.live.current.obstacleCount).toBe(1);
    expect(cat.distanceTo(600, 300)).toBeLessThan(40);
  });

  it("stands still when following is off", () => {
    const cat = createCatHarness({ followCursor: false });
    cat.pointTo(500, 500);
    cat.run(20);
    expect(cat.state.nekoPosX).toBe(100);
    expect(cat.state.nekoPosY).toBe(100);
  });
});

describe("frame loop: resting and sleep", () => {
  it("goes idle near the pointer, then falls asleep and reports each state once", () => {
    const onSleep = vi.fn();
    const cat = createCatHarness({ onSleep });
    cat.pointTo(300, 100);
    cat.run(200, () => cat.state.idleTime > 40);
    expect(cat.states).toEqual(["moving", "idle"]);
    // Past three times the idle threshold, the next idle roll picks a nap.
    cat.random.mockReturnValue(0.05);
    cat.run(1);
    expect(cat.state.idleAnimation).toBe("sleeping");
    expect(cat.states).toEqual(["moving", "idle", "sleeping"]);
    expect(onSleep).toHaveBeenCalledOnce();
    cat.run(10);
    expect(spritesOf("sleeping")).toContain(cat.catEl.style.backgroundPosition);
    expect(cat.states).toHaveLength(3);
    expect(onSleep).toHaveBeenCalledOnce();
  });

  it("wakes and chases again once the pointer is clearly out of reach", () => {
    const cat = createCatHarness();
    cat.state.idleAnimation = "sleeping";
    cat.state.idleTime = 50;
    cat.run(3);
    expect(cat.state.nekoPosX).toBe(100);
    cat.pointTo(500, 100);
    cat.run(3);
    expect(cat.state.idleAnimation).toBeNull();
    expect(cat.state.nekoPosX).toBeGreaterThan(100);
    expect(cat.states.at(-1)).toBe("moving");
  });

  it("plays a short idle animation, then returns to plain idle", () => {
    const cat = createCatHarness();
    cat.run(12);
    expect(cat.state.idleTime).toBeGreaterThanOrEqual(10);
    // Below three times the threshold the roll picks an awake animation: scratching itself.
    cat.random.mockReturnValue(0.05);
    cat.run(1);
    expect(cat.state.idleAnimation).toBe("scratchSelf");
    cat.random.mockReturnValue(0.5);
    cat.run(30);
    expect(cat.state.idleAnimation).toBeNull();
    expect(cat.states).toContain("scratchSelf");
    expect(cat.states.at(-1)).toBe("idle");
  });

  it("scratches the wall it is resting against", () => {
    const cat = createCatHarness({ initialPos: { x: 16, y: 300 } });
    cat.pointTo(16, 300);
    cat.run(12);
    // Roll under 10% to start an animation, then pick index 2 of [scratchSelf, tired, scratchWallW].
    cat.random.mockReturnValueOnce(0.05).mockReturnValueOnce(0.9);
    cat.run(1);
    expect(cat.state.idleAnimation).toBe("scratchWallW");
    cat.run(1);
    expect(spritesOf("scratchWallW")).toContain(cat.catEl.style.backgroundPosition);
  });

  it("never sleeps or tires when sleep is disabled", () => {
    const cat = createCatHarness({ sleepEnabled: false });
    cat.state.idleAnimation = "sleeping";
    cat.run(1);
    expect(cat.state.idleAnimation).toBeNull();
    cat.run(40);
    cat.random.mockReturnValue(0.05);
    cat.run(1);
    expect(cat.state.idleAnimation).toBe("scratchSelf");
  });
});

describe("frame loop: sounds", () => {
  const files = (cat: ReturnType<typeof createCatHarness>) =>
    cat.sounds.map((audio) => audio.src.slice(audio.src.lastIndexOf("/") + 1));

  it("stays silent unless meow is on", () => {
    const cat = createCatHarness();
    cat.pointTo(500, 100);
    cat.run(100);
    expect(cat.sounds).toEqual([]);
  });

  it("meows on state changes from the configured base path, with a cooldown", () => {
    const cat = createCatHarness({
      meow: true,
      volume: 0.3,
      soundBasePath: "/sounds/",
    });
    cat.pointTo(200, 100);
    cat.run(1);
    expect(cat.sounds).toHaveLength(1);
    expect(cat.sounds[0].src).toMatch(/^\/sounds\/Cat_baby_ambient\d\.ogg$/);
    expect(cat.sounds[0].volume).toBe(0.3);
    expect(cat.state.soundCooldown).toBe(20);
    // Arriving within the cooldown is quiet.
    cat.run(200, () => cat.state.idleTime > 0);
    expect(cat.states).toEqual(["moving", "idle"]);
    expect(cat.sounds).toHaveLength(1);
  });

  it("purrs on falling asleep", () => {
    const cat = createCatHarness({ meow: true });
    cat.state.idleTime = 40;
    cat.state.soundCooldown = 0;
    cat.random.mockReturnValue(0.05);
    cat.run(1);
    expect(cat.states).toEqual(["sleeping"]);
    expect(files(cat)).toEqual(["Cat_purr1.ogg"]);
  });

  it("uses the host's own clip for an event", () => {
    const cat = createCatHarness({
      meow: true,
      sounds: { moving: "https://cdn.test/mew.mp3" },
    });
    cat.pointTo(500, 100);
    cat.run(1);
    expect(cat.sounds.map((audio) => audio.src)).toEqual(["https://cdn.test/mew.mp3"]);
  });

  it("lets the next sound play when the browser blocks one", async () => {
    const { FakeAudio } = await import("@/lib/test-support/fake-dom");
    const cat = createCatHarness({ meow: true });
    FakeAudio.blocked = true;
    cat.pointTo(500, 100);
    cat.run(1);
    expect(cat.state.soundCooldown).toBe(20);
    await Promise.resolve();
    await Promise.resolve();
    expect(cat.state.soundCooldown).toBe(0);
  });
});

describe("frame loop: laser pointer", () => {
  it("catches the dot once when it reaches it, and again only after it got away", () => {
    const cat = createCatHarness({ laserPointer: true, meow: true });
    cat.pointTo(400, 100);
    cat.run(200, () => cat.state.laserCaught);
    expect(cat.state.laserCaught).toBe(true);
    expect(cat.sounds.some((audio) => /Cat_eat\d\.ogg$/.test(audio.src))).toBe(true);
    const eats = () => cat.sounds.filter((audio) => /Cat_eat/.test(audio.src)).length;
    const caught = eats();
    cat.run(40);
    expect(eats()).toBe(caught);
    // Slightly out of reach keeps it caught; well out of reach lets it go.
    cat.pointTo(cat.state.nekoPosX + cat.state.cfg.followDistance + 10, cat.state.nekoPosY);
    cat.state.idleAnimation = null;
    cat.frame();
    expect(cat.state.laserCaught).toBe(true);
    cat.pointTo(cat.state.nekoPosX + 300, cat.state.nekoPosY);
    cat.frame();
    expect(cat.state.laserCaught).toBe(false);
  });

  it("does nothing special without the laser", () => {
    const cat = createCatHarness();
    cat.pointTo(400, 100);
    cat.run(200, () => cat.state.idleTime > 0);
    expect(cat.state.laserCaught).toBe(false);
  });
});

describe("frame loop: live state and pause", () => {
  it("mirrors the cat into the live state every tick", () => {
    const cat = createCatHarness();
    cat.pointTo(400, 100);
    cat.run(3);
    expect(cat.live.current).toMatchObject({
      state: "moving",
      posX: cat.state.nekoPosX,
      posY: cat.state.nekoPosY,
      frameCount: 3,
      freerunActive: false,
      bubbleVisible: false,
      pathLength: cat.state.currentPath.length,
      obstacleCount: 0,
    });
    expect(cat.live.current.velMag).toBeGreaterThan(0);
    expect(cat.live.current.distToMouse).toBeGreaterThan(0);
  });

  it("does nothing while paused and picks up where it left off", () => {
    const cat = createCatHarness({ paused: true });
    cat.pointTo(400, 100);
    cat.run(20);
    expect(cat.state.frameCount).toBe(0);
    expect(cat.state.nekoPosX).toBe(100);
    expect(cat.states).toEqual([]);
    cat.state.cfg.paused = false;
    cat.run(2);
    expect(cat.state.frameCount).toBe(2);
    expect(cat.state.nekoPosX).toBeGreaterThan(100);
  });

  it("holds still while locked by debug controls", () => {
    const cat = createCatHarness();
    cat.state.stateLocked = true;
    cat.pointTo(400, 100);
    cat.run(10);
    expect(cat.state.nekoPosX).toBe(100);
    expect(cat.catEl.style.backgroundPosition).toBe(sprite("idle"));
  });
});

describe("frame loop: freerun", () => {
  it("bursts into a freerun with a bubble, then settles back to chasing", () => {
    const cat = createCatHarness({ freerunChance: 1, freerunDuration: 5, bubbleEnabled: true });
    cat.pointTo(700, 500);
    cat.random.mockReturnValue(0.4);
    cat.run(1);
    expect(cat.state.freerunMode).toBe(true);
    expect(cat.states).toEqual(["freerun"]);
    expect(cat.state.bubbleVisible).toBe(true);
    expect(cat.bubbleText()).toBeTruthy();
    cat.state.cfg.freerunChance = 0;
    cat.run(6);
    expect(cat.state.freerunMode).toBe(false);
    expect(cat.states.at(-1)).toBe("moving");
  });
});

describe("frame loop: zones", () => {
  it("steps out of a keep-out zone it finds itself in", () => {
    const cat = createCatHarness({
      initialPos: { x: 200, y: 200 },
      zones: [
        {
          id: "panel",
          type: "avoid",
          rect: { left: 150, top: 150, right: 250, bottom: 250 },
        },
      ],
    });
    cat.run(1);
    const { nekoPosX: x, nekoPosY: y } = cat.state;
    expect(x <= 150 - 20 || x >= 250 + 20 || y <= 150 - 20 || y >= 250 + 20).toBe(true);
    expect(cat.catEl.style.visibility).toBe("");
  });

  it("hides when the whole viewport is off limits", () => {
    const cat = createCatHarness({
      zones: [
        {
          id: "all",
          type: "avoid",
          rect: { left: -10, top: -10, right: 900, bottom: 700 },
        },
      ],
    });
    cat.pointTo(400, 300);
    cat.run(3);
    expect(cat.catEl.style.visibility).toBe("hidden");
    expect(cat.state.frameCount).toBe(0);
  });

  it("never enters a keep-out zone between it and the pointer", () => {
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
    cat.pointTo(600, 300);
    cat.run(100);
    expect(cat.state.nekoPosX).toBeLessThan(300);
  });

  it("visits a favorite spot now and then, walking onto what is inside it", () => {
    const cat = createCatHarness({
      initialPos: { x: 100, y: 300 },
      zoneAttractionChance: 1,
      zoneAttractionDuration: 10_000,
      zones: [
        { id: "rug", type: "attract", rect: { left: 500, top: 250, right: 600, bottom: 350 } },
      ],
    });
    // A heading on the rug is part of the spot, not something to walk around.
    cat.add("h2", { rect: { left: 510, top: 280, width: 80, height: 30 } });
    cat.add("p", { rect: { left: 200, top: 500, width: 100, height: 30 } });
    cat.run(60, () => cat.state.zoneState.targetId !== null);
    expect(cat.state.zoneState.targetId).toBe("rug");
    cat.run(80, () => cat.state.idleTime > 0);
    expect(cat.distanceTo(550, 300)).toBeLessThan(25);
    expect(cat.live.current.obstacleCount).toBe(1);
  });

  it("skips favorite spots while the laser toy is on", () => {
    const cat = createCatHarness({
      laserPointer: true,
      zoneAttractionChance: 1,
      zones: [
        { id: "rug", type: "attract", rect: { left: 500, top: 250, right: 600, bottom: 350 } },
      ],
    });
    cat.run(120);
    expect(cat.state.zoneState.targetId).toBeNull();
    expect(cat.distanceTo(100, 100)).toBeLessThan(25);
  });
});
