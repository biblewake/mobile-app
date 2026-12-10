// The Learn unit path (BW-G2-07): node states, the winding layout and
// passage references, checked against the Unit 1 fixture.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { nodeOffset, passageRefMessage, pathNodes, unitComplete } from "./path.ts";

const unit = JSON.parse(fs.readFileSync(new URL("../../fixtures/content/unit-01-gods-love.json", import.meta.url), "utf8"));
const slugs = unit.unit.passages;
const common = JSON.parse(fs.readFileSync(new URL("../../locales/en/common.json", import.meta.url), "utf8"));

test("a new learner: the first passage is current, the rest are locked", () => {
  const nodes = pathNodes(slugs, new Set());
  assert.equal(nodes.length, 6);
  assert.deepEqual(nodes.map((n) => n.state), ["current", "locked", "locked", "locked", "locked", "locked"]);
  assert.deepEqual(nodes.map((n) => n.position), [1, 2, 3, 4, 5, 6]);
});

test("finished passages are done and the next one is current", () => {
  const nodes = pathNodes(slugs, new Set([slugs[0], slugs[1]]));
  assert.deepEqual(nodes.map((n) => n.state), ["done", "done", "current", "locked", "locked", "locked"]);
  assert.equal(unitComplete(nodes), false);
  assert.equal(unitComplete(pathNodes(slugs, new Set(slugs))), true);
  assert.equal(unitComplete([]), false);
});

test("the path never runs out of order: a later passage stays locked behind the current one", () => {
  const nodes = pathNodes(slugs, new Set([slugs[0], slugs[3]]));
  assert.deepEqual(nodes.map((n) => n.state), ["done", "current", "locked", "locked", "locked", "locked"]);
});

test("the path winds: one full wave every six nodes, within -1..1", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(nodeOffset), [0, 0.87, 0.87, 0, -0.87, -0.87, 0]);
  for (let i = 0; i < 40; i += 1) assert.ok(Math.abs(nodeOffset(i)) <= 1);
});

test("references use one i18n template per shape, never string joining", () => {
  assert.deepEqual(passageRefMessage({ book: "JHN", chapter: 3, verse: 16 }, "John"), {
    key: "bible.ref.verse",
    values: { book: "John", chapter: 3, verse: 16 },
  });
  assert.equal(passageRefMessage({ book: "LAM", chapter: 3, verse: 22, endVerse: 23 }, "Lamentations").key, "bible.ref.range");
  assert.deepEqual(passageRefMessage({ book: "ROM", chapter: 8, verse: 38, endChapter: 9, endVerse: 1 }, "Romans").values, {
    book: "Romans",
    chapter: 8,
    verse: 38,
    endChapter: 9,
    endVerse: 1,
  });
});

test("every passage in the fixture has its book name and reference template in English", () => {
  for (const passage of unit.passages) {
    const book = common.bible.books[passage.ref.book];
    assert.ok(book, `bible.books.${passage.ref.book}`);
    const { key } = passageRefMessage(passage.ref, book);
    assert.ok(common.bible.ref[key.split(".").pop()], key);
  }
  assert.equal(Object.keys(common.bible.books).length, 66);
});
