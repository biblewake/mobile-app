// Signing out on purpose, against the installed supabase-js: the session is gone from the phone, online
// or offline, and nothing brings it back.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { guestSessionManager } from "../guestSession.ts";
import { createLeavingFetch } from "./leavingFetch.ts";
import { authServer, KEY, startApp, wait } from "./phone.mjs";

const signedIn = (server, expiresIn) => new Map([[KEY, JSON.stringify(server.issue("A", expiresIn))]]);

test("the library alone keeps the session when the server can't be reached", async () => {
  const server = authServer();
  const disk = signedIn(server);
  const app = startApp(disk, server.fetch);
  assert.equal(await app.user(), "A");
  server.online = false;
  const { error } = await app.auth.signOut();
  assert.equal(error?.name, "AuthRetryableFetchError");
  assert.ok(disk.has(KEY), "still stored");
  assert.ok(!app.events.some(([e]) => e === "SIGNED_OUT"));
  server.online = true;
  const restarted = startApp(disk, server.fetch);
  assert.equal(await restarted.user(), "A", "a restart signs them back in");
  await app.auth.refreshSession();
  assert.deepEqual(app.events.at(-1), ["TOKEN_REFRESHED", "A"], "and so does a refresh");
});

/** The app as it is wired in lib/supabase.ts. */
function app(server, disk, options) {
  const leaving = createLeavingFetch(server.fetch, options);
  const started = startApp(disk, leaving.fetch);
  return { ...started, endSession: () => leaving.leave(() => started.auth.signOut()) };
}
const quick = async (promise, ms, what) => {
  const from = Date.now();
  const result = await promise;
  assert.ok(Date.now() - from < ms, `${what} took ${Date.now() - from} ms`);
  return result;
};
/** Nothing on the disk, and none of the ways back work. */
async function staysOut(server, disk, a, what) {
  assert.equal(disk.size, 0, `${what}: nothing stored`);
  assert.equal(a.events.at(-1)[0], "SIGNED_OUT", what);
  server.online = true;
  server.slow = null;
  await a.auth.startAutoRefresh(); // back in the foreground
  await wait(20);
  await a.auth.stopAutoRefresh();
  assert.ok((await a.auth.refreshSession()).error, `${what}: nothing to refresh`);
  assert.equal(await a.user(), null, what);
  assert.equal(await app(server, disk).user(), null, `${what}: restarted`);
  assert.equal(a.events.at(-1)[0], "SIGNED_OUT", `${what}: still out`);
}

test("offline: the session is gone at once and stays gone", async () => {
  for (const down of ["no network", "server down", "no answer"]) {
    const server = authServer();
    const disk = signedIn(server);
    const a = app(server, disk, { tellMs: 80 });
    await a.user();
    if (down === "no network") server.online = false;
    if (down === "server down") server.status = 503;
    if (down === "no answer") server.slow = new Promise(() => {});
    const { told } = await quick(a.endSession(), 150, down);
    await quick(told, 400, `${down}: telling the server`);
    server.status = null;
    await staysOut(server, disk, a, down);
  }
});

test("offline with an expired token: gone at once, without waiting for a refresh", async () => {
  const server = authServer();
  const disk = signedIn(server, -60);
  server.online = false;
  const a = app(server, disk);
  void a.user(); // the start of the app is already trying to refresh
  await wait(300);
  const { told } = await quick(a.endSession(), 250, "leaving");
  await told;
  await staysOut(server, disk, a, "expired");
});

test("a refresh already under way can't bring the session back", async () => {
  const server = authServer();
  const disk = signedIn(server);
  const a = app(server, disk);
  await a.user();
  let answer;
  server.slow = new Promise((r) => { answer = r; });
  const refreshing = a.auth.refreshSession();
  await wait(20);
  const { told } = await quick(a.endSession(), 150, "leaving");
  assert.equal(disk.size, 0);
  answer(); // the server had accepted it: a new token arrives after they left
  server.slow = null;
  assert.ok((await refreshing).error);
  await told;
  assert.equal(server.sessionsOf("A"), 0, "and that one is ended on the server too");
  assert.ok(!a.events.some(([e]) => e === "TOKEN_REFRESHED"));
  await staysOut(server, disk, a, "refreshing");
});

test("online: ended on the server too, on every phone, as before", async () => {
  for (const expiresIn of [3600, -60]) {
    const server = authServer();
    const disk = signedIn(server, expiresIn);
    server.issue("A"); // their other phone
    server.issue("B");
    const a = app(server, disk);
    if (expiresIn > 0) await a.user();
    const { told } = await a.endSession();
    await told;
    assert.equal(server.sessionsOf("A"), 0);
    assert.equal(server.sessionsOf("B"), 1);
    await staysOut(server, disk, a, `online ${expiresIn}`);
  }
});

