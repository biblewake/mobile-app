// Journey by Scripture-active days (migration 026, settlement 1.8.0, D-031, D-033): the seeded
// milestones are the founder's, and the JSON the SQL builds has exactly the fields the TS types
// declare. The behaviour is tested on the real SQL in supabase/tests/sql/026_journey_scripture_days.test.sql.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { JOURNEY_FUNCTIONS, MILESTONE_KINDS, REWARD_SETTLEMENT_CONTRACT_VERSION } from "../../lib/contracts/reward-settlement.ts";
import { REGION_KEYS } from "../../lib/contracts/flight.ts";

const SQL = readFileSync(new URL("../migrations/026_journey_scripture_days.sql", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const TYPES = readFileSync(new URL("../../lib/contracts/reward-settlement.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");

/** The keys of a jsonb_build_object(...) call that starts at `marker` in the SQL. */
function builtKeys(marker) {
  const at = SQL.indexOf(marker);
  assert.ok(at >= 0, marker);
  const start = SQL.indexOf("jsonb_build_object(", at);
  let depth = 0;
  let end = start;
  for (let i = SQL.indexOf("(", start); i < SQL.length; i++) {
    if (SQL[i] === "(") depth++;
    if (SQL[i] === ")") depth--;
    if (depth === 0) {
      end = i;
      break;
    }
  }
  const body = SQL.slice(start, end);
  // Top-level 'key', pairs only: drop nested calls first.
  let flat = "";
  depth = 0;
  for (const ch of body.slice(body.indexOf("(") + 1)) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (depth === 0) flat += ch;
  }
  // A key follows the opening or a comma; values such as `m ->> 'milestone'` don't.
  return [...("," + flat).matchAll(/,\s*'([A-Za-z]+)',/g)].map((m) => m[1]).sort();
}

/** The field names of an exported TS interface. */
function interfaceFields(name) {
  const m = TYPES.match(new RegExp(`export interface ${name} \\{([\\s\\S]*?)\\n\\}`));
  assert.ok(m, name);
  return [...m[1].matchAll(/^\s{2}(\w+)\??:/gm)].map((x) => x[1]).sort();
}

test("settlement contract 1.8.0: the journey milestone kind and the read", () => {
  assert.equal(REWARD_SETTLEMENT_CONTRACT_VERSION, "1.10.0");
  assert.ok(MILESTONE_KINDS.includes("journey_milestone"));
  assert.equal(JOURNEY_FUNCTIONS.getJourney, "get_journey");
  assert.match(SQL, /'kind', 'journey_milestone', 'value', rule\.milestone/);
  assert.match(SQL, /create function public\.get_journey\(\) returns jsonb/);
});

test("the seeded milestones are D-033: the Ark at 3, 7 and 14 days, one collectible each", () => {
  const rows = [...SQL.matchAll(/\('(\w+)', (\d+), '(\w+)', (\d+), '(R\d|P\d)', '([\w.]+)', '([\w.-]+)'\)/g)].map((m) => ({
    milestone: m[1], position: Number(m[2]), region: m[3], days: Number(m[4]), release: m[5], titleKey: m[6], reward: m[7],
  }));
  assert.deepEqual(rows.map((r) => [r.milestone, r.region, r.release, r.reward]), [
    ["signs_of_hope", "ark", "R1", "collectible.leaf"],
    ["land_in_sight", "ark", "R1", "collectible.white-feather"],
    ["place_to_rest", "ark", "R1", "collectible.golden-drop"],
  ]);
  let total = 0;
  assert.deepEqual(rows.map((r) => (total += r.days)), [3, 7, 14], "cumulative thresholds");
  for (const r of rows) {
    assert.ok(REGION_KEYS.includes(r.region));
    assert.equal(r.titleKey, `journey.milestone.${r.milestone}.title`, "placeholder text key");
  }
});

test("the SQL builds exactly the TS shapes", () => {
  assert.deepEqual(
    builtKeys("select jsonb_agg(jsonb_build_object(\n            'milestone'"),
    interfaceFields("JourneyMilestone"),
    "JourneyMilestone",
  );
  assert.deepEqual(builtKeys("select jsonb_agg(jsonb_build_object(\n        'regionKey'"), interfaceFields("JourneyChapter"), "JourneyChapter");
  assert.deepEqual(builtKeys("select jsonb_build_object(\n      'chapter'"), interfaceFields("JourneySummary"), "JourneySummary");
  const state = [...builtKeys("  select jsonb_build_object(\n    'activeDaysTotal'"), "serverNowUtc"].sort();
  assert.deepEqual(state, interfaceFields("JourneyState"), "JourneyState (serverNowUtc added by get_journey)");
  assert.match(SQL, /'serverNowUtc', private\.utc_instant_text\(private\.server_now\(\)\)/);
});

test("Home gains `journey`; the old Home fields and the flight paths stay", () => {
  assert.match(SQL, /\|\| jsonb_build_object\('journey', private\.journey_summary\(private\.journey_state\(uid\)\)\)/);
  for (const field of ["'nextStart'", "'activeRun'", "'story'", "'today'"]) assert.ok(SQL.includes(field), field);
  assert.doesNotMatch(SQL, /drop (table|function)/i, "nothing is removed in this step");
  const award = SQL.slice(SQL.indexOf("create function private.award_journey_milestones"));
  const awardBody = award.slice(0, award.indexOf("\n$$;"));
  assert.doesNotMatch(awardBody, /adventure_runs|story_milestones|energy|intro_claimed/, "awarding never reads flights or energy");
});

test("the analytics enum lists exactly the seeded Journey milestones", async () => {
  const { EVENTS } = await import("../../lib/contracts/events.ts");
  const seeded = [...SQL.matchAll(/\('(\w+)', \d+, '\w+', \d+, '(?:R|P)\d', /g)].map((m) => m[1]);
  assert.deepEqual([...EVENTS.journey_milestone_reached.properties.milestone], seeded);
});
