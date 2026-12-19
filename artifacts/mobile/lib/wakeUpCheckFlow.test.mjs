// D-027 (QA-01): renders the real WakeUpCheckFlow with a small hook runtime and drives it.
// The Stop bar must appear after 2 minutes and after 3 failed tries, a photo check that can't
// run must turn into math, and the run's record must survive a return to the ringing screen.
// Never rendered in a preview: it is part of the alarm flow.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as checksLib from "./wakeUpChecks.ts";
import * as fallback from "./wakeUpCheckFallback.ts";

const tick = () => new Promise((resolve) => setImmediate(resolve));

function harness({ checks = ["math"], runKey = "run-1", clock, stored = null } = {}) {
  const hooks = [], effects = [], timers = new Map(), stops = [];
  let cursor, tree;
  const jsx = (type, props, key) => ({ type, props: props ?? {}, key });
  const source = ts.transpileModule(readFileSync(new URL("../components/recital/WakeUpCheckFlow.tsx", import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const modules = {
    "@/lib/contracts/tokens": {lightColors:{}},
    "react-native-safe-area-context": {useSafeAreaInsets: () => ({top:0,bottom:0})},
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
    react: {
      useState: (initial) => {
        const i = cursor++;
        if (!(i in hooks)) hooks[i] = typeof initial === "function" ? initial() : initial;
        return [hooks[i], (value) => { hooks[i] = typeof value === "function" ? value(hooks[i]) : value; }];
      },
      useRef: (initial) => {
        const i = cursor++;
        return (hooks[i] ??= { current: initial });
      },
      useEffect: (effect, deps) => {
        const i = cursor++, previous = hooks[i];
        if (!previous || deps.some((v, n) => v !== previous.deps[n])) {
          effects.push(() => {
            previous?.cleanup?.();
            hooks[i] = { deps, cleanup: effect() };
          });
        }
      },
    },
    "@/components/ui/TapTarget": { Pressable: "Pressable" },
    "react-native": { ActivityIndicator: "ActivityIndicator", Pressable: "Pressable", Text: "Text", View: "View" },
    "@react-native-async-storage/async-storage": {
      __esModule: true,
      default: { getItem: async () => stored, setItem: async () => {}, removeItem: async () => {} },
    },
    "react-i18next": { useTranslation: () => ({ t: (key) => key }) },
    "@/hooks/useColors": { useColors: () => ({}) },
    "@/lib/wakeUpChecks": checksLib,
    // The real rules, on the test's clock.
    "@/lib/wakeUpCheckFallback": {
      ...fallback,
      monotonicNow: () => clock.now,
      checkAttemptsFor: (key, now = clock.now) => fallback.checkAttemptsFor(key, now),
    },
    "./MathChallenge": { __esModule: true, default: "MathChallenge" },
    "./WakeUpPhraseTyping": { __esModule: true, default: "WakeUpPhraseTyping" },
    "./DevotionalCamera": { __esModule: true, default: "DevotionalCamera" },
  };
  const module = { exports: {} };
  runInNewContext(source, {
    module, exports: module.exports, JSON, Date,
    require: (name) => {
      if (!(name in modules)) throw new Error(`Unexpected import: ${name}`);
      return modules[name];
    },
    setTimeout: (callback, ms) => { const key = {}; timers.set(key, { callback, ms }); return key; },
    clearTimeout: (key) => timers.delete(key),
  });
  const Flow = module.exports.default;
  const nodes = (node) => (!node || typeof node !== "object") ? [] : [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)];
  function render() {
    cursor = 0;
    tree = Flow({
      checks, difficulty: 2, progressKey: "progress", runKey,
      onComplete: () => {}, onReturnToRinging: () => {}, onStop: () => stops.push(true),
    });
    effects.splice(0).forEach((effect) => effect());
    return tree;
  }
  render();
  return {
    render,
    find: (pred) => nodes(tree).find(pred),
    byTestId: (id) => nodes(tree).find((n) => n.props?.testID === id),
    byType: (type) => nodes(tree).find((n) => n.type === type),
    timers, stops,
    async settle() { await tick(); render(); },
    fireTimers() { for (const [key, t] of [...timers]) { timers.delete(key); t.callback(); } render(); },
    unmount() { hooks.forEach((hook) => hook?.cleanup?.()); },
  };
}

test("the Stop bar appears after 2 minutes in the checks, and Stop calls straight through", async () => {
  fallback.resetCheckAttemptsForTests();
  const clock = { now: 10_000 };
  const h = harness({ clock });
  await h.settle();
  assert.ok(h.byType("MathChallenge"), "the math check shows");
  assert.equal(h.byTestId("wake-up-check-stop-bar"), undefined);
  const waits = [...h.timers.values()].map((t) => t.ms);
  assert.deepEqual(waits, [fallback.STOP_AFTER_MS], "one 2-minute timer");
  clock.now += fallback.STOP_AFTER_MS;
  h.fireTimers();
  assert.ok(h.byTestId("wake-up-check-stop-bar"), "Stop shows after 2 minutes");
  h.byTestId("wake-up-check-stop").props.onPress();
  assert.equal(h.stops.length, 1);
  h.unmount();
});

test("the Stop bar appears after 3 failed tries, before the 2 minutes", async () => {
  fallback.resetCheckAttemptsForTests();
  const h = harness({ clock: { now: 0 } });
  await h.settle();
  for (let i = 0; i < 2; i++) { h.byType("MathChallenge").props.onFailure(); h.render(); }
  assert.equal(h.byTestId("wake-up-check-stop-bar"), undefined, "2 tries: not yet");
  h.byType("MathChallenge").props.onFailure(); h.render();
  assert.ok(h.byTestId("wake-up-check-stop-bar"), "3 tries: Stop");
  h.unmount();
});

test("back to ringing and in again keeps the run: the tries and the clock carry over", async () => {
  fallback.resetCheckAttemptsForTests();
  const clock = { now: 0 };
  const first = harness({ clock });
  await first.settle();
  first.byType("MathChallenge").props.onFailure(); first.render();
  first.byType("MathChallenge").props.onFailure(); first.render();
  first.unmount();
  clock.now = 90_000;
  const again = harness({ clock });
  await again.settle();
  assert.equal(again.byTestId("wake-up-check-stop-bar"), undefined);
  assert.deepEqual([...again.timers.values()].map((t) => t.ms), [30_000], "the rest of the 2 minutes");
  again.byType("MathChallenge").props.onFailure(); again.render();
  assert.ok(again.byTestId("wake-up-check-stop-bar"), "the third try of the run");
  again.unmount();
  // A new ring is a new run key: it starts fresh.
  const next = harness({ clock, runKey: "run-2" });
  await next.settle();
  assert.equal(next.byTestId("wake-up-check-stop-bar"), undefined);
  assert.deepEqual([...next.timers.values()].map((t) => t.ms), [fallback.STOP_AFTER_MS]);
  next.unmount();
});

test("a clock earlier than the start never delays the Stop past 2 minutes", async () => {
  fallback.resetCheckAttemptsForTests();
  const clock = { now: 5_000_000 };
  const first = harness({ clock });
  await first.settle();
  first.unmount();
  clock.now = 0; // far before the run's start
  const again = harness({ clock });
  await again.settle();
  for (const t of again.timers.values()) assert.ok(t.ms <= fallback.STOP_AFTER_MS, `timer ${t.ms}`);
  again.unmount();
});

test("a photo check that can't run turns into math, with a line saying why", async () => {
  fallback.resetCheckAttemptsForTests();
  const h = harness({ checks: ["devotional"], clock: { now: 0 } });
  await h.settle();
  const camera = h.byType("DevotionalCamera");
  assert.ok(camera);
  camera.props.onUnavailable("verification-unavailable"); h.render();
  assert.equal(h.byType("DevotionalCamera"), undefined);
  assert.ok(h.byType("MathChallenge"));
  assert.ok(h.byTestId("wake-up-check-switched"));
  assert.equal(h.byTestId("wake-up-check-stop-bar"), undefined, "a switch is not a failed try");
  // A rejected photo is a failed try.
  fallback.resetCheckAttemptsForTests();
  const r = harness({ checks: ["devotional"], clock: { now: 0 }, runKey: "run-r" });
  await r.settle();
  for (let i = 0; i < 3; i++) { r.byType("DevotionalCamera").props.onRejected(); r.render(); }
  assert.ok(r.byTestId("wake-up-check-stop-bar"));
  h.unmount(); r.unmount();
});
