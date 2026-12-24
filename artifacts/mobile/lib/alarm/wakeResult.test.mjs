// The wake-up result: only a settled, rewarded recital is celebrated, once, after the alarm screen
// has gone. Everything else is a calm sentence that claims nothing.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { isAlarmRoute } from "../rootGate.ts";
import { screenById } from "../contracts/navigation.ts";
import { milestoneEvents } from "../celebration/milestoneEvents.ts";
import { percentShown, wakeEvents, wakeResultView } from "./wakeResult.ts";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const ID = "11111111-1111-4111-8111-111111111111";
const response = (over = {}) => ({
  status: "settled", activitySessionId: ID, replayed: false, localDate: "2026-12-24", rewarded: true, notRewardedReason: null,
  award: [{ source: "alarm_recital", xp: 20, energy: 0 }], milestones: [],
  streak: { current: 8, status: "active_today", asOfLocalDate: "2026-12-24", lastActiveLocalDate: "2026-12-24" },
  ...over,
});
const settled = (over) => ({ status: "settled", firstDelivery: true, response: response(over) });
const result = (over = {}) => ({ activitySessionId: ID, owner: "u", mode: "memory", reference: "John 3:16", accuracy: 0.94, outcome: settled(), ...over });
const at = (r, over = {}) => wakeResultView(r, { waited: false, seen: new Set(), quiet: true, ...over });

test("a settled, rewarded recital is celebrated with the server's numbers", () => {
  const v = at(result());
  assert.equal(v.kind, "celebrate");
  assert.deepEqual(v.plan.lead, { eventId: ID, milestone: "wake_recited", value: "94%" });
  assert.equal(v.xp, 20);
  assert.equal(v.streak, 8);
  const declared = at(result({ mode: "declare" }));
  assert.equal(declared.plan.lead.milestone, "wake_declared");
  assert.equal(declared.plan.lead.value, undefined, "reading aloud claims no recall score");
});

test("nothing is praised before the server answers: saving, then the calm saved state", () => {
  assert.deepEqual(at(result({ outcome: null })), { kind: "saving" });
  assert.deepEqual(at(result({ outcome: null }), { waited: true }), { kind: "pending" });
  assert.deepEqual(at(result({ outcome: { status: "pending" } })), { kind: "pending" });
  assert.equal(at(result({ outcome: { status: "rejected", response: {} } })).kind, "done");
  assert.equal(at(result({ activitySessionId: null, outcome: null })).kind, "done", "a ring without an occurrence");
});

test("while the alarm session is open the celebration isn't mounted", () => {
  assert.deepEqual(at(result(), { quiet: false }), { kind: "saving" });
  const route = read("../../app/(activity)/wake-result.tsx");
  assert.match(route, /const alarmOpen = useAlarmSession\(\)\.flow !== "none";/);
  assert.match(route, /quiet: quiet && seen !== null/);
});

test("an unrewarded recital says why, and a seen one is never celebrated twice", () => {
  const reason = (notRewardedReason) => at(result({ outcome: settled({ rewarded: false, notRewardedReason, award: [] }) }));
  assert.deepEqual(reason("already_rewarded_occurrence"), { kind: "done", reason: "already" });
  assert.deepEqual(reason("outside_alarm_window"), { kind: "done", reason: "late" });
  assert.deepEqual(reason("daily_cap_reached"), { kind: "done", reason: "limit" });
  assert.deepEqual(at(result(), { seen: new Set([ID]) }), { kind: "done", reason: "already" });
});

test("a streak milestone leads and the recital becomes a fact; retired milestones are ignored", () => {
  const v = at(result({ outcome: settled({ milestones: [{ kind: "streak_milestone", value: 7 }, { kind: "journey_milestone", value: "x" }, { kind: "growth_stage_up", value: 1 }] }) }));
  assert.equal(v.plan.lead.milestone, "streak_milestone");
  assert.deepEqual(v.plan.alongside.map((e) => e.milestone), ["wake_recited"]);
});

