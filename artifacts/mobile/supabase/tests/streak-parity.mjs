#!/usr/bin/env node
// Streak parity: the SQL port (migration 014, private.compute_streak) must return the same
// StreakState as the reference computeStreak() in lib/contracts/streak-rules.ts, for every
// case in the contract's tests and for seeded random histories across time zones, DST changes
// and the date line.
//
//   node supabase/tests/streak-parity.mjs --psql            run against $PG* / DATABASE_URL (CI)
//   node supabase/tests/streak-parity.mjs --sql named        print the SQL for the named cases
//   node supabase/tests/streak-parity.mjs --compare named <result.json>
//                                                            compare a result row saved from
//                                                            Supabase MCP execute_sql
//
// CI loads 014_streak_engine.sql into a plain Postgres container and runs --psql (ci.yml).

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { computeStreak } from "../../lib/contracts/streak-rules.ts";

const CHI = "America/Chicago";
const LA = "America/Los_Angeles";
const TOKYO = "Asia/Tokyo";
const LONDON = "Europe/London";
const NO_GRACE = { mode: "none", perMonth: 0 };
const DEFAULT_GRACE = { mode: "monthly_allowance", perMonth: 1 };

const days = (tz, ...dates) => dates.map((localDate) => ({ localDate, timeZone: tz }));
const named = (name, d, instant, timeZone, grace = DEFAULT_GRACE) => ({ name, days: d, asOf: { instant, timeZone }, grace });

/** Every computeStreak call in streak-rules.test.mjs and reward-settlement's worked examples. */
export const NAMED_CASES = [
  named("consecutive", days(CHI, "2026-12-01", "2026-12-02", "2026-12-03"), "2026-12-03T15:00:00Z", CHI, NO_GRACE),
  named("missed day breaks", days(CHI, "2026-12-01", "2026-12-02", "2026-12-04"), "2026-12-04T15:00:00Z", CHI, NO_GRACE),
  named("at risk", days(CHI, "2026-12-01", "2026-12-02"), "2026-12-03T20:00:00Z", CHI, NO_GRACE),
  named("broken", days(CHI, "2026-12-01", "2026-12-02"), "2026-12-04T20:00:00Z", CHI, NO_GRACE),
  named("DST spring forward", days(CHI, "2027-03-13", "2027-03-14", "2027-03-15"), "2027-03-15T18:00:00Z", CHI, NO_GRACE),
  named("DST fall back", days(CHI, "2026-10-31", "2026-11-01", "2026-11-02"), "2026-11-02T18:00:00Z", CHI, NO_GRACE),
  named("skip the short DST day", days(CHI, "2027-03-13", "2027-03-15"), "2027-03-15T18:00:00Z", CHI, NO_GRACE),
  named("east across the date line", [{ localDate: "2026-12-07", timeZone: LA }, { localDate: "2026-12-09", timeZone: TOKYO }], "2026-12-09T03:00:00Z", TOKYO, NO_GRACE),
  named(
    "west across the date line",
    [{ localDate: "2026-12-09", timeZone: TOKYO }, { localDate: "2026-12-09", timeZone: LA }, { localDate: "2026-12-10", timeZone: LA }],
    "2026-12-10T20:00:00Z",
    LA,
    NO_GRACE,
  ),
  named(
    "Chicago to London",
    [{ localDate: "2026-12-07", timeZone: CHI }, { localDate: "2026-12-08", timeZone: LONDON }, { localDate: "2026-12-09", timeZone: LONDON }],
    "2026-12-09T12:00:00Z",
    LONDON,
    NO_GRACE,
  ),
  named("late sync, before", days(CHI, "2026-12-01", "2026-12-03"), "2026-12-03T20:00:00Z", CHI, NO_GRACE),
  named("late sync, after", days(CHI, "2026-12-01", "2026-12-03", "2026-12-02"), "2026-12-03T20:00:00Z", CHI, NO_GRACE),
  named("order independence", days(CHI, "2026-12-05", "2026-12-01", "2026-12-02", "2026-12-03"), "2026-12-05T20:00:00Z", CHI),
  named("order independence, reversed", days(CHI, "2026-12-03", "2026-12-02", "2026-12-01", "2026-12-05"), "2026-12-05T20:00:00Z", CHI),
  named("grace bridges one day", days(CHI, "2026-12-01", "2026-12-02", "2026-12-04"), "2026-12-04T20:00:00Z", CHI),
  named("second gap in a month breaks", days(CHI, "2026-12-01", "2026-12-03", "2026-12-05"), "2026-12-05T20:00:00Z", CHI),
  named("two-day gap never bridged", days(CHI, "2026-12-01", "2026-12-04"), "2026-12-04T20:00:00Z", CHI),
  named("grace pending", days(CHI, "2026-12-01", "2026-12-02"), "2026-12-04T20:00:00Z", CHI),
  named("no activity", [], "2026-12-08T12:00:00Z", CHI),
  named("worked example 2: offline Monday synced Tuesday", days(CHI, "2026-12-08"), "2026-12-09T15:00:00Z", CHI),
  named("worked example 3: Chicago then London", [{ localDate: "2026-12-08", timeZone: CHI }, { localDate: "2026-12-09", timeZone: LONDON }], "2026-12-09T07:15:00Z", LONDON),
  named("UTC fallback zone", days("UTC", "2026-12-08"), "2026-12-08T23:59:59Z", "UTC"),
];