test("a deleted account goes the same way", async () => {
  for (const expiresIn of [3600, -60]) {
    const server = authServer();
    const disk = signedIn(server, expiresIn);
    const a = app(server, disk);
    if (expiresIn > 0) await a.user();
    server.deleted.add("A");
    await (await a.endSession()).told;
    await staysOut(server, disk, a, "deleted");
  }
});

test("signing in again straight afterwards works, with the same or another account", async () => {
  for (const online of [true, false]) for (const next of ["A", "B"]) {
    const server = authServer();
    const disk = signedIn(server);
    const a = app(server, disk);
    await a.user();
    const identity = guestSessionManager(a.auth);
    const signIn = () => identity.changeIdentity(async () => !(await a.auth.signInWithIdToken({ provider: "google", token: next })).error);
    server.online = online;
    let answer;
    if (online) server.slow = new Promise((r) => { answer = r; });
    let tooEarly;
    // As in AuthContext: the server's answer is awaited before anyone may sign in.
    const leaving = identity.changeIdentity(async () => {
      const { told } = await a.endSession();
      tooEarly = await signIn();
      answer?.();
      await told;
      return true;
    });
    assert.equal(await leaving, true);
    assert.equal(tooEarly, false, "not while the old session is still being ended");
    server.online = true;
    server.slow = null;
    assert.equal(await signIn(), true);
    await wait(20);
    assert.equal(await a.user(), next);
    assert.ok(!(await a.auth.refreshSession()).error, "the new session works on the server");
    assert.equal(await app(server, disk).user(), next, "and after a restart");
    assert.deepEqual(a.events.slice(-2).map(([, id]) => id), [next, next]);
  }
});

test("a session that only expired is not a sign-out: it is kept, and works again online", async () => {
  const server = authServer();
  const disk = signedIn(server, -60);
  server.online = false;
  const a = app(server, disk, { giveUpMs: 300 });
  const user = a.user();
  await wait(500);
  assert.ok(disk.has(KEY));
  assert.ok(!a.events.some(([e]) => e === "SIGNED_OUT"));
  server.online = true;
  assert.equal(await user, "A");
  assert.deepEqual(server.calls.filter((c) => c === "logout"), []);
});

test("offline, a refresh is retried on the library's schedule and then given up", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  let calls = 0;
  const { fetch } = createLeavingFetch(async () => { calls += 1; throw new TypeError("Network request failed"); });
  const result = fetch("https://project.test/auth/v1/token?grant_type=refresh_token", {}).catch((e) => e.message);
  const at = [];
  for (let ms = 0; ms <= 30_000; ms += 100) {
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
    if (calls > at.length) at.push(ms);
    t.mock.timers.tick(100);
  }
  assert.equal(await result, "Network request failed");
  assert.deepEqual(at, [0, 200, 600, 1400, 3000, 6200, 12600, 25400, 29900]);
});

test("everything else goes straight through", async () => {
  const seen = [];
  const { fetch } = createLeavingFetch(async (...args) => { seen.push(args); return "same"; });
  const init = { method: "POST" };
  for (const url of ["https://p.test/rest/v1/alarms", "https://p.test/auth/v1/token?grant_type=id_token", "https://p.test/auth/v1/logout?scope=global"]) {
    assert.equal(await fetch(url, init), "same");
    assert.deepEqual(seen.pop(), [url, init]);
  }
});

test("the app wires it up: alarms cancelled, session gone, owner forgotten, then the server's answer", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const client = read("../supabase.ts");
  assert.match(client, /global: \{ fetch: leavingFetch\.fetch \}/);
  assert.match(client, /endSession = \(\) => leavingFetch\.leave\(\(\) => supabase\.auth\.signOut\(\)\)/);
  const auth = read("../../context/AuthContext.tsx");
  assert.doesNotMatch(auth, /supabase\.auth\.signOut\(\);/, "never around endSession");
  assert.match(auth, /if \(leavingRef\.current && session\) return;/);
  const signOut = auth.slice(auth.indexOf("const signOut = useCallback"), auth.indexOf("const isAnonymous ="));
  const order = ["cancelForSignOut(", "await clearIdentity()", "drop: deleted || guest", "await told"].map((s) => signOut.indexOf(s));
  assert.ok(order.every((at) => at > 0));
  assert.deepEqual(order, [...order].sort((x, y) => x - y));
});
