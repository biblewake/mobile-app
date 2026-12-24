import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  CELEBRATIONS, HAPTIC_PROFILES, MILESTONES, SEEN_MAX, SOUND_CUES, THEME_COLORS,
  checkMarks, CHECK_MARKS_MAX, firstBeat, parseSeen, planCelebration, rememberSeen, stageInk,
} from "./celebration.ts";
import { ART_KEYS } from "../art/artRegistry.ts";

const e = (eventId, milestone, value) => ({ eventId, milestone, value });
const screen = readFileSync(new URL("../../features/celebration/Celebration.tsx", import.meta.url), "utf8");
const cues = readFileSync(new URL("../../features/celebration/cues.ts", import.meta.url), "utf8");

test("every milestone has art, colours, cues and a timeline that ends", () => {
  for (const m of MILESTONES) {
    const s = CELEBRATIONS[m];
    assert.ok(ART_KEYS.includes(s.art), m);
    assert.ok(THEME_COLORS[s.theme] && HAPTIC_PROFILES[s.haptic], m);
    assert.ok(s.sound === null || SOUND_CUES.includes(s.sound), m);
    assert.ok(s.impactMs > 0 && s.impactMs < s.settleMs && s.settleMs <= 3000, m);
  }
  const ranks = MILESTONES.map((m) => `${CELEBRATIONS[m].level}.${CELEBRATIONS[m].order}`);
  assert.equal(new Set(ranks).size, ranks.length, "no two milestones tie for the lead");
});

test("results that arrive together become one screen, the biggest leading", () => {
  const plan = planCelebration([e("a", "wake_recited"), e("b", "streak_milestone", "7"), e("c", "mastery")], new Set());
  assert.equal(plan.lead.eventId, "c");
  assert.deepEqual(plan.alongside.map((x) => x.eventId), ["b", "a"]);
});

test("a result is celebrated once, however often it is delivered", () => {
  assert.equal(planCelebration([e("a", "lesson"), e("a", "lesson")], new Set()).alongside.length, 0);
  assert.equal(planCelebration([e("a", "lesson")], new Set(["a"])), null);
  assert.equal(planCelebration([], new Set()), null);
});

test("remembered results survive bad storage and stay bounded", () => {
  assert.deepEqual(parseSeen("{not json"), []);
  assert.deepEqual(parseSeen('["a",1,null,"b"]'), ["a", "b"]);
  const many = Array.from({ length: SEEN_MAX + 5 }, (_, i) => String(i));
  const kept = rememberSeen(many, ["new"]);
  assert.equal(kept.length, SEEN_MAX);
  assert.equal(kept.at(-1), "new");
});

test("reduced motion and a ringing alarm go straight to the result", () => {
  assert.equal(firstBeat({ reducedMotion: true, alarmActive: false }), "settled");
  assert.equal(firstBeat({ reducedMotion: false, alarmActive: true }), "settled");
  assert.equal(firstBeat({ reducedMotion: false, alarmActive: false }), "charge");
});

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
test("the large stage text is readable on every theme (3:1)", () => {
  for (const [theme, stops] of Object.entries(THEME_COLORS)) {
    const ink = lum(stageInk(theme) === "light" ? "#FFFFFF" : "#19384B");
    for (const stop of stops) {
      const bg = lum(stop);
      assert.ok((Math.max(ink, bg) + 0.05) / (Math.min(ink, bg) + 0.05) >= 3, `${theme} ${stop}`);
    }
  }
});

test("check marks show confirmed steps, and nothing when the count makes no sense", () => {
  assert.deepEqual(checkMarks(3, 3), [true, true, true]);
  assert.deepEqual(checkMarks(1, 2), [true, false]);
  assert.deepEqual(checkMarks(5, 3), [true, true, true]);
  assert.equal(checkMarks(0, CHECK_MARKS_MAX).length, CHECK_MARKS_MAX);
  for (const [done, total] of [[1, 0], [-1, 3], [1.5, 3], [NaN, 3], [1, CHECK_MARKS_MAX + 1]]) assert.deepEqual(checkMarks(done, total), []);
});

test("a theme for one use changes every stage colour together, so the ink always fits it", () => {
  assert.match(screen, /const stage = stageTheme \?\? spec\.theme;/);
  assert.equal(screen.match(/spec\.theme/g).length, 1);
});

test("the screen completes once, never waits for motion, and stays quiet during an alarm", () => {
  assert.match(screen, /if \(done\.current\) return;\s+done\.current = true;\s+onComplete\(\);/);
  assert.match(screen, /<Button label=\{actionLabel\} onPress=\{complete\}/);
  assert.doesNotMatch(screen, /disabled=/);
  assert.match(screen, /if \(alarmActive\) return;\s+return playCues/);
  assert.match(cues, /if \(getAlarmSession\(\)\.flow !== "none"\) return;/);
});

test("the ringing screen never uses celebrations or the art registry", () => {
  const ringing = readFileSync(new URL("../../app/alarm/ringing.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(ringing, /features\/celebration|features\/art|artRegistry/);
});
