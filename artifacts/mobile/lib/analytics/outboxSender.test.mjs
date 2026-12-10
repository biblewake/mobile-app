// The analytics outbox sender (supabase/functions/analytics-outbox-sender, BW-G2-09), run in Node
// with a fake PostgREST and a fake Mixpanel. No network.
import test from "node:test";
import assert from "node:assert/strict";
import {
  FORBIDDEN_PROPERTY_NAMES as SENDER_FORBIDDEN,
  MAX_ATTEMPTS,
  backoffMinutes,
  createOutboxSender,
  isDue,
  toMixpanelEvent,
} from "../../../../supabase/functions/analytics-outbox-sender/handler.ts";
import { FORBIDDEN_PROPERTY_NAMES } from "../contracts/events.ts";

const NOW = Date.parse("2026-12-09T12:00:00Z");
const TOKEN = "test-sender-token";

function row(overrides = {}) {
  const id = overrides.event_id ?? "a8b2aa96-f2ef-5f41-9c59-7a487f6006b0";
  return {
    event_id: id,
    name: "lesson_settled",
    occurred_at: "2026-12-09T11:58:00.000Z",
    created_at: "2026-12-09T11:59:00.000Z",
    attempts: 0,
    properties: {
      event_id: id,
      schema_version: "1.1.0",
      occurred_at_utc: "2026-12-09T11:58:00.000Z",
      app_version: "2.0.0",
      platform: null,
      local_date: "2026-12-09",
      xp_awarded: 10,
      completed: true,
    },
    users: { analytics_id: "0b5c1d0e-9a43-4f7f-8f7e-1d2c3b4a5f60" },
    ...overrides,
  };
}

function fixture({ rows = [row()], mixpanel = () => Response.json({ code: 200, status: "OK" }), config = {} } = {}) {
  const calls = { read: [], patch: [], mixpanel: [] };
  const handler = createOutboxSender({
    supabaseUrl: "https://project.example",
    serviceRoleKey: "test-service",
    mixpanelSecret: "test-mixpanel",
    senderToken: TOKEN,
    now: () => NOW,
    fetcher: async (url, options = {}) => {
      if (url.startsWith("https://api.mixpanel.com") || url.startsWith("https://api-eu.mixpanel.com")) {
        calls.mixpanel.push({ url, options, events: JSON.parse(options.body) });
        return mixpanel(JSON.parse(options.body));
      }
      if ((options.method ?? "GET") === "GET") {
        calls.read.push({ url, options });
        return Response.json(rows);
      }
      calls.patch.push({ url: new URL(url), body: JSON.parse(options.body), options });
      return new Response(null, { status: 204 });
    },
    ...config,
  });
  return { handler, calls };
}

const post = (token = TOKEN) =>
  new Request("https://fn.example", { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {} });
const idsOf = (patchCall) => patchCall.url.searchParams.get("event_id").replace(/^in\.\(|\)$/g, "").split(",");

test("the sender's forbidden list is the dictionary's", () => {
  assert.deepEqual([...SENDER_FORBIDDEN], [...FORBIDDEN_PROPERTY_NAMES]);
});

test("rejects callers without the sender token, and does nothing when not configured", async () => {
  const { handler, calls } = fixture();
  assert.equal((await handler(post(null))).status, 401);
  assert.equal((await handler(post("wrong-token-xx"))).status, 401);
  assert.equal((await handler(new Request("https://fn.example"))).status, 405);
  const unconfigured = fixture({ config: { mixpanelSecret: "" } });
  assert.equal((await unconfigured.handler(post())).status, 503);
  assert.equal(calls.read.length + unconfigured.calls.read.length, 0);
});

test("reads undelivered rows with the service role, fresh rows first", async () => {
  const { handler, calls } = fixture();
  await handler(post());
  const url = new URL(calls.read[0].url);
  assert.equal(url.pathname, "/rest/v1/analytics_outbox");
  assert.equal(url.searchParams.get("delivered_at"), "is.null");
  assert.equal(url.searchParams.get("attempts"), `lt.${MAX_ATTEMPTS}`);
  assert.equal(url.searchParams.get("order"), "attempts.asc,created_at.asc");
  assert.match(url.searchParams.get("select"), /users\(analytics_id\)/);
  assert.equal(calls.read[0].options.headers.apikey, "test-service");
});

