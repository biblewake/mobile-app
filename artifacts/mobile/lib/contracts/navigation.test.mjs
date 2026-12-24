// Checks for the navigation contract (docs/contracts/navigation.md).
// The main one: no access state can cover or replace a ringing alarm.
import test from "node:test";
import assert from "node:assert/strict";
import {
  FALLBACK_SCREEN,
  LAYERS,
  LINK_ID_PATTERNS,
  OCCURRENCE_KINDS,
  SCREENS,
  TABS,
  buildDeepLink,
  deepLinkTiming,
  parseDeepLink,
  resolveRootLayer,
  screenById,
} from "./navigation.ts";
import * as ids from "./ids.ts";

const ACCESS = ["loading", "onboarding", "signIn", "paywall", "open"];
const FLOWS = ["none", "ringing", "afterStop"];

const ALARM_ID = "3f2b6c1e-8d4a-4f7b-9c2e-1a5d7e9f0b3c";
const OCCURRENCE_ID = "6d2be8c1-8bb1-5c33-bd72-ace3e76d899c";

/** A valid value for each param kind, for round-trip tests. */
const SAMPLE = {
  uuid: ALARM_ID,
  scheduledForUtc: "2026-12-08T06:30:00Z",
  pathwaySlug: "rooted-in-the-word",
  unitSlug: "unit-01",
  passageSlug: "jhn-3-16",
  contentSlug: "no-condemnation",
  occurrenceKind: "scheduled",
};

// ── The gating rule ─────────────────────────────────────────────────────────

test("gating: a ringing alarm is shown whatever the access state", () => {
  for (const access of ACCESS) {
    assert.deepEqual(
      resolveRootLayer({ alarmFlow: "ringing", access }),
      { layer: "alarm", screen: "alarm.ringing" },
      `access '${access}' must not cover the ringing screen`,
    );
  }
});

test("gating: the recital after Stop is not interrupted by a gate either", () => {
  for (const access of ACCESS) {
    assert.deepEqual(resolveRootLayer({ alarmFlow: "afterStop", access }), {
      layer: "alarm",
      screen: "alarm.recital",
    });
  }
});

test("gating: with no alarm, gates apply in the usual way", () => {
  assert.deepEqual(resolveRootLayer({ alarmFlow: "none", access: "open" }), { layer: "app" });
  for (const access of ["loading", "onboarding", "signIn", "paywall"]) {
    assert.deepEqual(resolveRootLayer({ alarmFlow: "none", access }), { layer: "gate", gate: access });
  }
});

test("gating: the decision is total (every input gives an answer)", () => {
  for (const alarmFlow of FLOWS) {
    for (const access of ACCESS) {
      const d = resolveRootLayer({ alarmFlow, access });
      assert.ok(["alarm", "gate", "app"].includes(d.layer));
    }
  }
});

test("gating: links into the alarm layer open now, even behind a gate", () => {
  const gate = resolveRootLayer({ alarmFlow: "none", access: "paywall" });
  assert.equal(deepLinkTiming("alarm.ringing", gate), "openNow");
  assert.equal(deepLinkTiming("activity.lesson", gate), "afterGate");
  const ringing = resolveRootLayer({ alarmFlow: "ringing", access: "open" });
  assert.equal(deepLinkTiming("me.hub", ringing), "afterAlarm");
  assert.equal(deepLinkTiming("me.hub", { layer: "app" }), "openNow");
});

// ── Agreement with the IDs contract ─────────────────────────────────────────

test("ids: link patterns are identical to ids.ts", () => {
  assert.equal(LINK_ID_PATTERNS.uuid.source, ids.UUID_PATTERN.source);
  assert.equal(LINK_ID_PATTERNS.slug.source, ids.SLUG_PATTERN.source);
  assert.equal(LINK_ID_PATTERNS.unitSlug.source, ids.UNIT_SLUG_PATTERN.source);
  assert.equal(LINK_ID_PATTERNS.passageSlug.source, ids.PASSAGE_SLUG_PATTERN.source);
  assert.equal(LINK_ID_PATTERNS.scheduledForUtc.source, ids.SCHEDULED_FOR_UTC_PATTERN.source);
  assert.equal(LINK_ID_PATTERNS.slugMaxLength, ids.SLUG_MAX_LENGTH);
  assert.deepEqual([...OCCURRENCE_KINDS], [...ids.ALARM_OCCURRENCE_KINDS]);
});

test("ids: the ringing link carries the alarm, the occurrence and its planned time", () => {
  const [vector] = ids.ALARM_OCCURRENCE_TEST_VECTORS;
  const url = buildDeepLink("alarm.ringing", {
    alarmId: vector.alarmId,
    occurrenceId: vector.occurrenceId,
    scheduledForUtc: vector.scheduledForUtc,
    kind: "scheduled",
  });
  assert.deepEqual(parseDeepLink(url), {
    ok: true,
    screen: "alarm.ringing",
    params: {
      alarmId: vector.alarmId,
      occurrenceId: vector.occurrenceId,
      scheduledForUtc: vector.scheduledForUtc,
      kind: "scheduled",
    },
  });
});