test("mastering a verse leads the screen, with the recital as a fact", () => {
  const v = at(result({ outcome: settled({ milestones: [{ kind: "verse_mastered", value: "p" }, { kind: "level_up", value: 3 }] }) }));
  assert.equal(v.plan.lead.milestone, "mastery");
  assert.equal(v.plan.lead.value, "2/2");
  assert.deepEqual(v.plan.alongside.map((e) => e.milestone).sort(), ["level_up", "wake_recited"]);
  assert.equal(at(result({ outcome: settled({ milestones: [{ kind: "retention_confirmed", value: "p" }] }) })).plan.lead.milestone, "retention");
});

test("an alarm and a review reporting the same passage give the same event, so it is celebrated once", () => {
  const passage = "rooted-in-the-word/unit-01/jhn-3-16";
  for (const kind of ["verse_mastered", "retention_confirmed"]) {
    const milestones = [{ kind, value: passage }];
    const [, fromAlarm] = wakeEvents(result(), response({ milestones }));
    const [fromReview] = milestoneEvents({ activitySessionId: "22222222-2222-4222-8222-222222222222", milestones });
    assert.equal(fromAlarm.eventId, fromReview.eventId, kind);
    // Celebrated by the review already: the alarm shows its own recital only.
    const v = at(result({ outcome: settled({ milestones }) }), { seen: new Set([fromReview.eventId]) });
    assert.equal(v.plan.lead.milestone, "wake_recited");
    assert.deepEqual(v.plan.alongside, []);
  }
  const [, mastery] = wakeEvents(result(), response({ milestones: [{ kind: "verse_mastered", value: passage }] }));
  assert.deepEqual([mastery.previousValue, mastery.value], ["1/2", "2/2"]);
});

test("every milestone the server can send has its words", () => {
  const en = JSON.parse(read("../../locales/en/common.json")).wakeResult;
  const kinds = ["verse_mastered", "retention_confirmed", "pathway_completed", "streak_milestone", "level_up"];
  for (const e of wakeEvents(result(), response({ milestones: kinds.map((kind) => ({ kind, value: 1 })) }))) {
    assert.ok(en.headline[e.milestone], e.milestone);
    assert.ok(en.stats[e.milestone], e.milestone);
  }
});

test("an older day synced late shows no streak", () => {
  assert.equal(at(result({ outcome: settled({ localDate: "2026-12-23" }) })).streak, null);
});

test("a near miss never reads as the pass mark", () => {
  assert.equal(percentShown(0.849), 84);
  assert.equal(percentShown(0.85), 85);
  assert.equal(percentShown(0.29), 29);
  assert.equal(percentShown(1), 100);
});

test("the result is outside the alarm layer, so a second alarm still opens its own screen", () => {
  const screen = screenById("activity.wakeResult");
  assert.equal(screen.path, "/wake-result");
  assert.equal(screen.deepLink, false);
  assert.equal(isAlarmRoute(screen.file.split("/")[0]), false);
});

test("the alarm screen confirms silence before it hands over, and a second ring holds the result back", () => {
  const ringing = read("../../app/alarm/ringing.tsx");
  assert.match(ringing, /onFinished=\{\(\) => void leave\(false, hrefForScreen\("activity\.wakeResult", \{\}\) as Href\)\}/);
  assert.doesNotMatch(ringing, /wakeResultStore|WakeResultView|features\/celebration/);
  const flow = read("../../components/recital/RecitalFlow.tsx");
  assert.match(flow, /if \(step === "finished" && !isTest && !interrupted\) finishedRef\.current\(\);/);
  assert.match(flow, /if \(passed && !isTest\) \{\s+setWakeResult\(/, "a test never reaches the result screen");
  assert.doesNotMatch(flow, /features\/celebration|features\/art/);
});
