// Alarm verses from the seeded content only (QA-05, rule 1, D-008): the choices are the bundle's
// WEB passages, and every saved alarm verse resolves to one of them.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { alarmVerseChoices, refKey, resolveAlarmVerse, searchAlarmVerses } from "./alarmVerses.ts";
import { passageRefMessage } from "./path.ts";

const bundle = JSON.parse(fs.readFileSync(new URL("../../fixtures/content/unit-01-gods-love.json", import.meta.url), "utf8"));
const en = JSON.parse(fs.readFileSync(new URL("../../locales/en/common.json", import.meta.url), "utf8"));
/** The app's reference format (bible.ref.* in the English strings), without i18next. */
const formatRef = (ref) => {
  const { key, values } = passageRefMessage(ref, en.bible.books[ref.book]);
  const template = key.split(".").reduce((o, k) => o[k], en);
  return template.replace(/{{(\w+)}}/g, (_, name) => String(values[name]));
};
const choices = alarmVerseChoices([bundle], "engwebp");
const sourceVerse = (book, chapter, verse) => bundle.verses.find((v) => v.book === book && v.chapter === chapter && v.verse === verse).text;

test("the choices are Unit 1's passages, in teaching order, with the seeded WEB text", () => {
  assert.deepEqual(choices.map((c) => c.passagePath.split("/").pop()), bundle.unit.passages);
  assert.equal(choices[0].text, sourceVerse("JHN", 3, 16));
  const lam = choices.find((c) => c.passagePath.endsWith("lam-3-22-23"));
  assert.equal(lam.text, `${sourceVerse("LAM", 3, 22)} ${sourceVerse("LAM", 3, 23)}`);
  for (const c of choices) {
    assert.ok(bundle.verses.some((v) => c.text.includes(v.text)), "every choice is built from seeded verses");
    assert.equal(c.unitTitle.en, "God's Love");
  }
  assert.deepEqual(alarmVerseChoices([bundle], "engkjv"), [], "an edition the bundle doesn't have gives nothing");
});

test("references match however they were typed or dashed", () => {
  assert.equal(refKey("John 3:16"), refKey(" john  3:16 "));
  assert.equal(refKey("Lamentations 3:22-23"), refKey("Lamentations 3:22DASH23".replace("DASH", String.fromCharCode(0x2013))));
});

test("a legacy NIV-list alarm becomes the same passage in the WEB", () => {
  const legacy = { verseRef: "John 3:16", verseText: "For God so loved the world that he gave his one and only Son" };
  const r = resolveAlarmVerse(legacy, choices, formatRef);
  assert.equal(r.matched, true);
  assert.equal(r.verseRef, "John 3:16");
  assert.equal(r.verseText, sourceVerse("JHN", 3, 16));
  const range = resolveAlarmVerse({ verseRef: "Lamentations 3:22-23" }, choices, formatRef);
  assert.equal(range.matched, true);
  assert.ok(range.verseText.startsWith(sourceVerse("LAM", 3, 22)));
});

test("a verse with no WEB passage (or AI text) falls back to the default passage, never its own text", () => {
  for (const saved of [{ verseRef: "Philippians 4:13", verseText: "I can do all this through him" }, { verseRef: "" }, {}]) {
    const r = resolveAlarmVerse(saved, choices, formatRef);
    assert.equal(r.matched, false);
    assert.equal(r.choice, choices[0]);
    assert.equal(r.verseText, sourceVerse("JHN", 3, 16));
  }
  assert.equal(resolveAlarmVerse({ verseRef: "John 3:16" }, [], formatRef), null);
});

test("search by reference or words", () => {
  assert.equal(searchAlarmVerses(choices, "", formatRef).length, choices.length);
  assert.deepEqual(searchAlarmVerses(choices, "romans", formatRef).map((c) => c.passagePath.split("/").pop()), ["rom-5-8", "rom-8-38-39"]);
  assert.deepEqual(searchAlarmVerses(choices, "MERCIES", formatRef).map((c) => c.passagePath.split("/").pop()), ["lam-3-22-23"]);
  assert.deepEqual(searchAlarmVerses(choices, "zzz", formatRef), []);
});

test("the NIV list and the AI verse service are gone", () => {
  for (const path of [
    "../../constants/verses.ts",
    "../../services/verseService.ts",
    "../../components/VersePickerSheet.tsx",
    "../../../../supabase/functions/verses/index.ts",
    // The old onboarding questions, with their KJV/NIV/ESV/NKJV/NLT translation choice (dead code).
    "../../components/onboarding/content.ts",
  ]) {
    assert.equal(fs.existsSync(new URL(path, import.meta.url)), false, path);
  }
  const workflow = fs.readFileSync(new URL("../../../../.github/workflows/deploy-edge-functions.yml", import.meta.url), "utf8");
  assert.doesNotMatch(workflow, /functions deploy verses/);
});

test("the alarm editor's choices follow the content store; a refresh never resets the form", () => {
  const sheet = fs.readFileSync(new URL("../../components/AlarmEditSheet.tsx", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const glue = fs.readFileSync(new URL("../../features/learn/alarmVerses.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  // The choices come from a hook subscribed to the store, not a one-off read on mount.
  assert.match(sheet, /const verseChoices = useAlarmVerseChoices\(\);/);
  assert.doesNotMatch(sheet, /useMemo\(\(\) => currentAlarmVerseChoices\(\), \[\]\)/);
  assert.match(glue, /useSyncExternalStore\(contentStore\.subscribe, contentStore\.version, contentStore\.version\)/);
  // The full reset runs when the sheet opens or its alarm changes, never on new choices.
  assert.match(sheet, /\}, \[alarm, visible, propAlarmType\]\);/);
  assert.doesNotMatch(sheet, /\}, \[alarm, visible, propAlarmType, verseChoices/);
  // New choices only refresh the chosen passage's text.
  assert.match(sheet, /setVerse\(\(current\) => \{[\s\S]*?\}\);\n  \}, \[verseChoices\]\);/);
});
