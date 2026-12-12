import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  COMPANION_ACCESSORIES,
  COMPANION_ART_STAGES,
  COMPANION_EXPRESSIONS,
  COMPANION_POSES,
  POSE_FOR_STATE,
  POSE_FOR_TRIGGER,
  artStageForGrowth,
  companionArtFor,
  sceneArtFor,
} from "./companionArt.ts";
import { COMPANION_INPUT_TRIGGERS, COMPANION_PERSISTENT_STATES, COMPANION_TIMES_OF_DAY } from "../contracts/companion.ts";
import { REGION_KEYS } from "../contracts/flight.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const manifest = JSON.parse(readFileSync(`${root}assets/illustrations/manifest.json`, "utf8"));
const ids = new Set(manifest.assets.map((a) => a.id));
const source = readFileSync(`${root}features/companion/illustrations.ts`, "utf8");

test("the manifest has the 48 library assets, each file on disk, ids unique", () => {
  assert.equal(manifest.assets.length, 48);
  assert.equal(ids.size, 48);
  for (const a of manifest.assets) {
    assert.ok(existsSync(root + a.file), a.file);
    assert.match(a.figmaNodeId, /^\d+:\d+$/);
    assert.ok(a.width > 0 && a.height > 0);
  }
});

test("features/companion/illustrations.ts requires every manifest file (Metro needs literal requires)", () => {
  for (const a of manifest.assets) {
    assert.ok(source.includes(`"${a.id}": require("../../${a.file}")`), a.id);
  }
});

test("every pose × expression × stage resolves to a library asset", () => {
  for (const stage of COMPANION_ART_STAGES)
    for (const pose of COMPANION_POSES)
      for (const expression of COMPANION_EXPRESSIONS) {
        const art = companionArtFor({ pose, expression, stage });
        assert.ok(ids.has(art.id), `${stage}/${pose}/${expression} → ${art.id}`);
        assert.equal(art.stage, stage);
      }
});

test("an exact drawing wins; a missing face moves to the pose that has it", () => {
  assert.equal(companionArtFor({}).id, "dove-front-wings-closed");
  assert.equal(companionArtFor({ pose: "standing", expression: "sleepy" }).id, "dove-front-sleepy");
  assert.equal(companionArtFor({ pose: "wingsOpenLeft", expression: "happy" }).id, "dove-left-wings-open-happy");
  const sleepyWaving = companionArtFor({ pose: "waving", expression: "sleepy" });
  assert.deepEqual([sleepyWaving.id, sleepyWaving.pose], ["dove-front-sleepy", "standing"]);
  const happyStanding = companionArtFor({ pose: "standing", expression: "happy" });
  assert.deepEqual([happyStanding.id, happyStanding.pose], ["dove-front-wings-open-happy", "wingsOpen"]);
});

test("the fledgling keeps waving and the branch, and stands otherwise", () => {
  assert.equal(companionArtFor({ stage: "fledgling", pose: "waving" }).id, "fledgling-waving");
  assert.equal(companionArtFor({ stage: "fledgling", pose: "holdingBranch" }).id, "fledgling-front-olive-branch");
  assert.equal(companionArtFor({ stage: "fledgling", pose: "flying", expression: "happy" }).id, "fledgling-front-wings-closed");
  assert.equal(artStageForGrowth(0), "fledgling");
  for (const s of [1, 2, 3]) assert.equal(artStageForGrowth(s), "dove");
});

test("every contract state and trigger has a still (away draws nothing)", () => {
  for (const state of COMPANION_PERSISTENT_STATES) {
    const p = POSE_FOR_STATE[state];
    if (state === "away") assert.equal(p, null);
    else assert.ok(ids.has(companionArtFor(p).id), state);
  }
  for (const trig of COMPANION_INPUT_TRIGGERS) assert.ok(ids.has(companionArtFor(POSE_FOR_TRIGGER[trig]).id), trig);
});

test("accessories are library assets", () => {
  for (const a of COMPANION_ACCESSORIES) assert.ok(ids.has(a), a);
});

test("every chapter × time of day has a backdrop, props and sky from the library", () => {
  for (const chapter of REGION_KEYS)
    for (const tod of COMPANION_TIMES_OF_DAY) {
      const s = sceneArtFor(chapter, tod);
      for (const id of [s.backdrop, ...s.props, ...s.sky]) assert.ok(ids.has(id), `${chapter}/${tod}: ${id}`);
    }
  assert.equal(sceneArtFor("ark", "day").release, "R1");
  assert.deepEqual(sceneArtFor("ark", "night").sky, ["moon", "star"]);
});
