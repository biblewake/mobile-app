import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const packageUrl = new URL("../package.json", import.meta.url);
const mobilePackage = JSON.parse(readFileSync(packageUrl, "utf8"));
const mobileRequire = createRequire(packageUrl);
const babelConfig = readFileSync(new URL("../babel.config.js", import.meta.url), "utf8");

test("the Babel preset named by babel.config.js is directly resolvable by the mobile app", () => {
  const preset = babelConfig.match(/presets:\s*\[\[\s*["']([^"']+)["']/)?.[1];
  assert.equal(preset, "babel-preset-expo");
  const declaredVersion = mobilePackage.devDependencies?.[preset];
  assert.match(declaredVersion ?? "", /^~57\./);
  assert.match(mobileRequire.resolve(preset), /babel-preset-expo/);
});
