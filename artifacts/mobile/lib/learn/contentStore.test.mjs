// Content loading with an offline cache (BW-G2-08): bundle validation, the choice between the
// shipped, cached and downloaded bundles, and the store, against the Unit 1 fixture.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { chooseBundle, isSupportedSchema, latestPerUnit, schemaMajor, validateBundle } from "./bundle.ts";
import { CONTENT_CACHE_INDEX, CONTENT_CACHE_PREFIX, createContentStore } from "./contentStore.ts";
import { contentRejectedEvent } from "./contentEvents.ts";
import { EVENTS, FORBIDDEN_PROPERTY_NAMES } from "../contracts/events.ts";

const FIXTURE_TEXT = fs.readFileSync(new URL("../../fixtures/content/unit-01-gods-love.json", import.meta.url), "utf8");
const shipped = () => JSON.parse(FIXTURE_TEXT);
const UNIT = "rooted-in-the-word/unit-01";

/** The server's copy: the same unit with the source's curly quotes, as migration 013 seeds it. */
function serverBundle() {
  const b = shipped();
  for (const v of b.verses) v.text = v.text.replace(/(\w)'(\w)/g, "$1’$2").replace(/"/g, "“");
  return b;
}

/** Another unit made from the fixture (paths renamed), for "a unit the app doesn't ship". */
function unit02() {
  const b = JSON.parse(FIXTURE_TEXT.replaceAll("unit-01", "unit-02"));
  b.unit.position = 2;
  return b;
}

const VERSE_WORDS = new Set(shipped().verses.flatMap((v) => v.text.toLowerCase().match(/[a-z]{5,}/g) ?? []));

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    load: async (k) => (data.has(k) ? data.get(k) : null),
    save: async (k, v) => void data.set(k, v),
  };
}

test("schema versions: same major only", () => {
  assert.equal(schemaMajor("1.0.0"), 1);
  assert.equal(schemaMajor("1.4"), null);
  assert.equal(isSupportedSchema("1.7.2"), true);
  assert.equal(isSupportedSchema("2.0.0"), false);
  assert.equal(isSupportedSchema(undefined), false);
});

test("the shipped fixture and the server's curly-quote copy both validate", () => {
  assert.deepEqual(validateBundle(shipped()), []);
  assert.deepEqual(validateBundle(serverBundle()), []);
  assert.deepEqual(validateBundle(unit02()), []);
});

test("broken bundles are caught, and problems never quote content text", () => {
  const cases = {
    chunks: (b) => (b.passages[0].chunks.engwebp[0] = "something else entirely"),
    confession: (b) => (b.passages[1].confession.kind = "scripture"),
    missingVerse: (b) => b.verses.splice(1, 1),
    order: (b) => b.unit.passages.reverse(),
    nearMiss: (b) => (b.passages[0].nearMisses.engwebp[0].expected = "only made son"),
    edition: (b) => (b.passages[0].chunks.engkjv = ["x"]),
    scoring: (b) => (b.scoring = []),
    noDefaultLocale: (b) => (b.unit.title = { fr: "x" }),
    version: (b) => (b.unit.contentVersionRef = `${UNIT}@2`),
    explanation: (b) => (b.passages[2].explanations.en[0].term = "not in the verse"),
  };
  for (const [name, mutate] of Object.entries(cases)) {
    const b = shipped();
    mutate(b);
    const problems = validateBundle(b);
    assert.ok(problems.length > 0, name);
    for (const p of problems) {
      const words = p.toLowerCase().match(/[a-z]{5,}/g) ?? [];
      assert.ok(!words.some((w) => VERSE_WORDS.has(w)), `${name}: "${p}" names fields, not text`);
    }
  }
  for (const junk of [null, "bundle", 42, [], {}, { schemaVersion: "1.0.0" }]) {
    assert.ok(validateBundle(junk).length > 0, JSON.stringify(junk));
  }
});

test("choose: a valid download wins, an invalid or unsupported one is ignored with a diagnostic", () => {
  const current = shipped();
  const server = serverBundle();
  assert.deepEqual(chooseBundle(current, null), { bundle: current, store: false, diagnostic: null });
  const win = chooseBundle(current, server);
  assert.equal(win.bundle, server);
  assert.equal(win.store, true);
  assert.equal(chooseBundle(current, shipped()).store, false, "identical content isn't re-stored");

  const broken = serverBundle();
  broken.passages[0].chunks.engwebp = ["nope"];
  const bad = chooseBundle(current, broken);
  assert.equal(bad.bundle, current);
  assert.equal(bad.store, false);
  assert.equal(bad.diagnostic.kind, "content_invalid");
  assert.equal(bad.diagnostic.unitPath, UNIT);
  assert.equal(bad.diagnostic.contentVersion, 1);
  assert.ok(bad.diagnostic.problemCount >= 1 && bad.diagnostic.problems.length <= 5);

  const future = { ...serverBundle(), schemaVersion: "2.0.0" };
  const skip = chooseBundle(current, future);
  assert.equal(skip.bundle, current);
  assert.equal(skip.diagnostic.kind, "content_schema_unsupported");

  assert.equal(chooseBundle(current, unit02()).diagnostic.kind, "content_invalid", "another unit never replaces this one");
  assert.equal(chooseBundle(null, unit02()).bundle.unit.path, "rooted-in-the-word/unit-02", "a new unit is accepted");
  assert.equal(chooseBundle(null, broken).bundle, null);
});

