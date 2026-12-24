import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as parsing from "./devotionalVerification.ts";

function load(path, modules, globals = {}) {
  const source = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const module = { exports: {} };
  runInNewContext(source, {
    module, exports: module.exports,
    require: name => {
      if (!(name in modules)) throw new Error(`Unexpected import: ${name}`);
      return modules[name];
    },
    setTimeout, clearTimeout, AbortController, URL, ...globals,
  });
  return module.exports;
}
const transport = load("./devotionalTransport.ts", { "./devotionalVerification": parsing });
const tick = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

// Execute the actual component and event handlers with native API doubles.
// This checks lifecycle wiring, not physical camera/device behavior.
function harness(overrides = {}) {
  const hooks = [], effects = [], timers = new Map(), deletes = [], requests = [], rejected = [], unavailable = [];
  let cursor, tree, alive = true, afterUnmount = 0, continued = 0, captures = 0;
  const camera = { takePictureAsync: () => {
    captures++;
    return overrides.capture?.() ?? Promise.resolve({ uri: "file:///original.jpg", width: 2000, height: 1000 });
  } };
  const jsx = (type, props, key) => ({ type, props: props ?? {}, key });
  const component = load("../components/recital/DevotionalCamera.tsx", {
    "@/lib/contracts/tokens": {lightColors:{}},
    "react-i18next": {useTranslation:()=>({t:key=>key})},
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
    react: {
      useState: initial => {
        const i = cursor++;
        if (!(i in hooks)) hooks[i] = initial;
        return [hooks[i], value => {
          if (!alive) afterUnmount++;
          hooks[i] = typeof value === "function" ? value(hooks[i]) : value;
        }];
      },
      useRef: initial => {
        const i = cursor++;
        return hooks[i] ??= { current: initial };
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
    "react-native": {
      ActivityIndicator: "ActivityIndicator", Image: "Image", Pressable: "Pressable",
      Text: "Text", View: "View", Linking: { openSettings: async () => {} },
      Platform: { OS: "ios" }, StyleSheet: { create: x => x, absoluteFill: {} },
    },
    "expo-status-bar": { StatusBar: "StatusBar" },
    "expo-camera": { CameraView: "CameraView", useCameraPermissions: () => [overrides.permission ?? { granted: true }, async () => {}] },
    "@expo/vector-icons": { Ionicons: "Ionicons" },
    "react-native-safe-area-context": { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    "@/hooks/useColors": { useColors: () => ({}) },
    "expo-image-manipulator": {
      SaveFormat: { JPEG: "jpeg" },
      manipulateAsync: (...args) => overrides.prepare?.(...args) ?? Promise.resolve({ uri: "file:///prepared.jpg" }),
    },
    "expo-file-system/legacy": { deleteAsync: async uri => { deletes.push(uri); } },
    "@/lib/devotionalTransport": {
      bounded: (work, signal, ms) => transport.bounded(work, signal, overrides.shortCaptureTimeout ? 5 : ms),
    },
    "@/services/devotionalService": { verifyDevotionalPhoto: (uri, signal) => {
      requests.push({ uri, signal });
      return overrides.verify?.(uri, signal) ?? Promise.resolve({ status: "unavailable", message: "Retry" });
    } },
  }, {
    setTimeout: (callback, ms) => { const key = {}; timers.set(key, { callback, ms }); return key; },
    clearTimeout: key => timers.delete(key),
  }).default;

  function nodes(node) {
    if (!node || typeof node !== "object") return [];
    return [node, ...[node.props?.children].flat(Infinity).flatMap(child => nodes(child))];
  }
  function render() {
    cursor = 0;
    tree = component({
      onVerified: () => continued++,
      onRejected: () => rejected.push(true),
      onUnavailable: reason => unavailable.push(reason),
    });
    nodes(tree).find(node => node.type === "CameraView")?.props.ref(camera);
    effects.splice(0).forEach(effect => effect());
    return tree;
  }
  const find = id => nodes(tree).find(node => node.props.testID === id);
  const view = () => nodes(tree).find(node => node.type === "CameraView");
  render();
  return {
    render, find, view, requests, deletes, rejected, unavailable,
    ready() { view().props.onCameraReady(); render(); },
    press(id) { const node = find(id); assert.ok(node, `Missing ${id}`); if (!node.props.disabled) node.props.onPress(); render(); },
    force(id) { find(id).props.onPress(); render(); },
    timeOutCamera() { [...timers.values()].filter(t => t.ms === 12000).forEach(t => t.callback()); render(); },
    get captures() { return captures; }, get continued() { return continued; },
    get afterUnmount() { return afterUnmount; },
    unmount() { alive = false; hooks.forEach(hook => hook?.cleanup?.()); },
  };
}

test("repeated front/back flips remount the real view and ignore stale readiness and errors", () => {
  const h = harness();
  assert.equal(h.find("devotional-capture").props.disabled, true);
  h.ready();
  for (let i = 0; i < 6; i++) {
    const old = h.view();
    h.press("devotional-camera-flip");
    const current = h.view();
    assert.notEqual(current.key, old.key);
    assert.equal(current.props.facing, i % 2 === 0 ? "front" : "back");
    assert.equal(h.find("devotional-capture").props.disabled, true);
    old.props.onCameraReady();
    old.props.onMountError({ message: "stale" });
    h.render();
    assert.equal(h.find("devotional-capture").props.disabled, true);
    h.ready();
    assert.equal(h.find("devotional-capture").props.disabled, false);
  }
  h.unmount();
});
test("flipping and capture are synchronously serialized and front flash stays off", async () => {
  const capture = deferred();
  const h = harness({ capture: () => capture.promise });
  h.ready();
  h.press("devotional-flash");
  assert.equal(h.view().props.flash, "on");
  h.press("devotional-camera-flip"); h.ready();
  assert.equal(h.view().props.flash, "off");
  assert.equal(h.find("devotional-flash").props.disabled, true);
  const old = h.view();
  h.force("devotional-capture");
  h.force("devotional-capture");
  h.force("devotional-camera-flip");
  assert.equal(h.captures, 1);
  assert.equal(h.view().key, old.key);
  capture.resolve({ uri: "file:///original.jpg", width: 1000, height: 1000 });
  await tick(); h.render();
  assert.equal(h.requests.length, 1);
  h.unmount();
});
test("mount errors and readiness timeouts offer restart and cannot be undone by late ready", () => {
  for (const failure of ["mount", "timeout"]) {
    const h = harness();
    const old = h.view();
    if (failure === "mount") { old.props.onMountError({ message: "private native path" }); h.render(); }
    else h.timeOutCamera();
    assert.ok(h.find("devotional-camera-restart"));
    old.props.onCameraReady(); h.render();
    assert.equal(h.find("devotional-capture").props.disabled, true);
    h.press("devotional-camera-restart");
    assert.notEqual(h.view().key, old.key);
    h.ready();
    assert.equal(h.find("devotional-capture").props.disabled, false);
    h.unmount();
  }
});
test("capture failure offers recovery and a later capture can verify", async () => {
  let fail = true;
  const h = harness({ capture: () => fail ? Promise.reject(new Error("native failure")) :
    Promise.resolve({ uri: "file:///original.jpg", width: 1000, height: 1000 }) });
  h.ready(); h.press("devotional-capture"); await tick(); h.render();
  assert.ok(h.find("devotional-camera-restart"));
  fail = false;
  h.press("devotional-camera-restart"); h.ready(); h.press("devotional-capture");
  await tick(); h.render();
  assert.ok(h.find("devotional-retry"));
  h.unmount();
});
test("retry retains the same photo; retake aborts requests and restores a freshly ready camera", async () => {
  const retry = deferred();
  let attempts = 0;
  const h = harness({ verify: () => ++attempts === 1 ? Promise.resolve({ status: "unavailable", message: "Retry" }) : retry.promise });
  h.ready(); h.press("devotional-capture"); await tick(); h.render();
  assert.equal(h.find("devotional-continue"), undefined);
  assert.ok(h.deletes.includes("file:///original.jpg"));
  assert.ok(!h.deletes.includes("file:///prepared.jpg"));
  h.press("devotional-retry");
  assert.equal(h.requests[1].uri, h.requests[0].uri);
  assert.equal(h.requests[0].signal.aborted, true);
  h.press("devotional-retake");
  assert.equal(h.requests[1].signal.aborted, true);
  assert.ok(h.deletes.includes("file:///prepared.jpg"));
  h.ready();
  retry.resolve({ status: "accepted", message: "stale" }); await tick(); h.render();
  assert.equal(h.find("devotional-continue"), undefined);
  assert.equal(h.find("devotional-capture").props.disabled, false);
  h.unmount();
});
test("only accepted results expose Continue; it advances once, retains the photo until unmount, then cleans it", async () => {
  for (const status of ["accepted", "rejected", "unavailable"]) {
    const h = harness({ verify: async () => ({ status, message: "Result" }) });
    h.ready(); h.press("devotional-capture"); await tick(); h.render();
    if (status === "accepted") {
      h.press("devotional-continue"); h.press("devotional-continue");
      assert.equal(h.continued, 1);
      assert.ok(!h.deletes.includes("file:///prepared.jpg"));
    } else {
      assert.equal(h.find("devotional-continue"), undefined);
      assert.equal(h.continued, 0);
    }
    h.unmount();
    assert.ok(h.deletes.includes("file:///prepared.jpg"));
  }
});
test("retaking after parent progress could not advance permits a fresh accepted Continue", async () => {
  const h = harness({ verify: async () => ({ status: "accepted", message: "Accepted" }) });
  h.ready(); h.press("devotional-capture"); await tick(); h.render();
  h.press("devotional-continue");
  assert.equal(h.continued, 1);
  h.press("devotional-retake"); h.ready();
  h.press("devotional-capture"); await tick(); h.render();
  h.press("devotional-continue");
  assert.equal(h.continued, 2);
  h.unmount();
});
test("capture timeout recovers and deletes a late native photo", async () => {
  const capture = deferred();
  const h = harness({ capture: () => capture.promise, shortCaptureTimeout: true });
  h.ready(); h.press("devotional-capture");
  await new Promise(resolve => setTimeout(resolve, 15)); h.render();
  assert.ok(h.find("devotional-camera-restart"));
  capture.resolve({ uri: "file:///late.jpg", width: 100, height: 100 });
  await tick();
  assert.ok(h.deletes.includes("file:///late.jpg"));
  assert.equal(h.requests.length, 0);
  h.unmount();
});
test("unmount cancels verification, ignores late results and deletes retained photos", async () => {
  const result = deferred();
  const h = harness({ verify: () => result.promise });
  h.ready(); h.press("devotional-capture"); await tick(); h.render();
  h.unmount();
  assert.equal(h.requests[0].signal.aborted, true);
  assert.ok(h.deletes.includes("file:///prepared.jpg"));
  result.resolve({ status: "accepted", message: "late" }); await tick();
  assert.equal(h.afterUnmount, 0);
});
test("unmount during image preparation cleans both original and late compressed photo", async () => {
  const prepared = deferred();
  const h = harness({ prepare: () => prepared.promise });
  h.ready(); h.press("devotional-capture"); await tick();
  h.unmount(); await tick();
  prepared.resolve({ uri: "file:///late-prepared.jpg" }); await tick();
  assert.ok(h.deletes.includes("file:///original.jpg"));
  assert.ok(h.deletes.includes("file:///late-prepared.jpg"));
  assert.equal(h.requests.length, 0);
  assert.equal(h.afterUnmount, 0);
});

function serviceHarness({ os = "ios", info = { exists: true, isDirectory: false, size: 1000 } } = {}) {
  const forms = [], uploads = [], diagnostics = [], webFetches = [];
  class NativePhotoFile extends Blob {
    constructor(uri) {
      super(["photo"], { type: "image/jpeg" });
      this.uri = uri;
    }
  }
  const upload = async (transport, url, options) => {
    uploads.push({ transport, url, options });
    return Response.json({ status: "accepted", message: "Bible photo accepted" });
  };
  const { verifyDevotionalPhoto } = load("../services/devotionalService.ts", {
    "react-native": { Platform: { OS: os } },
    "expo/fetch": { fetch: (...args) => upload("expo", ...args) },
    "expo-file-system": { File: NativePhotoFile },
    "expo-file-system/legacy": { getInfoAsync: async () => info },
    "@/lib/supabase": {
      supabaseConfig: { url: "https://project.supabase.co", anonKey: "public-placeholder" },
      supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "guest-session" } }, error: null }) } },
    },
    "@/lib/devotionalTransport": transport,
  }, {
    FormData: class { append(...args) { forms.push(args); } },
    fetch: async (url, options) => {
      webFetches.push(url);
      if (url.startsWith("blob:")) return new Response(new Blob(["photo"], { type: "image/png" }));
      return upload("web", url, options);
    },
    console: { info: (_label, diagnostic) => diagnostics.push(diagnostic) },
  });
  return { verify: verifyDevotionalPhoto, forms, uploads, diagnostics, webFetches, NativePhotoFile };
}
test("iOS and Android upload a real Expo File through Expo fetch, not a URI object through global fetch", async () => {
  for (const os of ["ios", "android"]) {
    const h = serviceHarness({ os });
    assert.equal((await h.verify("file:///prepared.jpg")).status, "accepted");
    const [name, file, filename] = h.forms[0];
    assert.equal(name, "photo");
    assert.ok(file instanceof h.NativePhotoFile);
    assert.equal(file.uri, "file:///prepared.jpg");
    assert.equal(file.type, "image/jpeg");
    assert.equal(filename, "bible.jpg");
    assert.equal(h.uploads[0].transport, "expo");
    assert.equal(h.webFetches.length, 0);
    assert.equal(h.uploads[0].options.method, "POST");
    assert.equal(h.uploads[0].options.headers.Authorization, "Bearer guest-session");
    assert.equal(h.uploads[0].options.headers.apikey, "public-placeholder");
    assert.equal(h.uploads[0].options.headers["Content-Type"], undefined);
    assert.doesNotMatch(JSON.stringify(h.diagnostics), /guest-session|prepared\.jpg|public-placeholder/);
  }
});
test("web photo uploads retain Blob preparation and browser fetch", async () => {
  const h = serviceHarness({ os: "web" });
  assert.equal((await h.verify("blob:camera-photo")).status, "accepted");
  const [name, file, filename] = h.forms[0];
  assert.equal(name, "photo");
  assert.ok(file instanceof Blob);
  assert.equal(file instanceof h.NativePhotoFile, false);
  assert.equal(filename, "bible.png");
  assert.equal(h.uploads[0].transport, "web");
  assert.equal(h.webFetches[0], "blob:camera-photo");
});
test("missing, directory, empty, oversized and nonlocal photos never upload", async () => {
  for (const info of [
    { exists: false }, { exists: true, isDirectory: true, size: 1 },
    { exists: true, isDirectory: false, size: 0 },
    { exists: true, isDirectory: false, size: 4 * 1024 * 1024 + 1 },
  ]) {
    const h = serviceHarness({ info });
    const result = await h.verify("file:///private.jpg");
    assert.equal(result.diagnostic.stage, "file");
    assert.equal(h.uploads.length, 0);
    assert.equal(h.forms.length, 0);
  }
  const h = serviceHarness();
  assert.equal((await h.verify("https://external.example/photo.jpg")).diagnostic.stage, "file");
  assert.equal(h.uploads.length, 0);
});

