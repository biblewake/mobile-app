// Home's scene slot height (BW-G2-07, agreed with A4).
import test from "node:test";
import assert from "node:assert/strict";

import { HOME_SCENE_MAX, HOME_SCENE_MIN, homeSceneHeight } from "./sceneHeight.ts";

test("40% of the window between the clamps", () => {
  assert.equal(homeSceneHeight(812), 325);
});

test("clamped on small and tall windows", () => {
  assert.equal(homeSceneHeight(500), HOME_SCENE_MIN);
  assert.equal(homeSceneHeight(1400), HOME_SCENE_MAX);
});
