// Migration 016 seeds the story catalogue and the flight contract's tables as data. These
// tests pin that data to the Release 1 fixture and to lib/contracts/flight.ts, so the SQL and
// the reference can't drift apart silently.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EARLY_FLIGHTS_BEFORE_STANDARD,
  FLIGHT_CLASS_DURATION_MINUTES,
  MILESTONES,
  REGIONS,
  REGION_KEYS,
  STANDARD_FLIGHTS_PER_LOCAL_DAY,
  STANDARD_FLIGHT_ENERGY_COST,
  STORY_MILESTONES,
} from "../../lib/contracts/flight.ts";

const SQL = readFileSync(new URL("../migrations/016_companions_and_flights.sql", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const SETTLEMENT_SQL = readFileSync(new URL("../migrations/015_settlement_core.sql", import.meta.url), "utf8").replace(
  /\r\n/g,
  "\n",
);
const FIXTURE = JSON.parse(readFileSync(new URL("../../fixtures/story/release-1-ark.json", import.meta.url), "utf8"));

/** The value rows of `insert into public.<table> … values … ;` as arrays of SQL literals. */
function rows(table) {
  const statement = SQL.match(new RegExp(`insert into public\\.${table} \\([^)]*\\)(?:\\s|.)*?values\\n([\\s\\S]*?);`))[1];
  return statement
    .split("\n")
    .map((line) => line.trim().replace(/,$/, ""))
    .filter((line) => line.startsWith("("))
    .map((line) =>
      line
        .slice(1, -1)
        .split(/,\s*(?=(?:[^']*'[^']*')*[^']*$)/)
        .map((v) => v.trim())
        .map((v) => (v === "null" ? null : /^'.*'$/.test(v) ? v.slice(1, -1) : Number(v))),
    );
}

const pgArray = (v) => (v === "{}" ? [] : v.slice(1, -1).split(","));

test("the story templates are the Release 1 fixture's, verbatim", () => {
  const literal = SQL.match(/\$fixture\$([\s\S]*?)\$fixture\$/)[1];
  assert.deepEqual(JSON.parse(literal), FIXTURE.templates);
  for (const t of FIXTURE.templates) assert.equal(t.editorialStatus, "draft", `${t.templateId} is seeded as a draft`);
});

test("flight_rules match FLIGHT_CLASS_DURATION_MINUTES", () => {
  const seeded = Object.fromEntries(
    rows("flight_rules").map(([cls, min, max, def, release]) => [cls, { min, max, default: def, release }]),
  );
  assert.deepEqual(seeded, FLIGHT_CLASS_DURATION_MINUTES);
});

test("story_regions match REGIONS, in REGION_KEYS order", () => {
  const seeded = rows("story_regions");
  assert.deepEqual(seeded.map((r) => r[0]), [...REGION_KEYS]);
  for (const [key, position, release, narrativeVersion, unlockedBy, titleKey, sceneAssetId] of seeded) {
    assert.equal(position, REGION_KEYS.indexOf(key) + 1);
    assert.deepEqual({ release, narrativeVersion, unlockedBy, titleKey, sceneAssetId }, REGIONS[key], key);
  }
});

test("story_milestone_rules match MILESTONES, in story order", () => {
  const seeded = rows("story_milestone_rules");
  assert.deepEqual(seeded.map((r) => r[0]), [...STORY_MILESTONES]);
  for (const [m, position, release, regionKey, templateId, flightKind, requires, minFlights, distinctRegion, distinctCount, unlocks] of seeded) {
    const spec = MILESTONES[m];
    assert.equal(position, STORY_MILESTONES.indexOf(m) + 1);
    assert.deepEqual(
      { release, regionKey, templateId, flightKind, unlocksRegion: unlocks },
      { release: spec.release, regionKey: spec.regionKey, templateId: spec.templateId, flightKind: spec.flightKind, unlocksRegion: spec.unlocksRegion },
      m,
    );
    assert.deepEqual(
      { milestones: pgArray(requires), minCompletedStandardFlights: minFlights,
        minDistinctDiscoveries: distinctRegion ? { regionKey: distinctRegion, count: distinctCount } : null },
      { ...spec.requires, milestones: [...spec.requires.milestones] },
      m,
    );
  }
});

test("settlement_config carries the flight constants", () => {
  // Statements end with ");" at a line end (descriptions may contain ";").
  const inserts = [...(SQL + SETTLEMENT_SQL).matchAll(/insert into public\.settlement_config[\s\S]*?\);\n/g)].map((m) => m[0]);
  const config = Object.fromEntries(
    inserts.flatMap((s) => [...s.matchAll(/\('([a-z_]+)', '([^']*)', '/g)]).map(([, k, v]) => [k, JSON.parse(v)]),
  );
  assert.equal(config.standard_adventure_energy_cost, STANDARD_FLIGHT_ENERGY_COST);
  assert.equal(config.early_flights_before_standard, EARLY_FLIGHTS_BEFORE_STANDARD);
  assert.equal(config.standard_flights_per_local_day, STANDARD_FLIGHTS_PER_LOCAL_DAY);
  assert.deepEqual(config.story_releases, ["R1"]);
});

test("no invisible or bidi control characters in the migration source", () => {
  // The name rules list such characters as \u escapes, never literally (Trojan Source).
  assert.doesNotMatch(SQL, /[\u00a0\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/);
});
