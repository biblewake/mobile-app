import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

import { ART, ART_KEYS, missingArt, stillFor } from "./artRegistry.ts";

const root = new URL("../../", import.meta.url);
const ids = new Set(JSON.parse(readFileSync(new URL("assets/illustrations/manifest.json", root), "utf8")).assets.map((a) => a.id));

test("every art key draws a bundled still today, directly or through a stand-in", () => {
  for (const key of ART_KEYS) assert.ok(ids.has(stillFor(key)), key);
  assert.deepEqual(Object.keys(ART).sort(), [...ART_KEYS].sort());
});

test("missing artwork is listed, so it can't ship unnoticed", () => {
  const missing = missingArt();
  assert.ok(missing.includes("M10-clock"));
  assert.ok(!missing.includes("C06-flame"));
});

test("every mascot pose is the same bird: the V3 dove, never the older white one", () => {
  for (const key of ART_KEYS.filter((k) => k.startsWith("M"))) assert.match(stillFor(key), /^dove-v3-/, key);
});

test("no art key uses the retired Ark scenes, accessories or fledgling (D-038)", () => {
  for (const key of ART_KEYS) assert.doesNotMatch(stillFor(key), /ark|noah|nest|fledgling|scarf|bandana|bow-tie|crown|hat/, key);
});

test("no screen draws the older white dove directly", () => {
  const files = ["app", "features", "components"].flatMap((dir) =>
    readdirSync(new URL(`${dir}/`, root), { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile() && f.name.endsWith(".tsx"))
      .map((f) => `${f.parentPath}/${f.name}`.replaceAll("\\", "/"))
      .filter((f) => !f.includes("/dev/")),
  );
  assert.ok(files.length > 100);
  for (const file of files) assert.doesNotMatch(readFileSync(file, "utf8"), /"dove-(front|left|right|waving|mascot|flying)/, file);
});