test("maps a row to Mixpanel: analytics_id, $insert_id = event_id, time in ms", async () => {
  const { handler, calls } = fixture();
  const res = await handler(post());
  assert.equal(res.status, 200);
  const [event] = calls.mixpanel[0].events;
  assert.equal(event.event, "lesson_settled");
  assert.equal(event.properties.distinct_id, "0b5c1d0e-9a43-4f7f-8f7e-1d2c3b4a5f60");
  assert.equal(event.properties.$insert_id, "a8b2aa96-f2ef-5f41-9c59-7a487f6006b0");
  assert.equal(event.properties.time, Date.parse("2026-12-09T11:58:00.000Z"));
  assert.equal(event.properties.xp_awarded, 10);
  assert.equal(event.properties.platform, null);
  const mp = new URL(calls.mixpanel[0].url);
  assert.equal(mp.pathname, "/import");
  assert.equal(mp.searchParams.get("strict"), "1");
  assert.equal(calls.mixpanel[0].options.headers.Authorization, `Basic ${btoa("test-mixpanel:")}`);
});

test("marks delivered rows and reports counts only", async () => {
  const rows = [row(), row({ event_id: "f94b7c7d-f923-57d3-b5ef-dcd143781ec6" })];
  const { handler, calls } = fixture({ rows });
  const body = await (await handler(post())).json();
  assert.deepEqual(body, { status: "ok", fetched: 2, due: 2, delivered: 2, failed: 0, invalid: 0 });
  assert.equal(calls.patch.length, 1);
  assert.deepEqual(idsOf(calls.patch[0]), rows.map((r) => r.event_id));
  assert.equal(calls.patch[0].body.delivered_at, new Date(NOW).toISOString());
  assert.equal(calls.patch[0].url.searchParams.get("delivered_at"), "is.null");
});

test("strips forbidden, reserved and nested properties (rule 7)", () => {
  const event = toMixpanelEvent(row({
    properties: { email: "x@y.z", $name: "n", companion_name: "Pip", user_id: "u", distinct_id: "spoof",
      nested: { a: 1 }, list: [1], nan: Number.NaN, passage_path: "jhn.3.16" },
  }));
  assert.deepEqual(Object.keys(event.properties).sort(), ["$insert_id", "distinct_id", "passage_path", "time"]);
  assert.equal(event.properties.distinct_id, "0b5c1d0e-9a43-4f7f-8f7e-1d2c3b4a5f60");
});

test("a Mixpanel outage adds one attempt to every row; nothing is marked delivered", async () => {
  const rows = [row(), row({ event_id: "f94b7c7d-f923-57d3-b5ef-dcd143781ec6", attempts: 2,
    created_at: "2026-12-09T11:00:00.000Z" })];
  const { handler, calls } = fixture({ rows, mixpanel: () => new Response("busy", { status: 503 }) });
  const body = await (await handler(post())).json();
  assert.equal(body.status, "mixpanel_unavailable");
  assert.equal(body.failed, 2);
  const updates = calls.patch.map((p) => ({ ids: idsOf(p), body: p.body })).sort((a, b) => a.body.attempts - b.body.attempts);
  assert.deepEqual(updates, [
    { ids: [rows[0].event_id], body: { attempts: 1 } },
    { ids: [rows[1].event_id], body: { attempts: 3 } },
  ]);
});

test("a network error is retried the same way", async () => {
  const { handler, calls } = fixture({ mixpanel: () => { throw new TypeError("offline"); } });
  const body = await (await handler(post())).json();
  assert.equal(body.failed, 1);
  assert.deepEqual(calls.patch[0].body, { attempts: 1 });
});

