import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { REPEAT_PRESETS, editorSearch, repeatDays, repeatPreset, toggleCheck } from "./editor.ts";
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

test("repeat presets match the saved week, and anything else is custom", () => {
  assert.equal(repeatPreset(repeatDays()), "weekdays");
  assert.equal(repeatPreset(REPEAT_PRESETS.everyDay), "everyDay");
  assert.equal(repeatPreset(repeatDays({ days: [], scheduleType: "one-time" })), "once");
  assert.equal(repeatPreset([true, false, false, false, false, false, true]), null);
});

test("sheets and pages change a draft, and only Save hands the alarm to the scheduler", () => {
  const sheet = readFileSync(new URL("../../components/AlarmEditSheet.tsx", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.equal(sheet.match(/await onSave\(/g).length, 1);
  assert.match(sheet, /if \(busy\.current \|\| alarmUp \|\| \(scripture && !selected\)\) return;/);
  assert.match(sheet, /if \(result && !result\.success\) \{\s*setFailed\(true\);\s*return;/, "a failed save keeps the editor open");
  const back = sheet.slice(sheet.indexOf("const back = "), sheet.indexOf("const apply = "));
  assert.doesNotMatch(back, /set(Days|Name|Type|Mode|Verse|Checks|Difficulty|Sound)\(/, "going back applies nothing");
  // The sheets stay inside the one window that hides for a ringing alarm.
  assert.equal(sheet.match(/<AlarmSafeModal/g).length, 1);
});

test("the editor opens only after the type sheet has left the screen (iPhone ignores it otherwise)", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const screen = read("../../app/(tabs)/alarms/index.tsx");
  assert.match(screen, /<Sheet visible=\{choosingType\}[^\n]+ onClosed=\{openPicked\}/);
  assert.match(screen, /<AlarmTypeChoices onPick=\{pickType\} \/>/);
  const pick = screen.slice(screen.indexOf("const pickType"), screen.indexOf("const openPicked"));
  assert.match(pick, /setChoosingType\(false\)/);
  assert.doesNotMatch(pick, /setNewAlarmType|startNew/);
  // Both buttons on the Alarms tab ask for the type first.
  const home = read("../../features/alarms/AlarmsHomeView.tsx");
  assert.match(home, /onPress=\{onAdd\}[\s\S]*?testID="alarms-add"/);
  assert.match(home, /onPress=\{props\.onAdd\} testID="alarms-first"/);
  // The sheet reports it once: from iPhone's own dismissal, or a timer if that never comes.
  const sheet = read("../../components/ui/Sheet.tsx");
  assert.match(sheet, /onDismiss=\{closed\}/);
  assert.match(sheet, /if \(!closing\.current\) return;\n\s+closing\.current = false;/);
  assert.match(sheet, /setMounted\(false\);\n\s+closing\.current = true;/);
});

test("the time wheels never shrink their numbers to fit: iPhone keeps the shrunken size when one is selected", () => {
  const wheel = readFileSync(new URL("../../components/AlarmEditSheet.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(wheel, /adjustsFontSizeToFit/);
});
