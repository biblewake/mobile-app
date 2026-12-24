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

function setup({ os = "ios", installed = true, currentProject = true, reply, play = true } = {}) {
  const calls = [];
  const exports = {};
  const modules = {
    "expo-constants": { expoConfig: { extra: { nativeGoogle: { webClientId, iosClientId } } } },
    "react-native": { Platform: { OS: os }, TurboModuleRegistry: { get: () => (installed ? {} : null) } },
    "@/lib/supabase": {
      supabaseConfig: {
        url: currentProject ? "https://jxyevrzlzyekmbqyiloq.supabase.co" : "https://example.invalid",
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

const result = async (app) => JSON.parse(JSON.stringify(await app.nativeGoogleToken()));

test("native Google returns only its ID token and never touches a session", async () => {
  const app = setup();
  assert.deepEqual(await result(app), { token: "fixture-token" });
  assert.deepEqual(app.read(), [{ webClientId, iosClientId }, "native"]);
});

test("cancelling and missing credentials give no token", async () => {
  assert.equal(await setup({ reply: { type: "cancelled" } }).nativeGoogleToken(), "cancelled");
  assert.equal(await setup({ reply: { type: "success", data: {} } }).nativeGoogleToken(), "failed");
});

test("older binaries, web and other projects cannot start native Google sign-in", async () => {
  for (const options of [{ installed: false }, { os: "web" }, { currentProject: false }]) {
    const app = setup(options);
    assert.equal(app.nativeGoogleConfigured, false);
    assert.equal(await app.nativeGoogleToken(), "failed");
    assert.deepEqual(app.read(), []);
  }
});

test("Android uses the web audience and requires Google Play Services", async () => {
  const app = setup({ os: "android", play: false });
  assert.equal(await app.nativeGoogleToken(), "failed");
  assert.deepEqual(app.read(), [{ webClientId }, "play"]);
});
