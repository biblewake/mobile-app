// Shared UI typography (BW-G2-03): font faces, the system-font fallback and
// progress clamping.
import test from "node:test";
import assert from "node:assert/strict";
import { FONT_FACES, clampProgress, nearestFace, resolveTextStyle } from "./typography.ts";
import { fontFamilies, typeScale } from "../contracts/tokens.ts";

test("every type role resolves to a bundled face once fonts are loaded", () => {
  for (const [role, style] of Object.entries(typeScale)) {
    const resolved = resolveTextStyle(style, { fontsReady: true });
    assert.ok(resolved.fontFamily, `${role} has a face`);
    // Face keys drop the family's spaces ("Baloo 2" → "Baloo2_800ExtraBold").
    assert.ok(
      resolved.fontFamily.startsWith(fontFamilies[style.family].family.replace(/\s/g, "")),
      `${role} uses ${fontFamilies[style.family].family}`,
    );
    // A bundled face carries its own weight; fontWeight would make Android pick a synthetic one.
    assert.equal(resolved.fontWeight, undefined);
    assert.equal(resolved.fontSize, style.size);
    assert.equal(resolved.lineHeight, style.lineHeight);
  }
});

test("before fonts load, every role draws with the system font at the same metrics", () => {
  for (const [role, style] of Object.entries(typeScale)) {
    const resolved = resolveTextStyle(style, { fontsReady: false, serifFallback: "serif" });
    if (style.family === "scripture") assert.equal(resolved.fontFamily, "serif", role);
    else assert.equal(resolved.fontFamily, undefined, `${role} uses the system font`);
    assert.equal(resolved.fontWeight, String(style.weight));
    assert.equal(resolved.fontSize, style.size);
    assert.equal(resolved.lineHeight, style.lineHeight);
  }
});

test("tabular numbers and tracking carry through", () => {
  assert.deepEqual(resolveTextStyle(typeScale["display.alarm"], { fontsReady: true }).fontVariant, ["tabular-nums"]);
  assert.equal(resolveTextStyle(typeScale["scripture.ref"], { fontsReady: false }).letterSpacing, 0.3);
});

test("a weight with no face of its own uses the nearest one", () => {
  assert.equal(nearestFace("scripture", 800), FONT_FACES.scripture[700]);
  assert.equal(nearestFace("ui", 600), "Inter_600SemiBold");
  // The display family has only ExtraBold: every weight draws with it.
  assert.equal(nearestFace("display", 400), "Baloo2_800ExtraBold");
  assert.equal(nearestFace("display", 800), "Baloo2_800ExtraBold");
});

test("progress is clamped to 0-1, so nothing shows over 100%", () => {
  assert.equal(clampProgress(-1), 0);
  assert.equal(clampProgress(Number.NaN), 0);
  assert.equal(clampProgress(0.4), 0.4);
  assert.equal(clampProgress(1.7), 1);
  assert.equal(clampProgress(Infinity), 0);
});
