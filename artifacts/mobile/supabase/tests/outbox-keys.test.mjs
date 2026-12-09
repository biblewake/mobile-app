// The analytics outbox (migration 017) must send exactly the event dictionary's properties
// (events contract invariant 3). outbox-keys.snapshot.json is what the outbox wrote in the
// 017 SQL test; this test checks it against lib/contracts/events.ts.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COMMON_PROPERTIES, EVENTS, FORBIDDEN_PROPERTY_NAMES, SERVER_COMMON_PROPERTIES } from "../../lib/contracts/events.ts";

const SNAPSHOT = JSON.parse(readFileSync(new URL("./outbox-keys.snapshot.json", import.meta.url), "utf8"));
const SQL = readFileSync(new URL("../migrations/017_analytics_outbox.sql", import.meta.url), "utf8");

const { _source, ...written } = SNAPSHOT;
const expectedKeys = (name) =>
  [...Object.keys(COMMON_PROPERTIES), ...Object.keys(SERVER_COMMON_PROPERTIES), ...Object.keys(EVENTS[name].properties)].sort();

// Server events the settlement functions can't produce yet: A2's mastery and completion rules (G2-08).
const NOT_YET_EMITTED = ["verse_mastered", "verse_retention_confirmed", "unit_completed", "pathway_completed"];

test("every event the outbox wrote has exactly the dictionary's properties", () => {
  assert.ok(_source, "the snapshot says where it came from");
  for (const [name, keys] of Object.entries(written)) {
    assert.ok(EVENTS[name], `${name} is in the dictionary`);
    assert.equal(EVENTS[name].source, "server", `${name} is a server event`);
    assert.deepEqual(keys, expectedKeys(name), name);
  }
});

test("every server event is emitted, except those that wait for A2's mastery rules", () => {
  const server = Object.entries(EVENTS).filter(([, e]) => e.source === "server").map(([n]) => n);
  assert.deepEqual(
    server.filter((n) => !NOT_YET_EMITTED.includes(n)).sort(),
    Object.keys(written).sort(),
  );
  for (const name of NOT_YET_EMITTED) assert.doesNotMatch(SQL, new RegExp(`'${name}'`), `${name} is not emitted yet`);
});

test("no forbidden property name is ever written", () => {
  for (const keys of Object.values(written)) {
    for (const key of keys) assert.ok(!FORBIDDEN_PROPERTY_NAMES.includes(key), key);
  }
});

test("the migration uses the dictionary's event id namespace", async () => {
  const { EVENT_ID_NAMESPACE } = await import("../../lib/contracts/events.ts");
  assert.ok(SQL.includes(`'${EVENT_ID_NAMESPACE}'::uuid`));
});