test("ids: ids that ids.md keeps out of URLs have no route param", () => {
  for (const s of SCREENS) {
    for (const name of Object.keys(s.params)) {
      assert.doesNotMatch(name, /activitySession|installation/i, `${s.id}: ${name}`);
    }
  }
});

// ── The route table ─────────────────────────────────────────────────────────

test("routes: ids, paths and files are unique", () => {
  for (const key of ["id", "path", "file"]) {
    const values = SCREENS.map((s) => s[key]);
    assert.equal(new Set(values).size, values.length, `duplicate ${key}`);
  }
});

test("routes: every screen is in a known layer and path params are declared", () => {
  for (const s of SCREENS) {
    assert.ok(LAYERS.includes(s.layer), s.id);
    for (const seg of s.path.split("/").filter((x) => x.startsWith(":"))) {
      const name = seg.slice(1);
      assert.ok(s.params[name]?.required, `${s.id}: path param ${name} must be declared and required`);
    }
  }
});

test("routes: the ringing screen is a full-screen alarm-layer screen reachable by link", () => {
  const ringing = screenById("alarm.ringing");
  assert.equal(ringing.layer, "alarm");
  assert.equal(ringing.presentation, "fullScreenModal");
  assert.equal(ringing.deepLink, true);
  assert.equal(ringing.params.alarmId.kind, "uuid");
  assert.equal(ringing.params.occurrenceId.kind, "uuid");
});

test("routes: exactly five tabs, in order, all in the tabs layer (D-037)", () => {
  assert.deepEqual([...TABS], ["tabs.home", "tabs.memorize", "tabs.confess", "tabs.alarms", "tabs.flock"]);
  for (const id of TABS) {
    const s = screenById(id);
    assert.equal(s.layer, "tabs");
    assert.equal(s.presentation, "tab");
  }
});

test("routes: gate screens cannot be opened by a link (except the auth return)", () => {
  const linkable = SCREENS.filter((s) => s.layer === "gate" && s.deepLink).map((s) => s.id);
  assert.deepEqual(linkable, ["auth.callback"]);
});

test("routes: no parameter carries a user id or personal data", () => {
  for (const s of SCREENS) {
    for (const name of Object.keys(s.params)) {
      assert.doesNotMatch(name, /user|email|name|token/i, `${s.id}: ${name}`);
    }
  }
});

test("routes: titles are i18n keys under nav.*", () => {
  for (const s of SCREENS) assert.match(s.titleKey, /^nav(\.[a-z][A-Za-z0-9]*)+$/, s.id);
});

// ── Deep links ──────────────────────────────────────────────────────────────

test("links: every linkable screen round-trips through build and parse", () => {
  for (const s of SCREENS.filter((x) => x.deepLink)) {
    const params = Object.fromEntries(
      Object.entries(s.params).map(([name, p]) => [name, SAMPLE[p.kind]]),
    );
    const url = buildDeepLink(s.id, params);
    assert.ok(url.startsWith("biblewake://"), url);
    assert.deepEqual(parseDeepLink(url), { ok: true, screen: s.id, params }, url);
  }
});

test("links: the alarm opens the ringing screen directly", () => {
  const url = `biblewake://alarm/ringing?alarmId=${ALARM_ID}&occurrenceId=${OCCURRENCE_ID}&kind=test`;
  assert.deepEqual(parseDeepLink(url), {
    ok: true,
    screen: "alarm.ringing",
    params: { alarmId: ALARM_ID, occurrenceId: OCCURRENCE_ID, kind: "test" },
  });
});

test("links: path-only form and static-before-param matching", () => {
  assert.equal(parseDeepLink("/alarms/new").screen, "alarms.new");
  assert.equal(parseDeepLink(`/alarms/${ALARM_ID}`).screen, "alarms.edit");
  assert.equal(parseDeepLink("biblewake://").screen, "tabs.home");
});

test("links: anything invalid falls back to Home with a reason", () => {
  const cases = [
    ["https://example.com/lesson/a/unit-01/jhn-3-16", "scheme"],
    ["biblewake://nowhere", "unknownPath"],
    ["biblewake://onboarding/welcome", "notLinkable"],
    ["biblewake://paywall", "notLinkable"],
    ["biblewake://results", "notLinkable"],
    [`biblewake://alarm/ringing?alarmId=${ALARM_ID}&occurrenceId=${OCCURRENCE_ID}&scheduledForUtc=2026-12-08T06:30:15Z`, "badParam"],
    ["biblewake://alarm/ringing?alarmId=not-a-uuid&occurrenceId=x", "badParam"],
    [`biblewake://alarm/ringing?alarmId=${ALARM_ID}`, "badParam"],
    [`biblewake://alarm/ringing?alarmId=${ALARM_ID}&occurrenceId=${OCCURRENCE_ID}&kind=real`, "badParam"],
    ["biblewake://lesson/Rooted/unit-01/jhn-3-16", "badParam"],
    ["biblewake://lesson/rooted-in-the-word/unit-1/jhn-3-16", "badParam"],
    ["biblewake://lesson/rooted-in-the-word/unit-01/%E0%A4%A", "badParam"],
  ];
  for (const [url, reason] of cases) {
    assert.deepEqual(parseDeepLink(url), { ok: false, screen: FALLBACK_SCREEN, reason }, url);
  }
});