// ── D-027 (QA-01): the photo check reports what the wake-up check flow needs ─────

test("D-027: a rejected photo is a failed try; an unavailable verification asks for the math fallback", async () => {
  const h = harness({ verify: () => Promise.resolve({ status: "rejected", message: "Retake" }) });
  h.ready(); h.press("devotional-capture"); await tick(); h.render();
  assert.equal(h.rejected.length, 1);
  assert.deepEqual(h.unavailable, []);
  h.unmount();
  for (const verify of [() => Promise.resolve({ status: "unavailable", message: "Retry" }), () => Promise.reject(new Error("offline"))]) {
    const u = harness({ verify });
    u.ready(); u.press("devotional-capture"); await tick(); await tick(); u.render();
    assert.deepEqual(u.unavailable, ["verification-unavailable"]);
    assert.equal(u.rejected.length, 0);
    u.unmount();
  }
});

test("D-027: a camera that won't start or capture asks for the math fallback", async () => {
  const timeout = harness();
  timeout.timeOutCamera();
  assert.deepEqual(timeout.unavailable, ["camera-failed"]);
  timeout.unmount();
  const capture = harness({ capture: () => Promise.reject(new Error("native failure")) });
  capture.ready(); capture.press("devotional-capture"); await tick(); capture.render();
  assert.deepEqual(capture.unavailable, ["camera-failed"]);
  capture.unmount();
});

test("D-027: a camera denied for good asks for the math fallback; one the system can still ask for doesn't", () => {
  const denied = harness({ permission: { granted: false, canAskAgain: false } });
  assert.deepEqual(denied.unavailable, ["camera-denied"]);
  denied.render();
  assert.deepEqual(denied.unavailable, ["camera-denied"], "reported once");
  denied.unmount();
  const askable = harness({ permission: { granted: false, canAskAgain: true } });
  assert.deepEqual(askable.unavailable, []);
  askable.unmount();
});
