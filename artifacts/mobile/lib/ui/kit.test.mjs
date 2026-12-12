// The component kit v2 (G3.5 Phase 1): what every screen can rely on, checked from source.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const UI = fileURLToPath(new URL("../../components/ui/", import.meta.url));
const read = (f) => fs.readFileSync(path.join(UI, f), "utf8").replace(/\r\n/g, "\n");
const index = read("index.ts");

test("the kit exports every Figma component", () => {
  for (const name of [
    "Button", "IconButton", "Card", "SelectionCard", "ActivityRow", "ScriptureCard", "DialogueBubble",
    "ProgressBar", "SegmentedProgress", "PathNode", "StreakPill", "WeekDots", "Badge", "Toggle", "TextField",
    "BottomSheet", "AnswerFeedbackSheet", "ConfirmDialog", "CelebrationLayout",
    "EmptyState", "LoadingState", "OfflineState", "ErrorState",
  ]) {
    assert.match(index, new RegExp(`\\b${name}\\b`), name);
  }
});

test("overlay windows hide while an alarm rings; the feedback panel is not a window", () => {
  assert.match(read("ConfirmDialog.tsx"), /<AlarmSafeModal\b/);
  assert.match(read("Sheet.tsx"), /<AlarmSafeModal\b/);
  assert.doesNotMatch(read("AnswerFeedbackSheet.tsx"), /Modal\b/);
});

test("the Scripture card always labels the edition (WEB only, D-008)", () => {
  const card = read("ScriptureCard.tsx");
  assert.match(card, /t\("bible\.editionShort\.engwebp"\)/);
});

test("the primary button sits on the 6 pt lip and uses the button type role", () => {
  const button = read("Button.tsx");
  assert.match(button, /theme\.pressLip\.height/);
  assert.match(button, /variant=\{size === "lg" \? "button" : "label"\}/);
});

test("a destructive confirm never uses the brand blue", () => {
  assert.match(read("ConfirmDialog.tsx"), /variant="danger" label=\{confirmLabel\}/);
});
