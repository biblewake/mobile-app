// The Journey pathway (BW-G2-07, D-020) on the flight contract's regions.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { journeyNodes } from "./pathway.ts";
import { REGION_KEYS, REGIONS } from "../contracts/flight.ts";

const common = JSON.parse(fs.readFileSync(new URL("../../locales/en/common.json", import.meta.url), "utf8"));
const at = (key) => key.split(".").reduce((node, part) => node?.[part], common);

test("before the server answers, the dove is at the Ark and the rest is locked", () => {
  assert.deepEqual(
    journeyNodes(null).map((n) => [n.region, n.state]),
    [["ark", "here"], ["first_shore", "locked"], ["olive_grove", "locked"]],
  );
});

test("the server's open regions move the dove along, in story order", () => {
  assert.deepEqual(journeyNodes(["ark", "first_shore"]).map((n) => n.state), ["visited", "here", "locked"]);
  assert.deepEqual(journeyNodes(["ark", "first_shore", "olive_grove"]).map((n) => n.state), ["visited", "visited", "here"]);
});

test("a region is never shown open past a locked one", () => {
  assert.deepEqual(journeyNodes(["ark", "olive_grove"]).map((n) => n.state), ["here", "locked", "locked"]);
});

test("locked regions say which story milestone opens them", () => {
  const nodes = journeyNodes(["ark"]);
  assert.equal(nodes[0].unlockedBy, null);
  assert.equal(nodes[1].unlockedBy, REGIONS.first_shore.unlockedBy);
  assert.equal(nodes[2].unlockedBy, REGIONS.olive_grove.unlockedBy);
});

test("every region has its name and every unlock milestone its line in English", () => {
  for (const region of REGION_KEYS) {
    assert.equal(typeof at(REGIONS[region].titleKey), "string", REGIONS[region].titleKey);
    const by = REGIONS[region].unlockedBy;
    if (by) assert.equal(typeof at(`journey.unlock.${by}`), "string", `journey.unlock.${by}`);
  }
});