test("links: unknown query params and fragments are dropped", () => {
  assert.deepEqual(parseDeepLink("biblewake://review?utm_source=x#frag"), {
    ok: true,
    screen: "activity.review",
    params: {},
  });
});

test("links: building a link for an unlinkable screen is a programming error", () => {
  assert.throws(() => buildDeepLink("onboarding.welcome"));
  assert.throws(() => buildDeepLink("activity.lesson", { pathway: "x" }));
  assert.throws(() => buildDeepLink("alarms.edit", { alarmId: "nope" }));
});

test("onboarding: first value before tomorrow, then the alarm offer (design direction v2 §4.2)", async () => {
  const { ONBOARDING_STEPS, SCREENS } = await import("./navigation.ts");
  const gateOnboarding = SCREENS.filter((s) => s.id.startsWith("onboarding.")).map((s) => s.id);
  assert.deepEqual(gateOnboarding, [...ONBOARDING_STEPS], "the route table lists the steps in order");
  const at = (id) => ONBOARDING_STEPS.indexOf(id);
  assert.ok(at("onboarding.meetCompanion") < at("onboarding.nameCompanion"));
  assert.ok(at("onboarding.nameCompanion") < at("onboarding.firstLesson"));
  assert.ok(at("onboarding.firstLesson") < at("onboarding.firstConfession"));
  assert.ok(at("onboarding.firstConfession") < at("onboarding.introFlight"));
  assert.ok(at("onboarding.introFlight") < at("onboarding.alarm"), "the alarm is offered after the first discovery");
  assert.ok(at("onboarding.alarm") < at("onboarding.alarmPermission"));
  assert.equal(ONBOARDING_STEPS.at(-1), "onboarding.notifications");
  for (const id of ONBOARDING_STEPS) {
    const spec = SCREENS.find((s) => s.id === id);
    assert.equal(spec.layer, "gate", id);
    assert.equal(spec.deepLink, false, id);
  }
});

test("3.0.0: Me keeps its links outside the tabs, and retired story links open Home (D-037, D-038)", () => {
  assert.deepEqual(parseDeepLink("biblewake://me"), { ok: true, screen: "me.hub", params: {} });
  assert.deepEqual(parseDeepLink("biblewake://me/settings/alarm"), { ok: true, screen: "me.alarmHelp", params: {} });
  assert.equal(screenById("me.hub").presentation, "push");
  assert.deepEqual(parseDeepLink("biblewake://flock"), { ok: true, screen: "tabs.flock", params: {} });
  for (const retired of ["journey", "adventure", "me/companion"]) {
    assert.deepEqual(parseDeepLink(`biblewake://${retired}`), { ok: false, screen: FALLBACK_SCREEN, reason: "unknownPath" }, retired);
  }
});

test("2.0.0: Learn is Memorize, Confess has its own tab, and old /learn links still open Memorize", async () => {
  const { parseDeepLink, LEGACY_PATH_ALIASES } = await import("./navigation.ts");
  assert.equal(LEGACY_PATH_ALIASES.learn, "memorize");
  assert.deepEqual(parseDeepLink("biblewake://learn"), { ok: true, screen: "tabs.memorize", params: {} });
  assert.deepEqual(parseDeepLink("biblewake://memorize/rooted-in-the-word/unit-01"), {
    ok: true,
    screen: "memorize.unit",
    params: { pathway: "rooted-in-the-word", unit: "unit-01" },
  });
  assert.deepEqual(parseDeepLink("/confess"), { ok: true, screen: "tabs.confess", params: {} });
  // The alias only rewrites a first segment: an alarm link is never touched.
  assert.equal(parseDeepLink("biblewake://alarm/learn").ok, false);
});

test("3.2.0: today's confession session has a plain link no passage can shadow", () => {
  assert.deepEqual(parseDeepLink("biblewake://confession/today"), { ok: true, screen: "activity.confession", params: { confession: "today" } });
  assert.doesNotMatch("today", LINK_ID_PATTERNS.passageSlug);
  assert.equal(parseDeepLink("/confess/themes").screen, "confess.themes");
  assert.deepEqual(parseDeepLink("/confess/themes/gratitude"), { ok: true, screen: "confess.theme", params: { theme: "gratitude" } });
});
