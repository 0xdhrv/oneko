import { afterEach, expect, it, vi } from "vitest";
import { createCatHarness } from "@/lib/test-support/cat-harness";
import { fire } from "@/lib/test-support/fake-dom";
import { CIRCLE_LOOP_MESSAGES, MOUSE_LOOP_WINDING_CAP, MOVING_MESSAGES } from "../constants";
import { createMouseMoveHandler } from "./mouse";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Move the pointer around a circle in `steps` steps per turn. */
function circle(move: (x: number, y: number) => void, turns: number, steps = 16, sign = 1) {
  for (let i = 1; i <= turns * steps; i++) {
    const angle = (sign * i * 2 * Math.PI) / steps;
    move(400 + 100 * Math.cos(angle), 300 + 100 * Math.sin(angle));
  }
}

function setup() {
  const cat = createCatHarness({ bubbleEnabled: true });
  const onMove = createMouseMoveHandler(cat.deps);
  const move = (clientX: number, clientY: number) => onMove({ clientX, clientY } as MouseEvent);
  return { cat, move };
}

it("tracks the pointer position", () => {
  const { cat, move } = setup();
  move(321, 123);
  expect([cat.state.mousePosX, cat.state.mousePosY]).toEqual([321, 123]);
  // Works as a real document listener too.
  cat.document.addEventListener("mousemove", createMouseMoveHandler(cat.deps) as EventListener);
  fire(cat.document, "mousemove", { clientX: 50, clientY: 60 });
  expect([cat.state.mousePosX, cat.state.mousePosY]).toEqual([50, 60]);
});

it("winds up as the pointer circles, either way, up to a cap", () => {
  const { cat, move } = setup();
  move(500, 300);
  circle(move, 1);
  expect(cat.state.mouseCircleWinding).toBeGreaterThan(2 * Math.PI - 0.5);
  circle(move, 5);
  expect(cat.state.mouseCircleWinding).toBe(MOUSE_LOOP_WINDING_CAP);

  const other = setup();
  other.move(500, 300);
  circle(other.move, 5, 16, -1);
  expect(other.cat.state.mouseCircleWinding).toBe(-MOUSE_LOOP_WINDING_CAP);
});

it("ignores tiny steps and straight lines", () => {
  const { cat, move } = setup();
  for (let i = 0; i < 50; i++) move(100 + i * 2, 100 + (i % 2));
  expect(cat.state.mouseCircleWinding).toBe(0);
  for (let i = 0; i < 20; i++) move(200 + i * 20, 100);
  expect(Math.abs(cat.state.mouseCircleWinding)).toBeLessThan(0.01);
});

it("unwinds over time once the circling stops", () => {
  const { cat, move } = setup();
  move(500, 300);
  circle(move, 1);
  cat.run(100);
  expect(cat.state.mouseCircleWinding).toBe(0);
  expect(cat.state.loopPrevAngle).toBeNull();
});

it("complains about circles in its bubble while chasing", () => {
  const { cat, move } = setup();
  move(500, 300);
  circle(move, 2);
  cat.random.mockReturnValue(0.001);
  cat.frame();
  expect(cat.state.bubbleVisible).toBe(true);
  expect(CIRCLE_LOOP_MESSAGES).toContain(cat.bubbleText());

  const calm = setup();
  calm.move(600, 500);
  calm.cat.random.mockReturnValue(0.001);
  calm.cat.frame();
  expect(MOVING_MESSAGES).toContain(calm.cat.bubbleText());
});
