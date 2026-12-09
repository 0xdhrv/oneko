import { afterEach, expect, it, vi } from "vitest";
import { startAnimationLoop } from "./animation-loop";
import type { CatRuntimeState } from "./types";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("ticks at 10fps, stops while hidden, resumes without catch-up, and cleans up", () => {
  vi.useFakeTimers();
  const doc = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("document", doc);
  const state = {
    current: { paused: false, cfg: { paused: false } } as CatRuntimeState,
  };
  const frame = vi.fn();
  const stop = startAnimationLoop(state, frame);
  vi.advanceTimersByTime(1000);
  expect(frame).toHaveBeenCalledTimes(10);
  state.current.paused = true;
  vi.advanceTimersByTime(1000);
  expect(frame).toHaveBeenCalledTimes(10);
  doc.hidden = true;
  doc.dispatchEvent(new Event("visibilitychange"));
  expect(vi.getTimerCount()).toBe(0);
  vi.advanceTimersByTime(2000);
  state.current.paused = false;
  doc.hidden = false;
  doc.dispatchEvent(new Event("visibilitychange"));
  vi.advanceTimersByTime(100);
  expect(frame).toHaveBeenCalledTimes(11);
  stop();
  doc.dispatchEvent(new Event("visibilitychange"));
  expect(vi.getTimerCount()).toBe(0);
});

it("honors the public pause option independently of debug playback and resumes in place", () => {
  vi.useFakeTimers();
  vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
  const state = {
    current: { paused: false, cfg: { paused: true } } as CatRuntimeState,
  };
  const frame = vi.fn();
  const stop = startAnimationLoop(state, frame);
  vi.advanceTimersByTime(1000);
  expect(frame).not.toHaveBeenCalled();
  state.current.cfg.paused = false;
  vi.advanceTimersByTime(100);
  expect(frame).toHaveBeenCalledTimes(1);
  state.current.cfg.paused = true;
  vi.advanceTimersByTime(1000);
  expect(frame).toHaveBeenCalledTimes(1);
  stop();
});

const cat = () => ({
  current: { paused: false, cfg: { paused: false } } as CatRuntimeState,
});

it("drives every cat from one timer in mount order and stops it when the last one leaves", () => {
  vi.useFakeTimers();
  const doc = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("document", doc);
  const calls: string[] = [];
  const first = cat();
  const second = cat();
  const stopFirst = startAnimationLoop(first, () => calls.push("first"));
  const stopSecond = startAnimationLoop(second, () => calls.push("second"));
  expect(vi.getTimerCount()).toBe(1);
  vi.advanceTimersByTime(100);
  expect(calls).toEqual(["first", "second"]);

  // A restart (for example after a zIndex change) keeps the cat's place in line.
  stopFirst();
  const stopRestarted = startAnimationLoop(first, () => calls.push("restarted"));
  calls.length = 0;
  vi.advanceTimersByTime(100);
  expect(calls).toEqual(["restarted", "second"]);
  expect(vi.getTimerCount()).toBe(1);

  second.current.paused = true;
  calls.length = 0;
  vi.advanceTimersByTime(100);
  expect(calls).toEqual(["restarted"]);

  stopRestarted();
  stopRestarted();
  expect(vi.getTimerCount()).toBe(1);
  stopSecond();
  expect(vi.getTimerCount()).toBe(0);
  doc.dispatchEvent(new Event("visibilitychange"));
  expect(vi.getTimerCount()).toBe(0);

  const frame = vi.fn();
  const stopThird = startAnimationLoop(cat(), frame);
  vi.advanceTimersByTime(100);
  expect(frame).toHaveBeenCalledOnce();
  stopThird();
  expect(vi.getTimerCount()).toBe(0);
});

it("does not tick a cat that left earlier in the same tick", () => {
  vi.useFakeTimers();
  vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
  const later = vi.fn();
  let stopLater = () => {};
  const stopFirst = startAnimationLoop(cat(), () => stopLater());
  stopLater = startAnimationLoop(cat(), later);
  vi.advanceTimersByTime(100);
  expect(later).not.toHaveBeenCalled();
  stopFirst();
  expect(vi.getTimerCount()).toBe(0);
});
