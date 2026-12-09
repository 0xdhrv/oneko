import { expect, it, vi } from "vitest";
import { KONAMI_SEQUENCE } from "./constants";
import { ONEKO_DEFAULTS } from "./defaults";
import { createInitialCatState } from "./initial-state";
import { createKonamiHandler, type DebugTools } from "./konami";

function setup() {
  const stateRef = { current: createInitialCatState(ONEKO_DEFAULTS) };
  const tools: DebugTools = { attach: vi.fn(), show: vi.fn(), remove: vi.fn() };
  let resolve!: (tools: DebugTools) => void;
  let reject!: (error: unknown) => void;
  const load = vi.fn(
    () =>
      new Promise<DebugTools>((res, rej) => {
        resolve = res;
        reject = rej;
      }),
  );
  const konami = createKonamiHandler(stateRef, load);
  const enter = () => {
    for (const code of KONAMI_SEQUENCE) konami.onKeyDown({ code } as KeyboardEvent);
  };
  return {
    stateRef,
    tools,
    load,
    konami,
    enter,
    resolve: () => resolve(tools),
    reject: (error: unknown) => reject(error),
  };
}

const flush = () => new Promise((done) => setTimeout(done));

it("loads the debug tools once and toggles them afterwards", async () => {
  const { stateRef, tools, load, enter, resolve } = setup();
  enter();
  expect(load).toHaveBeenCalledOnce();
  expect(stateRef.current.debugMode).toBe(true);
  resolve();
  await flush();
  expect(tools.attach).toHaveBeenCalledOnce();
  expect(tools.show).toHaveBeenLastCalledWith(true);

  stateRef.current.paused = true;
  stateRef.current.noFollow = true;
  enter();
  expect(stateRef.current).toMatchObject({
    debugMode: false,
    paused: false,
    noFollow: false,
  });
  expect(tools.show).toHaveBeenLastCalledWith(false);

  enter();
  expect(tools.show).toHaveBeenLastCalledWith(true);
  expect(load).toHaveBeenCalledOnce();
  expect(tools.attach).toHaveBeenCalledOnce();
});

it("attaches hidden tools when the code is entered again before they load", async () => {
  const { stateRef, tools, load, enter, resolve } = setup();
  enter();
  enter();
  expect(stateRef.current.debugMode).toBe(false);
  resolve();
  await flush();
  expect(load).toHaveBeenCalledOnce();
  expect(tools.attach).toHaveBeenCalledOnce();
  expect(tools.show).toHaveBeenLastCalledWith(false);
});

it("resets debug mode when the tools fail to load, so the code can be retried", async () => {
  const { stateRef, load, enter, reject } = setup();
  enter();
  reject(new Error("offline"));
  await flush();
  expect(stateRef.current.debugMode).toBe(false);
  enter();
  expect(load).toHaveBeenCalledTimes(2);
});

it("removes loaded tools on dispose and ignores tools that load after it", async () => {
  const loaded = setup();
  loaded.enter();
  loaded.resolve();
  await flush();
  loaded.konami.dispose();
  expect(loaded.tools.remove).toHaveBeenCalledOnce();

  const late = setup();
  late.enter();
  late.konami.dispose();
  late.resolve();
  await flush();
  expect(late.tools.attach).not.toHaveBeenCalled();
});
