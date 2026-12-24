import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as typingState from "./typingState.ts";

function harness({ phrase = "I am God's", requireDone = true } = {}) {
  const hooks = [], effects = [], timers = new Map();
  let cursor = 0, tree, succeeded = 0, dismissed = 0, focused = 0, closed = 0, nextTimer = 0;
  const jsx = (type, props) => ({ type, props: props ?? {} });
  class AnimatedValue { setValue() {} }
  const modules = {
    "@/lib/contracts/tokens": {lightColors:{}},
    "react-i18next": {useTranslation:()=>({t:key=>key})},
    "react/jsx-runtime": { jsx, jsxs: jsx },
    react: {
      useState: initial => {
        const index = cursor++;
        if (!(index in hooks)) hooks[index] = typeof initial === "function" ? initial() : initial;
        return [hooks[index], value => { hooks[index] = value; }];
      },
      useRef: initial => {
        const index = cursor++;
        return hooks[index] ??= { current: initial };
      },
      useMemo: compute => { cursor++; return compute(); },
      useEffect: (run, deps) => {
        const index = cursor++;
        const old = hooks[index];
        if (!old || deps.some((dep, i) => !Object.is(dep, old.deps[i]))) {
          old?.cleanup?.();
          const state = { deps };
          hooks[index] = state;
          effects.push(() => { state.cleanup = run(); });
        }
      },
    },
    "@/components/ui/TapTarget": { Pressable: "Pressable" },
    "react-native": {
      Keyboard: { dismiss: () => { dismissed++; } },
      Platform: { OS: "ios", select: options => options.ios },
      StyleSheet: { create: styles => styles },
      Animated: {
        Value: AnimatedValue, View: "AnimatedView",
        loop: () => ({ start() {}, stop() {} }), sequence: value => value,
        timing: () => ({}), delay: () => ({}),
      },
      ...Object.fromEntries(["KeyboardAvoidingView", "Pressable", "Text", "TextInput", "View"].map(name => [name, name])),
    },
    "@expo/vector-icons": { Ionicons: "Icon" },
    "react-native-safe-area-context": { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    "@/lib/wakeUpTyping": { getRandomWakeUpPhrase: () => phrase },
    "@/lib/typingState": typingState,
  };
  const module = { exports: {} };
  const source = ts.transpileModule(
    readFileSync(new URL("../components/recital/WakeUpPhraseTyping.tsx", import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } },
  ).outputText;
  runInNewContext(source, {
    module, exports: module.exports,
    require: name => { assert.ok(name in modules, name); return modules[name]; },
    setTimeout: fn => { timers.set(++nextTimer, fn); return nextTimer; },
    clearTimeout: id => timers.delete(id),
  });
  const walk = node => !node || typeof node !== "object" ? [] :
    [node, ...[node.props?.children].flat(Infinity).flatMap(walk)];
  const get = id => walk(tree).find(node => node.props?.testID === id);
  const text = node => typeof node === "string" || typeof node === "number" ? String(node) :
    [node?.props?.children].flat(Infinity).map(child => child == null ? "" : text(child)).join("");
  const render = () => {
    cursor = 0;
    tree = module.exports.default({ requireDone, onSuccess: () => succeeded++, onClose: () => closed++ });
    get("wakeup-phrase-hidden-input").props.ref.current = { focus: () => focused++ };
    effects.splice(0).forEach(run => run());
  };
  render();
  return {
    get, text, render,
    nodes: () => walk(tree),
    type: value => { get("wakeup-phrase-hidden-input").props.onChangeText(value); render(); },
    done: () => get("wakeup-done").props.onPress(),
    submit: () => get("wakeup-phrase-hidden-input").props.onSubmitEditing(),
    flush: () => { const work = [...timers.values()]; timers.clear(); work.forEach(fn => fn()); },
    unmount: () => hooks.forEach(hook => hook?.cleanup?.()),
    get succeeded() { return succeeded; },
    get dismissed() { return dismissed; },
    get focused() { return focused; },
    get timerCount() { return timers.size; },
  };
}

test("inline typing has only a hidden input and keeps each slot fixed as feedback changes", () => {
  const h = harness();
  assert.equal(h.nodes().filter(node => node.type === "TextInput").length, 1);
  assert.equal(h.get("wakeup-phrase-hidden-input").props.style.opacity, 0);
  assert.ok(h.get("wakeup-cursor-0"));
  const cell = h.get("wakeup-char-2");
  const metrics = { ...cell.props.style[0] };
  h.type("I W");
  assert.equal(h.text(h.get("wakeup-char-2")), "W");
  assert.deepEqual({ ...h.get("wakeup-char-2").props.style[0] }, metrics);
  assert.ok(h.get("wakeup-char-2").props.style[2].backgroundColor.includes("255,59,48"));
  assert.ok(h.get("wakeup-char-0").props.style[1].backgroundColor.includes("52,199,89"));
  assert.ok(h.get("wakeup-cursor-3"));
  assert.equal(h.text(h.get("wakeup-progress")).trim(), "3 / 10");
  h.type("I ");
  assert.equal(h.text(h.get("wakeup-char-2")), "a");
  assert.equal(h.get("wakeup-char-2").props.style[2], false);
  assert.ok(h.get("wakeup-cursor-2"));
});

test("Done and keyboard submit are gated by exact completion and can advance only once", () => {
  const h = harness();
  for (const value of ["I am", "i am God's", "I am God’s"]) {
    h.type(value);
    assert.equal(h.get("wakeup-done").props.disabled, true);
    h.done(); h.submit();
    assert.equal(h.succeeded, 0);
  }
  h.type("I am God's");
  assert.equal(h.get("wakeup-done").props.disabled, false);
  assert.ok(h.get("wakeup-cursor-10"));
  h.done(); h.submit(); h.done();
  assert.equal(h.succeeded, 1);
  assert.equal(h.dismissed, 1);
});

test("input requests autofocus, disables substitutions, stays open on submit and refocuses on tap", () => {
  const h = harness();
  const input = h.get("wakeup-phrase-hidden-input").props;
  assert.equal(input.autoFocus, true);
  for (const prop of ["autoCorrect", "spellCheck", "smartInsertDelete"]) assert.equal(input[prop], false);
  assert.equal(input.autoCapitalize, "none");
  assert.equal(input.autoComplete, "off");
  assert.equal(input.caretHidden, true);
  assert.equal(input.submitBehavior, "submit");
  h.get("wakeup-phrase-typing-area").props.onPress();
  h.flush();
  assert.equal(h.focused, 2);
  h.type("I💡");
  assert.ok(h.get("wakeup-cursor-2"));
  assert.equal(h.get("wakeup-phrase-hidden-input").props.selection.start, 3);
  assert.equal(h.text(h.get("wakeup-char-1")), "💡");
});

test("long phrases retain large fixed text and word wrapping regardless of input", () => {
  const phrase = "No weapon formed against me shall prosper";
  const h = harness({ phrase });
  const row = h.get("wakeup-phrase-typing-area");
  assert.equal(row.props.style.flexWrap, "wrap");
  const before = row.props.children.map(group => group.props.children.length);
  assert.equal(h.get("wakeup-char-0").props.children[0].props.style[0].fontSize, 30);
  h.type("WWWWWW WWWWWWW WWWWWWW");
  assert.deepEqual(h.get("wakeup-phrase-typing-area").props.children.map(group => group.props.children.length), before);
});

test("legacy auto-completion and timer cleanup are preserved", () => {
  const h = harness({ requireDone: false });
  assert.equal(h.get("wakeup-done"), undefined);
  h.type("I am God's");
  assert.equal(h.succeeded, 0);
  h.flush();
  assert.equal(h.succeeded, 1);
  const cancelled = harness({ requireDone: false });
  cancelled.type("I am God's");
  cancelled.unmount();
  assert.equal(cancelled.timerCount, 0);
  cancelled.flush();
  assert.equal(cancelled.succeeded, 0);
});
