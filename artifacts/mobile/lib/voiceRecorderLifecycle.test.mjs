import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as startup from "./voiceRecordingStartup.ts";

// Execute the real hook with native API doubles. These tests exercise its
// async lifecycle; they do not claim to verify iOS/Android microphone hardware.
const source = ts.transpileModule(
  readFileSync(new URL("../hooks/useVoiceRecorder.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;

function harness(overrides = {}) {
  const values = [];
  const effects = [];
  const intervals = new Set();
  const events = [];
  const warnings = [];
  let alive = true;
  let updatesAfterUnmount = 0;
  const recorder = {
    isRecording: false,
    uri: "file:///test/recording.m4a",
    prepareToRecordAsync: async () => { events.push("prepare"); },
    record() { events.push("record"); this.isRecording = true; },
    getStatus() { return { isRecording: this.isRecording, metering: -20 }; },
    async stop() { events.push("stop"); this.isRecording = false; },
    ...overrides.recorder,
  };
  const fetcher = overrides.fetch ?? (async () => ({ ok: true, json: async () => ({ transcript: "The Lord is my shepherd" }) }));
  const modules = {
    react: {
      useState(initial) {
        const index = values.length;
        values.push(initial);
        return [initial, (value) => {
          if (!alive) updatesAfterUnmount++;
          values[index] = typeof value === "function" ? value(values[index]) : value;
        }];
      },
      useRef: (current) => ({ current }),
      useCallback: (callback) => callback,
      useEffect: (effect) => effects.push(effect),
    },
    "react-native": { Platform: { OS: "ios" } },
    "expo-audio": {
      RecordingPresets: { HIGH_QUALITY: { extension: ".m4a", sampleRate: 44100 } },
      useAudioRecorder: () => recorder,
      requestRecordingPermissionsAsync: overrides.permission ?? (async () => ({ granted: true })),
      setAudioModeAsync: async (mode) => { events.push(mode.allowsRecording ? "configure" : "restore"); },
    },
    "../lib/supabase": { isSupabaseConfigured: true },
    "../lib/voiceRecordingStartup": startup,
  };
  const module = { exports: {} };
  runInNewContext(source, {
    module, exports: module.exports,
    require(name) {
      if (!(name in modules)) throw new Error(`Unexpected import ${name}`);
      return modules[name];
    },
    process: { env: { EXPO_PUBLIC_SUPABASE_URL: "https://example.invalid", EXPO_PUBLIC_SUPABASE_ANON_KEY: "test-placeholder" } },
    console: { warn: (...args) => warnings.push(args) },
    setTimeout: (callback) => setImmediate(callback),
    clearTimeout: clearImmediate,
    setInterval: (callback) => { intervals.add(callback); return callback; },
    clearInterval: (callback) => intervals.delete(callback),
    AbortController,
    FormData: class { append() {} },
    fetch: async (...args) => { events.push("upload"); return fetcher(...args); },
  });
  const hook = module.exports.useVoiceRecorder({ beforeStart: overrides.pause ?? (async () => { events.push("pause"); }) });
  const cleanup = effects.map((effect) => effect());
  return {
    hook, values, events, recorder, warnings,
    get updatesAfterUnmount() { return updatesAfterUnmount; },
    unmount() { alive = false; cleanup.forEach((dispose) => dispose?.()); },
  };
}

test("hook serializes duplicate starts and Done submissions and transcribes captured audio", async () => {
  const h = harness();
  const one = h.hook.start();
  assert.equal(h.hook.start(), one);
  assert.equal((await one).ok, true);
  assert.equal(h.values[0], "recording");
  assert.deepEqual(h.events, ["pause", "configure", "prepare", "record"]);
  const done = h.hook.stop();
  assert.equal(h.hook.stop(), done);
  assert.equal(await done, "The Lord is my shepherd");
  assert.equal(h.events.filter((event) => event === "stop").length, 1);
  assert.equal(h.events.filter((event) => event === "upload").length, 1);
  h.unmount();
});

test("native status claiming recording cannot override the actual microphone flag", async () => {
  const h = harness({ recorder: { record() {}, getStatus: () => ({ isRecording: true }) } });
  assert.equal((await h.hook.start()).ok, false);
  assert.equal(h.values[0], "error");
  assert.match(h.values[2], /did not start/);
  assert.equal(h.warnings.length, 2);
  h.unmount();
});

test("failed transcription can retry the same audio without recording or stopping again", async () => {
  let requests = 0;
  const h = harness({ fetch: async () => (++requests === 1
    ? { ok: false, status: 503 }
    : { ok: true, json: async () => ({ transcript: "A real transcript" }) }) });
  await h.hook.start();
  assert.equal(await h.hook.stop(), null);
  assert.equal(h.values[0], "error");
  assert.equal(h.values[3], true);
  assert.equal(await h.hook.stop(), "A real transcript");
  assert.equal(h.events.filter((event) => event === "stop").length, 1);
  assert.equal(h.events.filter((event) => event === "record").length, 1);
  h.unmount();
});

test("failure to stop recording does not submit empty audio to verse verification", async () => {
  const h = harness({ recorder: { stop: async () => { throw new Error("native stop failed"); } } });
  await h.hook.start();
  assert.equal(await h.hook.stop(), null);
  assert.equal(h.values[0], "error");
  assert.equal(h.events.includes("upload"), false);
  assert.equal(h.events.includes("restore"), true);
  h.unmount();
});

test("permission denial stops automatic startup with an actionable message", async () => {
  const h = harness({ permission: async () => ({ granted: false }) });
  assert.equal((await h.hook.start()).reason, "permission");
  assert.match(h.values[2], /Settings/);
  assert.equal(h.events.includes("prepare"), false);
  h.unmount();
});

test("permanently denied permission exposes a device Settings recovery action", async () => {
  const h = harness({ permission: async () => ({ granted: false, canAskAgain: false }) });
  assert.equal((await h.hook.start()).needsSettings, true);
  assert.equal(h.values[4], true);
  h.unmount();
});

test("unmount during a permission prompt prevents late recorder startup", async () => {
  let release;
  const permission = new Promise((resolve) => { release = resolve; });
  const h = harness({ permission: () => permission });
  const start = h.hook.start();
  await Promise.resolve();
  h.unmount();
  release({ granted: true });
  assert.equal((await start).reason, "cancelled");
  assert.equal(h.events.includes("record"), false);
  assert.equal(h.updatesAfterUnmount, 0);
});

test("unmount cancels transcription and ignores its late response", async () => {
  let release;
  let signal;
  const response = new Promise((resolve) => { release = resolve; });
  const h = harness({ fetch: async (_url, options) => { signal = options.signal; return response; } });
  await h.hook.start();
  const done = h.hook.stop();
  while (!signal) await new Promise((resolve) => setImmediate(resolve));
  h.unmount();
  assert.equal(signal.aborted, true);
  release({ ok: true, json: async () => ({ transcript: "late response" }) });
  assert.equal(await done, null);
  assert.equal(h.updatesAfterUnmount, 0);
});
