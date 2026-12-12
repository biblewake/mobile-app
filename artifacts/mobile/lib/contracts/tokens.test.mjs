// Checks for the design tokens contract (docs/contracts/design-tokens.md).
// The main one: every text/background pairing meets WCAG 2.2 AA contrast.
import test from "node:test";
import assert from "node:assert/strict";
import * as tokens from "./tokens.ts";

const {
  CONTRAST_MIN,
  MIN_TEXT_SIZE,
  PROVISIONAL_TOKENS,
  alarmColors,
  alarmContrastPairs,
  colorThemes,
  space,
  themeContrastPairs,
  touchTarget,
  typeScale,
} = tokens;

/** WCAG 2.x relative luminance of a #RRGGBB colour. */
function luminance(hex) {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test("the contrast helper matches known WCAG values", () => {
  assert.equal(contrastRatio("#000000", "#FFFFFF").toFixed(2), "21.00");
  assert.equal(contrastRatio("#FFFFFF", "#FFFFFF").toFixed(2), "1.00");
  // #767676 on white is the classic 4.54:1 grey.
  assert.equal(contrastRatio("#767676", "#FFFFFF").toFixed(2), "4.54");
});

const HEX = /^#[0-9A-F]{6}$/;

for (const [scheme, theme] of Object.entries(colorThemes)) {
  test(`${scheme} theme: every colour is an upper-case #RRGGBB`, () => {
    for (const [role, value] of Object.entries(theme)) {
      assert.match(value, HEX, `${scheme} ${role}`);
    }
  });

  test(`${scheme} theme: every listed pairing meets WCAG AA`, () => {
    const failures = [];
    for (const { fg, bg, kind } of themeContrastPairs) {
      const ratio = contrastRatio(theme[fg], theme[bg]);
      if (ratio < CONTRAST_MIN[kind]) {
        failures.push(`${fg} on ${bg}: ${ratio.toFixed(2)} < ${CONTRAST_MIN[kind]} (${kind})`);
      }
    }
    assert.deepEqual(failures, []);
  });
}

test("light and dark themes define the same roles", () => {
  assert.deepEqual(
    Object.keys(colorThemes.dark).sort(),
    Object.keys(colorThemes.light).sort(),
  );
});

test("every text role is checked against at least one background", () => {
  const roles = Object.keys(colorThemes.light).filter((r) => r.startsWith("text."));
  // text.celebrate is display-only (30 pt and up), checked at the large-text minimum.
  const checked = new Set(
    themeContrastPairs.filter((p) => p.kind === "text" || p.kind === "largeText").map((p) => p.fg),
  );
  assert.deepEqual(roles.filter((r) => !checked.has(r)), []);
});

test("every background role is checked with primary and secondary text", () => {
  const bgs = Object.keys(colorThemes.light).filter((r) => r.startsWith("bg."));
  for (const bg of bgs) {
    for (const fg of ["text.primary", "text.secondary"]) {
      assert.ok(
        themeContrastPairs.some((p) => p.fg === fg && p.bg === bg && p.kind === "text"),
        `${fg} on ${bg} is not listed`,
      );
    }
  }
});

test("alarm screen: every listed pairing meets WCAG AA", () => {
  const failures = [];
  for (const { fg, bg, kind } of alarmContrastPairs) {
    for (const role of [fg, bg]) assert.match(alarmColors[role], HEX, role);
    const ratio = contrastRatio(alarmColors[fg], alarmColors[bg]);
    if (ratio < CONTRAST_MIN[kind]) {
      failures.push(`${fg} on ${bg}: ${ratio.toFixed(2)} < ${CONTRAST_MIN[kind]}`);
    }
  }
  assert.deepEqual(failures, []);
});

test("alarm screen: no text pairing uses the horizon colour", () => {
  // The bottom of the gradient is too light for white text (about 1.8:1).
  const onHorizon = alarmContrastPairs.filter(
    (p) => p.kind === "text" && p.bg === "alarm.horizon",
  );
  assert.deepEqual(onHorizon, []);
  assert.ok(contrastRatio(alarmColors["alarm.text"], alarmColors["alarm.horizon"]) < 3);
});

test("type scale: readable sizes and line heights", () => {
  for (const [role, style] of Object.entries(typeScale)) {
    assert.ok(style.size >= MIN_TEXT_SIZE, `${role} is smaller than ${MIN_TEXT_SIZE}`);
    assert.ok(style.lineHeight >= style.size, `${role} line height is below its size`);
  }
  // Scripture gets roomier leading than UI body text.
  assert.ok(typeScale["scripture.lg"].lineHeight / typeScale["scripture.lg"].size >= 1.4);
});

test("spacing sits on the 4-point grid and keys match their multiple", () => {
  for (const [step, value] of Object.entries(space)) {
    assert.equal(value, Number(step) * 4, `space[${step}]`);
  }
});

test("touch targets: 48 minimum, 64 on the alarm screen", () => {
  assert.ok(touchTarget.min >= 48);
  assert.ok(touchTarget.alarm >= 64);
});

// A plain object copy, so a computed lookup does not trip import/namespace.
const allExports = { ...tokens };

/** Resolves `exportName.key.with.dots` against the module's exports. */
function resolvePath(path) {
  const [exportName, ...restParts] = path.split(".");
  let node = allExports[exportName];
  let rest = restParts.join(".");
  while (rest !== "") {
    if (node === null || typeof node !== "object") return undefined;
    if (rest in node) return node[rest];
    const key = Object.keys(node).find((k) => rest.startsWith(`${k}.`));
    if (key === undefined) return undefined;
    node = node[key];
    rest = rest.slice(key.length + 1);
  }
  return node;
}

test("every provisional path names a real token and a founder question 1-10", () => {
  for (const [path, questions] of Object.entries(PROVISIONAL_TOKENS)) {
    assert.notEqual(resolvePath(path), undefined, `${path} does not exist`);
    assert.ok(questions.length > 0, `${path} lists no question`);
    for (const q of questions) assert.ok(q >= 1 && q <= 10, `${path}: question ${q}`);
  }
});

test("scene tints cover every time of day, are valid overlays and stay out of the UI colour roles", () => {
  assert.deepEqual(Object.keys(tokens.sceneTints).sort(), ["day", "evening", "morning", "night"]);
  for (const [time, tint] of Object.entries(tokens.sceneTints)) {
    assert.match(tint.color, /^#[0-9A-F]{6}$/, `${time} colour`);
    assert.ok(tint.opacity >= 0 && tint.opacity <= 1, `${time} opacity`);
  }
  assert.equal(tokens.sceneTints.day.opacity, 0);
  for (const pair of themeContrastPairs) {
    assert.ok(!String(pair.fg).startsWith("scene") && !String(pair.bg).startsWith("scene"));
  }
});

test("the whole dark theme is provisional until founder question 10", () => {
  assert.deepEqual(PROVISIONAL_TOKENS.darkColors, [10]);
});

test("tokens 2.0: Figma's palette and fonts (D-030)", () => {
  const light = colorThemes.light;
  assert.equal(tokens.DESIGN_TOKENS_VERSION, "2.0.1");
  // 2.0.1: Scripture is set in Inter Bold as in Figma, and the celebration's past-day gold is exact.
  assert.equal(tokens.fontFamilies.scripture.family, "Inter");
  assert.equal(typeScale["scripture.lg"].weight, 700);
  assert.equal(light["fill.milestonePast"], "#E8BA65");
  assert.equal(light["bg.canvas"], "#FFFCF7");
  assert.equal(light["text.primary"], "#19384B");
  // D-030's primary, kept for surfaces and accents with no text on them.
  assert.equal(light["fill.brandBright"], "#1688C7");
  assert.equal(light["fill.brandLip"], "#0871AE");
  // Behind white text the primary is the accessible #147DB7 (the founder's brief: "darker accessible
  // variations where necessary for text contrast").
  assert.equal(light["fill.brand"], "#147DB7");
  assert.ok(contrastRatio(light["text.onBrand"], light["fill.brand"]) >= 4.5);
  assert.ok(contrastRatio("#FFFFFF", "#1688C7") < 4.5, "why fill.brand differs from D-030's #1688C7");
  assert.equal(tokens.fontFamilies.ui.family, "Inter");
  assert.equal(tokens.fontFamilies.display.family, "Baloo 2");
  for (const role of ["display.celebrate", "display.headline", "display.stat"]) {
    assert.equal(typeScale[role].family, "display", role);
    assert.ok(typeScale[role].size >= 24, `${role}: display text is large text`);
  }
  assert.equal(tokens.pressLip.height, 6);
});