test("latest version per unit", () => {
  const rows = [
    { pathway_slug: "p", unit_slug: "unit-01", version: 1 },
    { pathway_slug: "p", unit_slug: "unit-02", version: 1 },
    { pathway_slug: "p", unit_slug: "unit-01", version: 3 },
    { pathway_slug: "p", unit_slug: "unit-01", version: 2 },
  ];
  assert.deepEqual(latestPerUnit(rows).map((r) => `${r.unit_slug}@${r.version}`), ["unit-01@3", "unit-02@1"]);
});

test("store: first open offline shows the shipped unit", async () => {
  const store = createContentStore({ shipped: [shipped()], storage: memoryStorage(), fetch: async () => { throw new Error("offline"); } });
  assert.equal(store.get(UNIT).unit.path, UNIT);
  assert.equal(await store.ensureLoaded(), "offline");
  assert.deepEqual(store.get(UNIT), shipped());
  assert.equal(store.list().length, 1);
});

test("store: a download replaces the shipped unit, is cached, and a later launch reads it offline", async () => {
  const storage = memoryStorage();
  let calls = 0;
  const store = createContentStore({
    shipped: [shipped()],
    storage,
    fetch: async () => {
      calls += 1;
      return [{ pathway_slug: "rooted-in-the-word", unit_slug: "unit-01", version: 1, bundle: serverBundle() }];
    },
  });
  let notified = 0;
  store.subscribe(() => (notified += 1));
  const v0 = store.version();
  assert.equal(await store.ensureLoaded(), "updated");
  assert.equal(await store.ensureLoaded(), "updated", "same promise");
  assert.equal(calls, 1);
  assert.equal(notified, 1);
  assert.ok(store.version() > v0);
  assert.deepEqual(store.get(UNIT), serverBundle());
  assert.deepEqual(JSON.parse(storage.data.get(CONTENT_CACHE_PREFIX + UNIT)), serverBundle());
  assert.deepEqual(JSON.parse(storage.data.get(CONTENT_CACHE_INDEX)), [UNIT]);

  const later = createContentStore({ shipped: [shipped()], storage, fetch: null });
  assert.equal(await later.ensureLoaded(), "offline");
  assert.deepEqual(later.get(UNIT), serverBundle(), "the cache serves offline");
  assert.equal(await store.refresh(), "unchanged");
});

test("store: an invalid download keeps what's shown and reports it", async () => {
  const broken = serverBundle();
  broken.passages[2].confession.kind = "scripture";
  const reports = [];
  const storage = memoryStorage();
  const store = createContentStore({
    shipped: [shipped()],
    storage,
    fetch: async () => [{ pathway_slug: "rooted-in-the-word", unit_slug: "unit-01", version: 2, bundle: broken }],
    report: (d) => reports.push(d),
  });
  assert.equal(await store.ensureLoaded(), "unchanged");
  assert.deepEqual(store.get(UNIT), shipped());
  assert.equal(reports.length, 1);
  assert.equal(reports[0].kind, "content_invalid");
  assert.equal(storage.data.size, 0, "nothing cached");
});

test("store: bad or outdated cache entries are ignored", async () => {
  const old = serverBundle();
  const newer = shipped();
  newer.unit.contentVersion = 2;
  newer.unit.contentVersionRef = `${UNIT}@2`;
  for (const [label, cached, expected] of [
    ["garbage", "{not json", newer],
    ["invalid", JSON.stringify({ ...old, verses: [] }), newer],
    ["older than shipped", JSON.stringify(old), newer],
    ["other unit under this key", JSON.stringify(unit02()), newer],
  ]) {
    const storage = memoryStorage({ [CONTENT_CACHE_PREFIX + UNIT]: cached });
    const store = createContentStore({ shipped: [newer], storage, fetch: null });
    await store.hydrate();
    assert.deepEqual(store.get(UNIT), expected, label);
  }
});

