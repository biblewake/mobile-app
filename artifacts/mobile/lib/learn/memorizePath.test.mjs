// The Memorize Scripture path (G3.5): row places, the review/status detail, Home's inline window
// and the status labels, checked against the Unit 1 fixture.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { currentRow, homeWindow, introducedCount, introducedShare, pathRows, statusLabelKey } from "./memorizePath.ts";

const unit = JSON.parse(fs.readFileSync(new URL("../../fixtures/content/unit-01-gods-love.json", import.meta.url), "utf8"));
const slugs = unit.unit.passages;
const common = JSON.parse(fs.readFileSync(new URL("../../locales/en/common.json", import.meta.url), "utf8"));

test("empty pathway has no active passage or progress", () => {
  assert.deepEqual(homeWindow([]), []);
  assert.equal(currentRow([]), null);
  assert.equal(introducedShare([]), 0);
});

const rows = (introduced = [], status = {}, due = []) =>
  pathRows({ slugs, introduced: new Set(introduced), status: new Map(Object.entries(status)), due: new Set(due) });

test("a new learner: the first passage is current, the rest upcoming, nothing introduced", () => {
  const r = rows();
  assert.equal(r.length, 6);
  assert.deepEqual(r.map((x) => x.place), ["current", "upcoming", "upcoming", "upcoming", "upcoming", "upcoming"]);
  assert.equal(currentRow(r).slug, slugs[0]);
  assert.equal(introducedCount(r), 0);
  assert.equal(introducedShare(r), 0);
  assert.deepEqual(homeWindow(r).map((x) => x.position), [1, 2]);
});

test("introduced passages carry their status; a due review wins the row detail", () => {
  const r = rows([slugs[0], slugs[1], slugs[2]], { [slugs[0]]: "memorized", [slugs[1]]: "practicing", [slugs[2]]: "learning" }, [slugs[1]]);
  assert.deepEqual(r.map((x) => x.detail), ["memorized", "review", "learning", "current", "upcoming", "upcoming"]);
  assert.equal(r[1].status, "practicing", "due is independent of the status");
  assert.equal(r[1].due, true);
  assert.equal(introducedCount(r), 3);
  assert.equal(introducedShare(r), 0.5);
});

test("Home shows two introduced passages before the current one and the next one after it", () => {
  const r = rows(slugs.slice(0, 4));
  assert.deepEqual(homeWindow(r).map((x) => [x.position, x.place]), [
    [3, "introduced"],
    [4, "introduced"],
    [5, "current"],
    [6, "upcoming"],
  ]);
});

test("everything introduced: no current row, Home shows the last three", () => {
  const r = rows(slugs, { [slugs[5]]: "retained" });
  assert.equal(currentRow(r), null);
  assert.equal(introducedShare(r), 1);
  assert.deepEqual(homeWindow(r).map((x) => x.position), [4, 5, 6]);
  assert.equal(r[5].detail, "retained");
});

test("order wins: a passage after the current one is upcoming even if introduced, and never due", () => {
  const r = rows([slugs[0], slugs[3]], {}, [slugs[3]]);
  assert.deepEqual(r.map((x) => x.place), ["introduced", "current", "upcoming", "upcoming", "upcoming", "upcoming"]);
  assert.equal(r[3].due, false);
});

test("every status has an English label; practicing reads Familiar (decision Q1)", () => {
  const labels = Object.fromEntries(
    ["new", "learning", "practicing", "memorized", "retained"].map((s) => [s, statusLabelKey(s).split(".").reduce((o, k) => o?.[k], common)]),
  );
  assert.deepEqual(labels, { new: "Not started", learning: "Learning", practicing: "Familiar", memorized: "Memorized", retained: "Retained" });
});
