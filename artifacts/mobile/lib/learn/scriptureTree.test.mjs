import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { coverRect, placeLabel, TREE_ART, TREE_SPOTS } from "./scriptureTree.ts";

const LABEL = { width: 140, height: 56 };
const areas = [
  { width: 320, height: 380 },
  { width: 390, height: 505 },
  { width: 430, height: 600 },
  { width: 768, height: 620 },
];

test("the spots are measured on the bundled artwork", () => {
  const manifest = JSON.parse(fs.readFileSync(new URL("../../assets/illustrations/manifest.json", import.meta.url), "utf8"));
  const art = manifest.assets.find((a) => a.id === "scripture-tree");
  assert.deepEqual([art.width, art.height], [TREE_ART.width, TREE_ART.height]);
  for (const { x, y } of TREE_SPOTS) assert.ok(x > 0 && x < 1 && y > 0 && y < 1);
});

test("the artwork covers the area without stretching", () => {
  for (const area of areas) {
    const r = coverRect(area);
    assert.ok(r.width >= area.width - 0.01 && r.height >= area.height - 0.01);
    assert.ok(Math.abs(r.width / r.height - TREE_ART.width / TREE_ART.height) < 1e-9);
  }
});

test("on every phone size all labels stay on screen and never overlap", () => {
  for (const area of areas) {
    const at = TREE_SPOTS.map((spot) => placeLabel(spot, LABEL, area));
    for (const [i, a] of at.entries()) {
      assert.ok(a.left >= 0 && a.left + LABEL.width <= area.width, `${area.width}: label ${i} across`);
      assert.ok(a.top >= 0 && a.top + LABEL.height <= area.height, `${area.width}: label ${i} down`);
      for (const b of at.slice(i + 1)) {
        const apart = a.left + LABEL.width <= b.left || b.left + LABEL.width <= a.left || a.top + LABEL.height <= b.top || b.top + LABEL.height <= a.top;
        assert.ok(apart, `${area.width}x${area.height}: label ${i} overlaps another`);
      }
    }
  }
});