test("store: a new unit from the server is added after the shipped one", async () => {
  const store = createContentStore({
    shipped: [shipped()],
    storage: memoryStorage(),
    fetch: async () => [
      { pathway_slug: "rooted-in-the-word", unit_slug: "unit-02", version: 1, bundle: unit02() },
      { pathway_slug: "rooted-in-the-word", unit_slug: "unit-01", version: 1, bundle: shipped() },
    ],
  });
  assert.equal(await store.ensureLoaded(), "updated");
  assert.deepEqual(store.list().map((b) => b.unit.path), [UNIT, "rooted-in-the-word/unit-02"]);
});

test("store: a new pathway from the server arrives without an app update", async () => {
  const other = JSON.parse(JSON.stringify(shipped()).replaceAll("rooted-in-the-word", "peace-and-trust"));
  other.pathway.position = 2;
  const store = createContentStore({
    shipped: [shipped()],
    storage: memoryStorage(),
    fetch: async () => [{ pathway_slug: "peace-and-trust", unit_slug: "unit-01", version: 1, bundle: other }],
  });
  assert.equal(await store.ensureLoaded(), "updated");
  assert.deepEqual(store.list().map((b) => b.pathway.slug), ["rooted-in-the-word", "peace-and-trust"]);
});

test("store: a failing disk only costs the cache", async () => {
  const store = createContentStore({
    shipped: [shipped()],
    storage: { load: async () => { throw new Error("io"); }, save: async () => { throw new Error("full"); } },
    fetch: async () => [{ pathway_slug: "rooted-in-the-word", unit_slug: "unit-01", version: 1, bundle: serverBundle() }],
  });
  assert.equal(await store.ensureLoaded(), "updated");
  assert.deepEqual(store.get(UNIT), serverBundle());
});

test("the rejection diagnostic names the reason, edition and failing passage", () => {
  const broken = serverBundle();
  broken.passages[2].chunks.engwebp = ["nope"];
  const d = chooseBundle(shipped(), broken).diagnostic;
  assert.equal(d.reason, "validation");
  assert.equal(d.edition, "engwebp");
  assert.equal(d.passagePath, `${UNIT}/rom-5-8`);

  const unitLevel = serverBundle();
  unitLevel.unit.passages.reverse();
  assert.equal(chooseBundle(shipped(), unitLevel).diagnostic.passagePath, null, "not a passage problem");
  assert.equal(chooseBundle(shipped(), unit02()).diagnostic.reason, "unit_mismatch");
  const future = chooseBundle(shipped(), { ...serverBundle(), schemaVersion: "2.0.0" }).diagnostic;
  assert.equal(future.reason, "schema");
  assert.equal(future.contentVersion, 1);
});

test("content_bundle_rejected: exactly the dictionary's properties, identifiers only", () => {
  const def = EVENTS.content_bundle_rejected;
  assert.equal(def.source, "client");
  const broken = serverBundle();
  broken.passages[0].confession.kind = "scripture";
  const diagnostics = [
    chooseBundle(shipped(), broken).diagnostic,
    chooseBundle(shipped(), unit02()).diagnostic,
    chooseBundle(shipped(), { ...serverBundle(), schemaVersion: "2.0.0" }).diagnostic,
    chooseBundle(shipped(), { schemaVersion: "1.0.0" }).diagnostic,
  ];
  for (const d of diagnostics) {
    const e = contentRejectedEvent(d);
    assert.equal(e.name, "content_bundle_rejected");
    assert.deepEqual(Object.keys(e.properties).sort(), Object.keys(def.properties).sort());
    for (const [k, v] of Object.entries(e.properties)) {
      assert.ok(!FORBIDDEN_PROPERTY_NAMES.includes(k), k);
      const type = def.properties[k];
      if (v === null) continue;
      if (Array.isArray(type)) assert.ok(type.includes(v), `${k}=${v}`);
      else assert.equal(typeof v, type, k);
      if (typeof v === "string") assert.ok(v.length <= 80 && !/\s/.test(v), `${k} is an identifier`);
    }
  }
  assert.deepEqual(contentRejectedEvent(diagnostics[0]).properties, {
    unit_path: UNIT, content_version: 1, edition: "engwebp", passage_path: `${UNIT}/jhn-3-16`, reason: "validation",
  });
  assert.equal(contentRejectedEvent(diagnostics[3]).properties.unit_path, null, "a body with no unit");
});

test("the store reports what it rejects through the injected reporter", async () => {
  const reports = [];
  const store = createContentStore({
    shipped: [shipped()],
    storage: memoryStorage(),
    fetch: async () => [{ pathway_slug: "rooted-in-the-word", unit_slug: "unit-01", version: 9, bundle: { ...serverBundle(), schemaVersion: "3.0.0" } }],
    report: (d) => reports.push(contentRejectedEvent(d)),
  });
  await store.ensureLoaded();
  assert.deepEqual(reports.map((r) => r.properties.reason), ["schema"]);
});
