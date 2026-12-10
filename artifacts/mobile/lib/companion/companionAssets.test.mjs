// features/companion/assets.ts mirrors the asset registry with literal
// require() calls (Metro needs them). This checks the two stay in step, and
// that every bundled file exists.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { ASSET_REGISTRY, SCENE_LAYERS } from "../contracts/assets.ts";
import { COMPANION_ASSET } from "../contracts/companion.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const source = readFileSync(`${root}features/companion/assets.ts`, "utf8");
const required = (name) => {
  const m = source.match(new RegExp(`${name}:\\s*require\\("\\.\\./\\.\\./([^"]+)"\\)`));
  return m ? m[1] : null;
};
const constRequired = (name) => {
  const m = source.match(new RegExp(`export const ${name}[^=]*=\\s*require\\("\\.\\./\\.\\./([^"]+)"\\)`));
  return m ? m[1] : null;
};

test("the companion stills match the contract's fallback images", () => {
  for (const [state, file] of Object.entries(COMPANION_ASSET.fallbackImages)) {
    if (file === null) continue;
    assert.equal(required(state), file, state);
    assert.ok(existsSync(root + file), file);
  }
});

test("the Ark plates, fallback and nest match the asset registry", () => {
  for (const layer of SCENE_LAYERS) {
    assert.equal(required(layer), ASSET_REGISTRY["scene.ark"].layers[layer], layer);
    assert.ok(existsSync(root + ASSET_REGISTRY["scene.ark"].layers[layer]), layer);
  }
  assert.equal(constRequired("ARK_FALLBACK"), ASSET_REGISTRY["scene.ark.fallback"].file);
  assert.equal(constRequired("ARK_NEST"), ASSET_REGISTRY["scene.ark.nest"].file);
});
