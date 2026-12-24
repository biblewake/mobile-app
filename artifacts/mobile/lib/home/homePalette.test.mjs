import test from "node:test";
import assert from "node:assert/strict";
import { lightColors } from "../contracts/tokens.ts";
import { CARD, ROW_TILE, TILE } from "./homePalette.ts";

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("text on every Home card meets WCAG AA, and icons 3:1", () => {
  const failures = [];
  const check = (name, fg, bg, min) => {
    if (ratio(fg, bg) < min) failures.push(`${name}: ${ratio(fg, bg).toFixed(2)}`);
  };
  for (const [name, c] of Object.entries(CARD)) {
    check(`${name} title`, c.title, c.bg, 4.5);
    check(`${name} body`, c.body, c.bg, 4.5);
    check(`${name} button`, c.buttonText, c.button, 4.5);
    check(`${name} icon`, c.icon, c.tile, 3);
  }
  for (const [name, c] of Object.entries(ROW_TILE)) check(`${name} row`, c.icon, c.bg, 3);
  for (const role of ["text.primary", "text.secondary", "text.link"]) {
    check(`${role} on info`, lightColors[role], TILE.info, 4.5);
    check(`${role} on confess`, lightColors[role], TILE.confess, 4.5);
  }
  check("success", lightColors["text.success"], TILE.success, 4.5);
  check("success body", lightColors["text.primary"], TILE.success, 4.5);
  assert.deepEqual(failures, []);
});
