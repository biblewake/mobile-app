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
  const requests = [];
  const warnings = [];
  let alive = true;
  let updatesAfterUnmount = 0;
  let transcriptionTimeout;
  const recorder = {
    isRecording: false,
    uri: "file:///test/recording.m4a",
    prepareToRecordAsync: async () => { events.push("prepare"); },
    record() { events.push("record"); this.isRecording = true; },
    getStatus() { return { isRecording: this.isRecording, metering: -20 }; },
    async stop() { events.push("stop"); this.isRecording = false; },
    ...overrides.recorder,
  };
  const fetcher = overrides.fetch ?? (async () => ({
    ok: true,
    status: 200,
    json: async () => ({ transcript: "The Lord is my shepherd" }),
  }));
  const session = overrides.session === undefined
    ? { user: { id: "owner" }, access_token: "user-session-token" }
    : overrides.session;
  const formDataParts = [];
  class MockFormData {
    append(name, value, filename) {
      formDataParts.push({ name, value, filename });
    }
  }
  class MockFile {
    constructor(uri) {
      this.uri = uri;
      this.name = "recording.m4a";
      this.type = "audio/mp4";
    }
  }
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
    "react-native": { Platform: { OS: overrides.platform ?? "ios" } },
    "expo-audio": {
      RecordingPresets: { HIGH_QUALITY: { extension: ".m4a", sampleRate: 44100 } },
      useAudioRecorder: () => recorder,
      requestRecordingPermissionsAsync: overrides.permission ?? (async () => ({ granted: true })),
      setAudioModeAsync: async (mode) => { events.push(mode.allowsRecording ? "configure" : "restore"); },
    },
    "expo/fetch": {
      fetch: async (url, options = {}) => {
        if (options.method === "POST") {
          events.push("upload");
          requests.push({ url, options, body: options.body });
          return fetcher(url, options, requests.length);
        }
        events.push("read-local-audio");
        return { ok: true, blob: async () => ({ webBlob: true }) };
      },
    },
    "expo-file-system": { File: MockFile },
    "../lib/supabase": {
      guestSession: { waitForPending: overrides.waitForPending ?? (async () => true) },
      supabase: {
        auth: {
          getSession: overrides.getSession ?? (async () => ({
            data: { session },
            error: null,
          })),
          refreshSession: overrides.refreshSession ?? (async () => ({
            data: { session: { user: { id: "owner" }, access_token: "refreshed-session-token" } },
            error: null,
          })),
        },
      },
      supabaseConfig: { url: "https://example.supabase.co", anonKey: "public-api-key" },
    },
    "../lib/voiceRecordingStartup": startup,
    // QA-08: recordings are deleted once transcribed; record which ones.
    "./voiceRecordingFiles": { deleteVoiceRecording: async (uri) => { if (uri) deleted.push(uri); return Boolean(uri); } },
  };
  const deleted = [];
  const module = { exports: {} };
  runInNewContext(source, {
    module, exports: module.exports,
    require(name) {
      if (!(name in modules)) throw new Error(`Unexpected import ${name}`);
      return modules[name];
    },
    process: { env: { EXPO_PUBLIC_SUPABASE_URL: "https://example.invalid", EXPO_PUBLIC_SUPABASE_ANON_KEY: "test-placeholder" } },
    console: { warn: (...args) => warnings.push(args) },
    setTimeout: (callback, ms) => {
      if (ms === 45_000) {
        transcriptionTimeout = callback;
        return "transcription-timeout";
      }
      return setImmediate(callback);
    },
    clearTimeout: (timer) => {
      if (timer === "transcription-timeout") transcriptionTimeout = undefined;
      else clearImmediate(timer);
    },
    setInterval: (callback) => { intervals.add(callback); return callback; },
    clearInterval: (callback) => intervals.delete(callback),
    AbortController,
    FormData: MockFormData,
  });
  const hook = module.exports.useVoiceRecorder({ beforeStart: overrides.pause ?? (async () => { events.push("pause"); }) });
  const cleanup = effects.map((effect) => effect());
  return {
    hook, values, events, recorder, warnings, requests, formDataParts, deleted,
    triggerTranscriptionTimeout() {
      assert.equal(typeof transcriptionTimeout, "function", "transcription deadline should be armed");
      transcriptionTimeout();
    },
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
  assert.equal(h.requests[0].url, "https://example.supabase.co/functions/v1/transcribe");
  assert.equal(h.requests[0].options.headers.Authorization, "Bearer user-session-token");
  assert.equal(h.requests[0].options.headers.apikey, "public-api-key");
  assert.equal(h.formDataParts[0].name, "audio");
  assert.equal(h.formDataParts[0].value.uri, "file:///test/recording.m4a");
  assert.equal(h.formDataParts[0].filename, "recording.m4a");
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
  assert.deepEqual(h.deleted, [], "a failed transcription keeps the audio for the retry");
  assert.equal(await h.hook.stop(), "A real transcript");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(h.deleted.length, 1, "transcribed: the recording is deleted (QA-08)");
  assert.equal(h.deleted[0], h.recorder.uri);
  assert.equal(h.requests.length, 2);
  assert.equal(h.events.filter((event) => event === "stop").length, 1);
  assert.equal(h.events.filter((event) => event === "record").length, 1);
  h.unmount();
});

