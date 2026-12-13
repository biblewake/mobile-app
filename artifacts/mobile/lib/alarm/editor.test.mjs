import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { editorSearch, repeatDays, toggleCheck } from "./editor.ts";
import { wakeUpCheckSettingsForSave } from "../wakeUpChecks.ts";

test("the new-alarm link clears both parameters and reads only a seeded choice", () => {
  const screen = readFileSync(new URL("../../app/(tabs)/alarms/index.tsx", import.meta.url), "utf8");
  const sheet = readFileSync(new URL("../../components/AlarmEditSheet.tsx", import.meta.url), "utf8");
  assert.match(screen, /open: undefined, passagePath: undefined/);
  assert.match(sheet, /!alarm && propAlarmType !== "normal"/);
  assert.match(sheet, /choicesRef.current.find\(\(item\) => item.passagePath === targetPath\)/);
  assert.match(sheet, /path: targetPath \?\? choice\?\.passagePath/);
  assert.match(sheet, /choice.passagePath === current.path/);
  assert.match(sheet, /choice.passagePath === verse.path/);
});

test("repeat defaults to weekdays and a saved one-time alarm never restores stale repeat days", () => {
  const days = repeatDays();
  assert.deepEqual(days, [false, true, true, true, true, true, false]);
  assert.deepEqual(repeatDays({ days, scheduleType: "one-time" }), Array(7).fill(false));
  const saved = repeatDays({ days });
  saved[0] = true;
  assert.equal(days[0], false);
});

test("checks use the editor order, toggle off and never carry into normal alarms", () => {
  const all = toggleCheck(["devotional", "typing"], "math");
  assert.deepEqual(all, ["typing", "math", "devotional"]);
  assert.deepEqual(toggleCheck(all, "typing"), ["math", "devotional"]);
  assert.deepEqual(toggleCheck(["math"], "math"), []);
  assert.deepEqual(wakeUpCheckSettingsForSave("normal", all).wakeUpCheckTypes, []);
});

test("search handles book prefixes, codes and range dashes without fabricating missing choices", () => {
  const rows = [{ ref: { book: "LAM" }, text: "" }];
  const format = () => "Lamentations 3:22–23";
  for (const query of ["Lam. 3 : 22-23", "LAM3", "La 3:22", "Lamentations 3:22–23"]) {
    assert.deepEqual(editorSearch(rows, query, format), rows);
  }
  assert.deepEqual(editorSearch(rows, "Lam 9:5", format), []);
});