// ── Seeded random histories ───────────────────────────────────────────────

const ZONES = [
  CHI, LA, TOKYO, LONDON, "UTC", "America/New_York", "Australia/Sydney", "Australia/Lord_Howe",
  "Asia/Kathmandu", "Pacific/Kiritimati", "Pacific/Pago_Pago", "America/St_Johns", "Europe/Berlin",
  "America/Sao_Paulo", "Asia/Kolkata", "Pacific/Auckland",
];
// Near DST changes in 2026–2027 (US, EU, AU/NZ), month ends and the new year.
const ANCHORS = ["2026-03-06", "2026-03-27", "2026-04-02", "2026-09-25", "2026-10-23", "2026-10-30", "2026-12-26", "2027-02-24", "2027-03-11"];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export function randomCases(count = 300, seed = 20261209) {
  const rand = mulberry32(seed);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const cases = [];
  for (let i = 0; i < count; i += 1) {
    let date = pick(ANCHORS);
    let zone = pick(ZONES);
    const history = [];
    const length = Math.floor(rand() * 16);
    for (let k = 0; k < length; k += 1) {
      if (rand() < 0.2) zone = pick(ZONES); // travel
      history.push({ localDate: date, timeZone: zone });
      const r = rand();
      date = addDays(date, r < 0.55 ? 1 : r < 0.75 ? 2 : r < 0.85 ? 0 : r < 0.95 ? 3 : -1);
    }
    // Shuffle a little: arrival order must not matter.
    if (rand() < 0.3) history.reverse();
    const last = history.length ? history.reduce((a, b) => (a.localDate > b.localDate ? a : b)).localDate : pick(ANCHORS);
    const asOfMs = Date.parse(`${last}T00:00:00Z`) + Math.floor(rand() * 4 * 86_400_000) - 12 * 3_600_000;
    const grace = pick([NO_GRACE, DEFAULT_GRACE, { mode: "monthly_allowance", perMonth: 2 }]);
    cases.push({
      name: `random #${i}`,
      days: history,
      asOf: { instant: new Date(asOfMs).toISOString(), timeZone: rand() < 0.7 ? zone : pick(ZONES) },
      grace,
    });
  }
  return cases;
}

export const casesFor = (set) => (set === "named" ? NAMED_CASES : [...NAMED_CASES, ...randomCases()]);

/** One query returning a single jsonb array: compute_streak for each case, in order. */
export function paritySql(cases) {
  const payload = JSON.stringify(
    cases.map((c, i) => ({ i, days: c.days, instant: c.asOf.instant, tz: c.asOf.timeZone, grace: c.grace })),
  );
  if (payload.includes("$cases$")) throw new Error("payload contains the dollar-quote tag");
  return `select jsonb_agg(private.compute_streak(c.days, c.instant, c.tz, c.grace) order by c.i) as results
from jsonb_to_recordset($cases$${payload}$cases$::jsonb) as c(i int, days jsonb, instant timestamptz, tz text, grace jsonb);`;
}

/** Compares SQL results with computeStreak; returns the mismatches. */
export function compare(cases, results) {
  if (!Array.isArray(results) || results.length !== cases.length) {
    throw new Error(`expected ${cases.length} results, got ${Array.isArray(results) ? results.length : typeof results}`);
  }
  const mismatches = [];
  cases.forEach((c, i) => {
    const expected = computeStreak(c.days, c.asOf, c.grace);
    const actual = results[i];
    const keys = Object.keys(expected);
    const same = keys.every((k) => expected[k] === actual[k]) && Object.keys(actual).length === keys.length;
    if (!same) mismatches.push({ name: c.name, case: c, expected, actual });
  });
  return mismatches;
}

function report(cases, results) {
  const mismatches = compare(cases, results);
  for (const m of mismatches.slice(0, 10)) console.error(JSON.stringify(m, null, 2));
  console.log(`streak parity: ${cases.length - mismatches.length}/${cases.length} cases match computeStreak`);
  if (mismatches.length) process.exit(1);
}

function main(argv) {
  const [flag, a, b] = argv;
  if (flag === "--sql") {
    console.log(paritySql(casesFor(a ?? "named")));
  } else if (flag === "--compare") {
    const raw = JSON.parse(readFileSync(b, "utf8"));
    const row = Array.isArray(raw) ? raw[0] : raw;
    const results = typeof row.results === "string" ? JSON.parse(row.results) : row.results;
    report(casesFor(a), results);
  } else if (flag === "--psql") {
    const cases = casesFor("all");
    // The query goes in on stdin: as one argument it is larger than Linux allows (E2BIG).
    const args = ["-X", "-At", "-v", "ON_ERROR_STOP=1", "-f", "-"];
    if (process.env.DATABASE_URL) args.unshift(process.env.DATABASE_URL);
    const out = execFileSync("psql", args, {
      input: paritySql(cases),
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    report(cases, JSON.parse(out));
  } else {
    console.error("usage: streak-parity.mjs --psql | --sql [named|all] | --compare [named|all] <result.json>");
    process.exit(2);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv.slice(2));