test("missing Supabase session fails before uploading audio", async () => {
  const h = harness({ session: null });
  await h.hook.start();
  assert.equal(await h.hook.stop(), null);
  assert.equal(h.requests.length, 0);
  assert.match(h.values[2], /session could not be verified/i);
  assert.equal(h.values[3], true);
  h.unmount();
});

test("401 refreshes the session once and retries with the refreshed bearer token", async () => {
  let refreshes = 0;
  const h = harness({
    refreshSession: async () => {
      refreshes++;
      return { data: { session: { user: { id: "owner" }, access_token: "fresh-access-token" } }, error: null };
    },
    fetch: async (_url, options, attempt) => attempt === 1
      ? { ok: false, status: 401 }
      : { ok: true, status: 200, json: async () => ({ transcript: "Refreshed transcript" }) },
  });
  await h.hook.start();
  assert.equal(await h.hook.stop(), "Refreshed transcript");
  assert.equal(refreshes, 1);
  assert.equal(h.requests.length, 2);
  assert.equal(h.requests[0].options.headers.Authorization, "Bearer user-session-token");
  assert.equal(h.requests[1].options.headers.Authorization, "Bearer fresh-access-token");
  h.unmount();
});

test("gateway, function, network, and malformed-response failures have distinct retry guidance", async () => {
  const cases = [
    {
      name: "expired JWT after refresh",
      fetch: async () => ({ ok: false, status: 401 }),
      expected: /Supabase rejected your session/i,
    },
    {
      name: "missing function",
      fetch: async () => ({ ok: false, status: 404 }),
      expected: /not found in this Supabase project/i,
    },
    {
      name: "invalid audio",
      fetch: async () => ({ ok: false, status: 400 }),
      expected: /recording was not accepted/i,
    },
    {
      name: "function or provider failure",
      fetch: async () => ({ ok: false, status: 500 }),
      expected: /transcription service had a problem/i,
    },
    {
      name: "malformed success response",
      fetch: async () => ({ ok: true, status: 200, json: async () => ({ transcript: "   " }) }),
      expected: /invalid response/i,
    },
    {
      name: "network failure",
      fetch: async () => { throw new Error("network unavailable"); },
      expected: /could not reach the transcription service/i,
    },
  ];

  for (const scenario of cases) {
    const h = harness({ fetch: scenario.fetch });
    await h.hook.start();
    assert.equal(await h.hook.stop(), null, scenario.name);
    assert.match(h.values[2], scenario.expected, scenario.name);
    assert.equal(h.values[3], true, scenario.name);
    h.unmount();
  }
});

test("web uses the local recording Blob instead of the native File wrapper", async () => {
  const h = harness({ platform: "web" });
  await h.hook.start();
  assert.equal(await h.hook.stop(), "The Lord is my shepherd");
  assert.equal(h.events.includes("read-local-audio"), true);
  assert.deepEqual(h.formDataParts[0].value, { webBlob: true });
  assert.equal(h.formDataParts[0].filename, "recording.webm");
  h.unmount();
});

test("transcription deadline aborts the request and keeps the recording available to retry", async () => {
  let signal;
  let attempts = 0;
  const h = harness({
    fetch: async (_url, options) => {
      attempts++;
      signal = options.signal;
      if (attempts === 1) return new Promise(() => {});
      return { ok: true, status: 200, json: async () => ({ transcript: "Retry worked" }) };
    },
  });
  await h.hook.start();
  const first = h.hook.stop();
  while (!signal) await new Promise((resolve) => setImmediate(resolve));
  h.triggerTranscriptionTimeout();
  assert.equal(await first, null);
  assert.equal(signal.aborted, true);
  assert.match(h.values[2], /took too long/i);
  assert.equal(h.values[3], true);
  assert.equal(await h.hook.stop(), "Retry worked");
  assert.equal(h.events.filter((event) => event === "stop").length, 1);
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

test("recital waits for the in-flight guest session before uploading", async () => {
  let resolveGuest;
  const pending = new Promise(resolve => { resolveGuest = resolve; });
  const h = harness({ waitForPending: () => pending });
  await h.hook.start();
  const done = h.hook.stop();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.requests.length, 0);
  resolveGuest(true);
  assert.ok(await done);
  assert.equal(h.requests.length, 1);
  h.unmount();
});

test("a stalled sign-in or discarded recording never uploads", async () => {
  for (const discard of [false, true]) {
    let resolveGuest;
    const pending = new Promise(resolve => { resolveGuest = resolve; });
    const h = harness({ waitForPending: () => pending });
    await h.hook.start();
    const done = h.hook.stop();
    await new Promise(resolve => setImmediate(resolve));
    if (discard) h.hook.reset();
    resolveGuest(discard);
    assert.equal(await done, null);
    assert.equal(h.requests.length, 0);
    if (!discard) assert.match(h.values[2], /session could not be verified/i);
    h.unmount();
  }
});

test("401 retry never sends audio to a different account", async () => {
  const h = harness({
    fetch: async () => ({ ok: false, status: 401 }),
    refreshSession: async () => ({
      data: { session: { access_token: "other", user: { id: "other" } } }, error: null,
    }),
  });
  await h.hook.start();
  assert.equal(await h.hook.stop(), null);
  assert.equal(h.requests.length, 1);
  h.unmount();
});
