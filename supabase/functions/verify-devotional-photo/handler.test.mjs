import test from "node:test";
import assert from "node:assert/strict";
import { createPhotoVerifier } from "./handler.ts";

function fixture({ decision = { accepted: true, reason: "bible_visible" }, authStatus = 200,
  providerStatus = 200, malformed = false, finishReason = "stop" } = {}) {
  const calls = [];
  const handler = createPhotoVerifier({
    supabaseUrl: "https://supabase.example", supabaseAnonKey: "test-public", openAiKey: "test-secret",
    now: () => 100,
    fetcher: async (url, options) => {
      calls.push({ url, options });
      if (url.includes("/auth/v1/user")) return Response.json({ id: "test-user" }, { status: authStatus });
      return Response.json({ choices: [{ finish_reason: finishReason, message: {
        content: malformed ? "invalid-json" : JSON.stringify(decision),
      } }] }, { status: providerStatus });
    },
  });
  return { handler, calls };
}
function request({ type = "image/jpeg", bytes = new Uint8Array([255, 216, 255, 1, 2, 3]),
  auth = true, photo = true } = {}) {
  const form = new FormData();
  if (photo) form.append("photo", new Blob([bytes], { type }), "bible.jpg");
  return new Request("https://function.example", {
    method: "POST", headers: auth ? { Authorization: "Bearer test-session" } : {}, body: form,
  });
}
test("accepts a Bible photo using an authenticated session and the existing vision provider", async () => {
  const { handler, calls } = fixture();
  const res = await handler(request());
  assert.equal(res.status, 200);
  assert.equal((await res.json()).status, "accepted");
  const input = JSON.parse(calls[1].options.body);
  assert.equal(input.store, false);
  assert.match(input.messages[0].content, /Do NOT transcribe/);
  assert.match(input.messages[0].content, /specific passage/);
  assert.match(input.messages[1].content[1].image_url.url, /^data:image\/jpeg;base64,/);
  assert.equal(calls[0].options.headers.Authorization, "Bearer test-session");
});
test("missing and rejected sessions cannot invoke OpenAI", async () => {
  const first = fixture();
  assert.equal((await first.handler(request({ auth: false }))).status, 401);
  assert.equal(first.calls.length, 0);
  const second = fixture({ authStatus: 401 });
  assert.equal((await second.handler(request())).status, 401);
  assert.equal(second.calls.length, 1);
});
test("non-Bible and unclear images are rejected without advancing", async () => {
  for (const reason of ["not_bible", "unclear"]) {
    const { handler } = fixture({ decision: { accepted: false, reason } });
    const res = await handler(request());
    assert.equal((await res.json()).status, "rejected");
  }
});
test("malformed, inconsistent, truncated, and failed provider responses never accept a photo", async () => {
  for (const options of [
    { malformed: true }, { providerStatus: 429 }, { providerStatus: 500 },
    { finishReason: "length" }, { decision: { accepted: true, reason: "unclear" } },
    { decision: { accepted: "true", reason: "bible_visible" } },
  ]) {
    const { handler } = fixture(options);
    const res = await handler(request());
    assert.equal(res.status, 503);
    assert.equal((await res.json()).status, "unavailable");
  }
});
test("invalid image types, signatures, missing files and oversized images do not reach OpenAI", async () => {
  for (const options of [
    { type: "text/plain" }, { bytes: new Uint8Array([0, 1, 2]) }, { photo: false },
    { bytes: new Uint8Array(4 * 1024 * 1024 + 1) },
  ]) {
    const { handler, calls } = fixture();
    const res = await handler(request(options));
    assert.ok(res.status >= 400 && res.status < 500);
    assert.equal(calls.length, 1);
  }
});
test("method and configuration failures are explicit and never verify", async () => {
  const { handler } = fixture();
  assert.equal((await handler(new Request("https://function.example", { method: "OPTIONS" }))).status, 200);
  assert.equal((await handler(new Request("https://function.example"))).status, 405);
  const missing = createPhotoVerifier({ supabaseUrl: "", supabaseAnonKey: "", openAiKey: "" });
  assert.equal((await missing(request())).status, 503);
});
test("provider timeouts and unavailable auth are retryable, not rejections or passes", async () => {
  const handler = createPhotoVerifier({
    supabaseUrl: "https://supabase.example", supabaseAnonKey: "public", openAiKey: "secret",
    fetcher: async () => { throw new Error("timeout"); },
  });
  const res = await handler(request());
  assert.equal(res.status, 503);
  assert.equal((await res.json()).status, "unavailable");
});
test("per-instance rate protection caps repeated authenticated requests", async () => {
  const { handler, calls } = fixture();
  for (let i = 0; i < 8; i++) assert.equal((await handler(request())).status, 200);
  assert.equal((await handler(request())).status, 429);
  assert.equal(calls.filter((c) => c.url.includes("openai")).length, 8);
});