test("strict-mode 400: valid records delivered, the listed ones given up (never retried)", async () => {
  const bad = "f94b7c7d-f923-57d3-b5ef-dcd143781ec6";
  const rows = [row(), row({ event_id: bad })];
  const { handler, calls } = fixture({
    rows,
    mixpanel: () => Response.json({ code: 400, failed_records: [{ index: 1, $insert_id: bad, field: "x", message: "y" }],
      num_records_imported: 1 }, { status: 400 }),
  });
  const body = await (await handler(post())).json();
  assert.equal(body.delivered, 1);
  assert.equal(body.invalid, 1);
  assert.equal(body.failed, 0);
  const delivered = calls.patch.find((p) => "delivered_at" in p.body);
  const invalid = calls.patch.find((p) => "attempts" in p.body);
  assert.deepEqual(idsOf(delivered), [rows[0].event_id]);
  assert.deepEqual(idsOf(invalid), [bad]);
  assert.deepEqual(invalid.body, { attempts: MAX_ATTEMPTS });
});

test("strict-mode 400 records are matched by insert_id or by index too", async () => {
  const bad = "f94b7c7d-f923-57d3-b5ef-dcd143781ec6";
  for (const record of [{ insert_id: bad }, { index: 1 }]) {
    const { handler, calls } = fixture({
      rows: [row(), row({ event_id: bad })],
      mixpanel: () => Response.json({ code: 400, failed_records: [record] }, { status: 400 }),
    });
    const body = await (await handler(post())).json();
    assert.equal(body.invalid, 1, JSON.stringify(record));
    assert.deepEqual(idsOf(calls.patch.find((p) => "attempts" in p.body)), [bad]);
  }
});

test("a 400 that lists no records is retried as a whole", async () => {
  const { handler, calls } = fixture({ mixpanel: () => new Response("bad", { status: 400 }) });
  const body = await (await handler(post())).json();
  assert.equal(body.failed, 1);
  assert.deepEqual(calls.patch[0].body, { attempts: 1 });
});

test("a rejected Mixpanel secret changes no row", async () => {
  const { handler, calls } = fixture({ mixpanel: () => new Response("no", { status: 401 }) });
  const res = await handler(post());
  assert.equal(res.status, 502);
  assert.equal((await res.json()).status, "mixpanel_rejected_auth");
  assert.equal(calls.patch.length, 0);
});

test("rows waiting out their backoff are skipped", async () => {
  // 3 attempts: due 7 minutes after creation. Created 5 minutes ago: not yet.
  const waiting = row({ attempts: 3, created_at: new Date(NOW - 5 * 60_000).toISOString() });
  const { handler, calls } = fixture({ rows: [waiting] });
  const body = await (await handler(post())).json();
  assert.deepEqual(body, { status: "ok", fetched: 1, due: 0, delivered: 0, failed: 0, invalid: 0 });
  assert.equal(calls.mixpanel.length, 0);
});

test("backoff doubles from creation: 0, 1, 3, 7 ... minutes", () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(backoffMinutes), [0, 1, 3, 7, 15]);
  assert.equal(isDue({ attempts: 1, created_at: new Date(NOW - 60_000).toISOString() }, NOW), true);
  assert.equal(isDue({ attempts: 1, created_at: new Date(NOW - 59_000).toISOString() }, NOW), false);
});

test("a row without an analytics_id is never sent and counts as a failed attempt", async () => {
  const { handler, calls } = fixture({ rows: [row({ users: null })] });
  const body = await (await handler(post())).json();
  assert.equal(calls.mixpanel.length, 0);
  assert.equal(body.failed, 1);
  assert.deepEqual(calls.patch[0].body, { attempts: 1 });
});

test("an EU host and a project id are used when configured", async () => {
  const { handler, calls } = fixture({ config: { mixpanelHost: "https://api-eu.mixpanel.com/", mixpanelProjectId: "123" } });
  await handler(post());
  const url = new URL(calls.mixpanel[0].url);
  assert.equal(url.host, "api-eu.mixpanel.com");
  assert.equal(url.searchParams.get("project_id"), "123");
});
