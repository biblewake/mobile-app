import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../../features/onboarding/nativeGoogle.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const webClientId = "test-web.apps.googleusercontent.com";
const iosClientId = "test-ios.apps.googleusercontent.com";

function setup({ os = "ios", installed = true, currentProject = true, reply, error, play = true } = {}) {
  const calls = [];
  const exports = {};
  const modules = {
    "expo-constants": { expoConfig: { extra: { nativeGoogle: { webClientId, iosClientId } } } },
    "react-native": { Platform: { OS: os }, TurboModuleRegistry: { get: () => (installed ? {} : null) } },
    "@/lib/supabase": {
      supabaseConfig: {
        url: currentProject ? "https://jxyevrzlzyekmbqyiloq.supabase.co" : "https://example.invalid",
      },
      guestSession: {
        changeIdentity: async (run) => {
          calls.push("identity");
          return run();
        },
      },
      supabase: {
        auth: {
          signInWithIdToken: async (payload) => {
            calls.push(payload);
            return { error, data: { session: {}, user: { is_anonymous: false } } };
          },
        },
      },
    },
    "@react-native-google-signin/google-signin": {
      isSuccessResponse: (result) => result.type === "success",
      GoogleSignin: {
        configure: (config) => calls.push(config),
        hasPlayServices: async () => {
          calls.push("play");
          return play;
        },
        signIn: async () => {
          calls.push("native");
          return reply ?? { type: "success", data: { idToken: "fixture-token" } };
        },
      },
    },
  };
  runInNewContext(compiled, { exports, require: (id) => modules[id] });
  return { ...exports, read: () => JSON.parse(JSON.stringify(calls)) };
}

test("native Google preserves the identity guard and sends only Google's ID token to Supabase", async () => {
  const app = setup();
  assert.equal(await app.signInWithNativeGoogle(), "signedIn");
  assert.deepEqual(app.read(), [
    "identity",
    { webClientId, iosClientId },
    "native",
    { provider: "google", token: "fixture-token" },
  ]);
});

test("cancel, missing credentials, and rejected exchanges cannot complete sign-in", async () => {
  const cancelled = setup({ reply: { type: "cancelled" } });
  assert.equal(await cancelled.signInWithNativeGoogle(), "cancelled");
  assert.equal(cancelled.read().length, 3);
  const missing = setup({ reply: { type: "success", data: {} } });
  assert.equal(await missing.signInWithNativeGoogle(), "failed");
  assert.equal(missing.read().length, 3);
  assert.equal(await setup({ error: { message: "rejected" } }).signInWithNativeGoogle(), "failed");
});

test("older binaries, web and other projects cannot start native Google sign-in", async () => {
  for (const options of [{ installed: false }, { os: "web" }, { currentProject: false }]) {
    const app = setup(options);
    assert.equal(app.nativeGoogleConfigured, false);
    assert.equal(await app.signInWithNativeGoogle(), "failed");
    assert.deepEqual(app.read(), []);
  }
});

test("Android uses the web audience and requires Google Play Services", async () => {
  const app = setup({ os: "android", play: false });
  assert.equal(await app.signInWithNativeGoogle(), "failed");
  assert.deepEqual(app.read(), ["identity", { webClientId }, "play"]);
});
