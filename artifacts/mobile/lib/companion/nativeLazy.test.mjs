import test from "node:test";
import assert from "node:assert/strict";

import { isComponentType, nativeLazyLoader, nitroAvailable } from "./nativeLazy.ts";

const Fallback = () => null;
const Real = () => null;

function loader(over = {}) {
  const calls = [];
  let imported = 0;
  const load = nativeLazyLoader({
    available: () => true,
    load: async () => {
      imported += 1;
      return { default: Real };
    },
    fallback: Fallback,
    onFallback: (reason) => calls.push(reason),
    ...over,
  });
  return { load, calls, imported: () => imported };
}

test("resolves to the real component when the native module is there", async () => {
  const { load, calls } = loader();
  assert.equal((await load()).default, Real);
  assert.deepEqual(calls, []);
});

test("never imports when the native module is missing (no FATAL from Metro's guarded require)", async () => {
  let imported = false;
  const { load, calls } = loader({
    available: () => false,
    load: async () => {
      imported = true;
      throw new Error("Failed to get NitroModules");
    },
  });
  assert.equal((await load()).default, Fallback);
  assert.equal(imported, false);
  assert.deepEqual(calls, ["unavailable"]);
});

test("a probe that throws counts as missing", async () => {
  const { load, calls } = loader({
    available: () => {
      throw new Error("probe");
    },
  });
  assert.equal((await load()).default, Fallback);
  assert.deepEqual(calls, ["unavailable"]);
});

test("an import that throws or rejects resolves to the fallback", async () => {
  for (const failing of [
    async () => {
      throw new Error("boom");
    },
    () => Promise.reject(new Error("boom")),
  ]) {
    const { load, calls } = loader({ load: failing });
    assert.equal((await load()).default, Fallback);
    assert.deepEqual(calls, ["import_failed"]);
  }
});

test("an import that resolves to undefined, or to no component, resolves to the fallback", async () => {
  for (const value of [undefined, null, {}, { default: undefined }, { default: "x" }, { default: 3 }]) {
    const { load, calls } = loader({ load: async () => value });
    const resolved = await load();
    assert.equal(resolved.default, Fallback, JSON.stringify(value));
    assert.ok(isComponentType(resolved.default));
    assert.deepEqual(calls, ["not_a_component"]);
  }
});

test("memo and forwardRef objects, and classes, count as components", async () => {
  const memo = { $$typeof: Symbol.for("react.memo"), type: Real };
  const { load } = loader({ load: async () => ({ default: memo }) });
  assert.equal((await load()).default, memo);
  assert.ok(isComponentType(class extends Object {}));
});

test("a throwing onFallback never breaks the fallback", async () => {
  const load = nativeLazyLoader({
    available: () => false,
    load: async () => ({ default: Real }),
    fallback: Fallback,
    onFallback: () => {
      throw new Error("callback");
    },
  });
  assert.equal((await load()).default, Fallback);
});

test("the loader always resolves to a component, whatever happens", async () => {
  const outcomes = [true, false];
  const imports = [async () => ({ default: Real }), async () => undefined, async () => { throw new Error("x"); }];
  for (const ok of outcomes) {
    for (const imp of imports) {
      const resolved = await nativeLazyLoader({ available: () => ok, load: imp, fallback: Fallback })();
      assert.ok(isComponentType(resolved.default));
    }
  }
});

test("nitroAvailable: the turbo module or the installed proxy", () => {
  assert.equal(nitroAvailable({ proxy: undefined, turboModule: null }), false);
  assert.equal(nitroAvailable({ proxy: undefined, turboModule: undefined }), false);
  assert.equal(nitroAvailable({ proxy: undefined, turboModule: {} }), true);
  assert.equal(nitroAvailable({ proxy: {}, turboModule: null }), true);
});

test("nitroAvailable: with the proxy installed, the hybrid object must exist", () => {
  const proxy = (names) => ({ hasHybridObject: (n) => names.includes(n) });
  assert.equal(nitroAvailable({ proxy: proxy(["RiveFileFactory"]), turboModule: {} }, "RiveFileFactory"), true);
  assert.equal(nitroAvailable({ proxy: proxy([]), turboModule: {} }, "RiveFileFactory"), false);
  assert.equal(nitroAvailable({ proxy: {}, turboModule: {} }, "RiveFileFactory"), true);
});
