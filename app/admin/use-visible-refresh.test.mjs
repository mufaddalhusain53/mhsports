import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const code = ts.transpileModule(
  readFileSync(new URL("./use-visible-refresh.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } }
).outputText;

test("refreshes on return, defers while busy, and removes its listener", async () => {
  const originalDocument = globalThis.document;
  const originalWindow = globalThis.window;
  const listeners = new Set();
  globalThis.document = {
    visibilityState: "visible",
    addEventListener(type, listener) { if (type === "visibilitychange") listeners.add(listener); },
    removeEventListener(type, listener) { if (type === "visibilitychange") listeners.delete(listener); },
  };
  globalThis.window = { setTimeout, clearTimeout };
  const pending = { current: false };
  let cleanup;
  const react = {
    useRef() { return pending; },
    useEffect(effect) { cleanup?.(); cleanup = effect(); },
  };
  const exports = {};
  new Function("require", "exports", code)((name) => {
    if (name === "react") return react;
    throw new Error(`Unexpected dependency: ${name}`);
  }, exports);

  try {
    let refreshes = 0;
    const refresh = () => { refreshes++; };
    const change = (state) => {
      document.visibilityState = state;
      for (const listener of listeners) listener();
    };
    exports.useVisibleRefresh(refresh, false);
    change("hidden");
    assert.equal(refreshes, 0);
    change("visible");
    assert.equal(refreshes, 1);

    exports.useVisibleRefresh(refresh, true);
    change("hidden");
    change("visible");
    assert.equal(refreshes, 1);
    exports.useVisibleRefresh(refresh, false);
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(refreshes, 2);

    exports.useVisibleRefresh(refresh, true);
    change("hidden");
    change("visible");
    change("hidden");
    exports.useVisibleRefresh(refresh, false);
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(refreshes, 2);
    change("visible");
    assert.equal(refreshes, 3);

    cleanup();
    change("hidden");
    change("visible");
    assert.equal(refreshes, 3);
    assert.equal(listeners.size, 0);
  } finally {
    cleanup?.();
    globalThis.document = originalDocument;
    globalThis.window = originalWindow;
  }
});
