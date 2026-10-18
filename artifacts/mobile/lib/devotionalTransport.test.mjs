import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as parsing from "./devotionalVerification.ts";
import { resolveSupabaseConfig } from "./supabaseConfig.ts";

const source = ts.transpileModule(readFileSync(new URL("./devotionalTransport.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const module = { exports: {} };
runInNewContext(source, {
  module, exports: module.exports,
  require: () => parsing,
  AbortController, setTimeout, clearTimeout, URL, Date,
});
export const { createDevotionalTransport, bounded } = module.exports;
const pending = () => new Promise(() => {});
function fixture(overrides = {}) {
  const calls = [], diagnostics = [], files = [];
  const verify = createDevotionalTransport({
    config: resolveSupabaseConfig("https://project.supabase.co/", "public-placeholder"),
    getSession: async () => ({ data: { session: { access_token: "session-placeholder", expires_at: Date.now() / 1000 + 3600 } }, error: null }),
    preparePhoto: async uri => { files.push(uri); return new FormData(); },
    fetcher: async (...args) => {
      calls.push(args);
      return Response.json({ status: "accepted", message: "Bible photo accepted" },
        { headers: { "sb-request-id": "request-123", "x-deno-execution-id": "execution-123" } });
    },
    report: d => diagnostics.push(d),
    preflightMs: 15, requestMs: 15,
    ...overrides,
  });
  return { verify, calls, diagnostics, files };
}
test("configuration rejects absent/malformed targets and normalizes the shared target", async () => {
  for (const url of [undefined, "", "no-url", "http://example.com", "https://example.com/functions", "https://user:pass@example.com", "https://example.com?key=value"]) {
    assert.equal(resolveSupabaseConfig(url, "public"), null);
  }
  assert.equal(resolveSupabaseConfig("https://example.com", ""), null);
  const h = fixture({ config: null });
  const result = await h.verify("file:///private.jpg");
  assert.equal(result.diagnostic.stage, "configuration");
  assert.equal(h.calls.length, 0);
});
test("both guest and signed-in sessions use the same authenticated target and only explicit acceptance passes", async () => {
  for (const is_anonymous of [true, false]) {
    const h = fixture({ getSession: async () => ({ data: { session: { access_token: "session-placeholder", user: { is_anonymous } } }, error: null }) });
    assert.equal((await h.verify("file:///private.jpg")).status, "accepted");
    const [url, options] = h.calls[0];
    assert.equal(url, "https://project.supabase.co/functions/v1/verify-devotional-photo");
    assert.equal(options.headers.Authorization, "Bearer session-placeholder");
    assert.equal(options.headers["Content-Type"], undefined);
    assert.equal(h.diagnostics[0].requestId, "request-123");
    assert.equal(h.diagnostics[0].executionId, "execution-123");
    assert.doesNotMatch(JSON.stringify(h.diagnostics), /session-placeholder|public-placeholder|private\.jpg/);
  }
});
test("missing, expired, errored and throwing sessions never upload", async () => {
  for (const getSession of [
    async () => ({ data: { session: null }, error: null }),
    async () => ({ data: { session: { access_token: "expired", expires_at: 1 } }, error: null }),
    async () => ({ data: { session: null }, error: new Error("private token") }),
    async () => { throw new Error("private token"); },
  ]) {
    const h = fixture({ getSession });
    const result = await h.verify("file:///private.jpg");
    assert.equal(result.status, "unavailable");
    assert.equal(result.diagnostic.stage, "session");
    assert.equal(h.files.length, 0);
    assert.equal(h.calls.length, 0);
    assert.doesNotMatch(JSON.stringify(h.diagnostics), /private/);
  }
});
test("session and local-file preflight are bounded even when native promises ignore abort", async () => {
  for (const [stage, overrides] of [["session", { getSession: pending }], ["file", { preparePhoto: pending }]]) {
    const h = fixture(overrides);
    const result = await h.verify("file:///photo.jpg");
    assert.equal(result.diagnostic.stage, stage);
    assert.equal(result.diagnostic.reason, "timeout");
    assert.equal(h.calls.length, 0);
  }
});
test("local-file preparation and upload exceptions are distinct, sanitized failures", async () => {
  for (const [stage, overrides] of [
    ["file", { preparePhoto: async () => { throw new Error("file:///private.jpg"); } }],
    ["upload", { fetcher: async () => { throw new Error("secret-header"); } }],
  ]) {
    const h = fixture(overrides);
    const result = await h.verify("file:///private.jpg");
    assert.equal(result.diagnostic.stage, stage);
    assert.equal(result.status, "unavailable");
    assert.doesNotMatch(JSON.stringify(result), /private.jpg|secret-header/);
  }
});
test("gateway rejection retains safe status/code/request IDs, not arbitrary gateway text", async () => {
  const h = fixture({ fetcher: async () => Response.json({ code: "INVALID_JWT", message: "private token" },
    { status: 401, headers: { "sb-request-id": "safe-uuid", "x-deno-execution-id": "unsafe/path.jpg" } }) });
  const result = await h.verify("file:///photo.jpg");
  assert.equal(result.diagnostic.stage, "gateway");
  assert.equal(result.diagnostic.httpStatus, 401);
  assert.equal(result.diagnostic.gatewayCode, "INVALID_JWT");
  assert.equal(result.diagnostic.requestId, "safe-uuid");
  assert.equal(result.diagnostic.executionId, undefined);
  assert.doesNotMatch(JSON.stringify(result), /private token|unsafe/);
});
test("HTTP, handler session failure, malformed JSON and false acceptance cannot advance", async () => {
  for (const response of [
    new Response("<html>gateway unavailable</html>", { status: 502 }),
    Response.json({ status: "unauthorized", message: "sign in" }, { status: 401 }),
    Response.json({ status: "accepted", message: "ok" }, { status: 500 }),
    new Response("bad-json"), Response.json({ accepted: true }),
    Response.json({ status: "accepted" }),
  ]) {
    const h = fixture({ fetcher: async () => response });
    assert.equal((await h.verify("file:///photo.jpg")).status, "unavailable");
  }
  const h = fixture({ fetcher: async () => Response.json({ status: "rejected", message: "Retake" }) });
  assert.equal((await h.verify("file:///photo.jpg")).status, "rejected");
});
test("timeouts include body reads, abort the transport, and ignore late success", async () => {
  for (const bodyStall of [false, true]) {
    let resolveLate, requestSignal;
    const late = new Promise(resolve => { resolveLate = resolve; });
    const h = fixture({ fetcher: async (_url, options) => {
      requestSignal = options.signal;
      if (!bodyStall) return late;
      return { ok: true, status: 200, headers: new Headers(), json: () => late };
    } });
    const result = await h.verify("file:///photo.jpg");
    assert.equal(result.diagnostic.reason, "timeout");
    assert.equal(requestSignal.aborted, true);
    resolveLate(bodyStall ? { status: "accepted", message: "late" } : Response.json({ status: "accepted", message: "late" }));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(h.diagnostics.length, 1);
    assert.equal(result.status, "unavailable");
  }
});
test("external cancellation during preflight settles without uploads or late results", async () => {
  let release;
  const h = fixture({ getSession: () => new Promise(resolve => { release = resolve; }) });
  const controller = new AbortController();
  const resultPromise = h.verify("file:///photo.jpg", controller.signal);
  await Promise.resolve();
  controller.abort();
  assert.equal((await resultPromise).diagnostic.reason, "cancelled");
  release({ data: { session: { access_token: "late" } }, error: null });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.calls.length, 0);
  assert.equal(h.diagnostics.length, 1);
});
