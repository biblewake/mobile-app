import test from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createHash, randomUUID } from "node:crypto";
import {
  ALARM_OCCURRENCE_KINDS,
  ALARM_OCCURRENCE_NAMESPACE,
  ALARM_OCCURRENCE_TEST_VECTORS,
  BIBLE_EDITION_ID_PATTERN,
  CONTENT_VERSION_REF_PATTERN,
  DEFAULT_BIBLE_EDITION_ID,
  DEFAULT_LOCALE_ID,
  LOCALE_ID_PATTERN,
  PASSAGE_PATH_PATTERN,
  PASSAGE_SLUG_PATTERN,
  SCHEDULED_FOR_UTC_PATTERN,
  SLUG_MAX_LENGTH,
  SLUG_PATTERN,
  UNIT_PATH_PATTERN,
  UNIT_SLUG_PATTERN,
  USFM_BOOKS,
  UUID_PATTERN,
  UUID_V4_PATTERN,
  UUID_V5_PATTERN,
  alarmOccurrenceName,
  contentVersionRef,
  passagePath,
  passageRefKey,
  passageSlug,
  unitPath,
  unitSlug,
} from "./ids.ts";

/** RFC 9562 UUIDv5, the reference implementation native code must match. */
function uuidV5(namespace, name) {
  const ns = Buffer.from(namespace.replace(/-/g, ""), "hex");
  const hash = createHash("sha1").update(Buffer.concat([ns, Buffer.from(name, "utf8")])).digest();
  const bytes = hash.subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// The six Unit 1 passages (docs/content/rooted-in-the-word/unit-01-gods-love.md).
const UNIT_1 = [
  [{ book: "JHN", chapter: 3, verse: 16 }, "jhn-3-16", "JHN 3:16"],
  [{ book: "1JN", chapter: 4, verse: 19 }, "1jn-4-19", "1JN 4:19"],
  [{ book: "ROM", chapter: 5, verse: 8 }, "rom-5-8", "ROM 5:8"],
  [{ book: "JER", chapter: 31, verse: 3 }, "jer-31-3", "JER 31:3"],
  [{ book: "LAM", chapter: 3, verse: 22, endVerse: 23 }, "lam-3-22-23", "LAM 3:22-23"],
  [{ book: "ROM", chapter: 8, verse: 38, endVerse: 39 }, "rom-8-38-39", "ROM 8:38-39"],
];

test("the UUIDv5 reference implementation matches the RFC 9562 example", () => {
  // RFC 9562 appendix: DNS namespace, name "www.example.com".
  assert.equal(uuidV5("6ba7b810-9dad-11d1-80b4-00c04fd430c8", "www.example.com"), "2ed6657d-e927-568b-95e1-2665a8aea6a2");
});

test("alarm occurrence test vectors are uuidv5(namespace, '<alarmId>|<scheduledForUtc>')", () => {
  assert.match(ALARM_OCCURRENCE_NAMESPACE, UUID_PATTERN);
  for (const v of ALARM_OCCURRENCE_TEST_VECTORS) {
    assert.match(v.alarmId, UUID_V4_PATTERN);
    assert.match(v.scheduledForUtc, SCHEDULED_FOR_UTC_PATTERN);
    assert.match(v.occurrenceId, UUID_V5_PATTERN);
    assert.equal(uuidV5(ALARM_OCCURRENCE_NAMESPACE, alarmOccurrenceName(v.alarmId, v.scheduledForUtc)), v.occurrenceId);
  }
});

test("the same scheduled firing gets the same occurrence id on every device and code path", () => {
  const alarmId = "3f2b6c1e-8d4a-4f7b-9c2e-1a5d7e9f0b3c";
  const fromJs = uuidV5(ALARM_OCCURRENCE_NAMESPACE, alarmOccurrenceName(alarmId, "2026-12-08T06:30:00Z"));
  // An upper-case alarm id (e.g. Swift's UUID().uuidString) must not change the result.
  const fromSwift = uuidV5(ALARM_OCCURRENCE_NAMESPACE, alarmOccurrenceName(alarmId.toUpperCase(), "2026-12-08T06:30:00Z"));
  assert.equal(fromJs, fromSwift);
  // A different day is a different occurrence.
  assert.notEqual(fromJs, uuidV5(ALARM_OCCURRENCE_NAMESPACE, alarmOccurrenceName(alarmId, "2026-12-09T06:30:00Z")));
});

test("occurrence ids created offline on many devices stay unique", () => {
  const seen = new Set();
  for (let a = 0; a < 200; a += 1) {
    const alarmId = randomUUID();
    for (let day = 1; day <= 28; day += 1) {
      const at = `2027-02-${String(day).padStart(2, "0")}T06:30:00Z`;
      seen.add(uuidV5(ALARM_OCCURRENCE_NAMESPACE, alarmOccurrenceName(alarmId, at)));
    }
  }
  assert.equal(seen.size, 200 * 28);
});

test("scheduledForUtc is minute precision in UTC only", () => {
  for (const ok of ["2026-12-08T06:30:00Z", "2027-03-14T23:59:00Z"]) assert.match(ok, SCHEDULED_FOR_UTC_PATTERN);
  for (const bad of [
    "2026-12-08T06:30:15Z", // seconds
    "2026-12-08T06:30:00.000Z", // milliseconds
    "2026-12-08T06:30:00+01:00", // offset instead of UTC
    "2026-12-08 06:30:00Z",
    "2026-13-08T06:30:00Z",
  ]) {
    assert.doesNotMatch(bad, SCHEDULED_FOR_UTC_PATTERN, bad);
  }
});

test("only scheduled and test occurrence kinds exist", () => {
  assert.deepEqual([...ALARM_OCCURRENCE_KINDS], ["scheduled", "test"]);
});

test("random v4 ids match the v4 pattern but not the v5 pattern", () => {
  const id = randomUUID();
  assert.match(id, UUID_V4_PATTERN);
  assert.doesNotMatch(id, UUID_V5_PATTERN);
  assert.doesNotMatch(id.toUpperCase(), UUID_PATTERN, "ids are stored and compared lowercase");
});

test("USFM book list is the 66-book Protestant canon with unique codes", () => {
  assert.equal(USFM_BOOKS.length, 66);
  assert.equal(new Set(USFM_BOOKS).size, 66);
  for (const b of USFM_BOOKS) assert.match(b, /^[1-3A-Z][A-Z]{2}$/);
});

test("Unit 1 passages get the expected slugs and keys", () => {
  for (const [ref, slug, key] of UNIT_1) {
    assert.equal(passageSlug(ref), slug);
    assert.match(slug, PASSAGE_SLUG_PATTERN);
    assert.equal(passageRefKey(ref), key);
  }
  const slugs = UNIT_1.map(([ref]) => passageSlug(ref));
  assert.equal(new Set(slugs).size, slugs.length, "passage slugs are unique within a unit");
});

test("cross-chapter ranges and redundant end fields", () => {
  const range = { book: "GEN", chapter: 1, verse: 31, endChapter: 2, endVerse: 3 };
  assert.equal(passageSlug(range), "gen-1-31-2-3");
  assert.match(passageSlug(range), PASSAGE_SLUG_PATTERN);
  assert.equal(passageRefKey(range), "GEN 1:31-2:3");
  // An end equal to the start is the same single verse.
  assert.equal(passageSlug({ book: "JHN", chapter: 3, verse: 16, endChapter: 3, endVerse: 16 }), "jhn-3-16");
});

test("content paths compose from slugs", () => {
  assert.equal(unitSlug(1), "unit-01");
  assert.equal(unitSlug(12), "unit-12");
  assert.match(unitSlug(1), UNIT_SLUG_PATTERN);
  const unit = unitPath("rooted-in-the-word", unitSlug(1));
  assert.equal(unit, "rooted-in-the-word/unit-01");
  assert.match(unit, UNIT_PATH_PATTERN);
  const passage = passagePath("rooted-in-the-word", "unit-01", "jhn-3-16");
  assert.equal(passage, "rooted-in-the-word/unit-01/jhn-3-16");
  assert.match(passage, PASSAGE_PATH_PATTERN);
  assert.equal(contentVersionRef(unit, 1), "rooted-in-the-word/unit-01@1");
  assert.match(contentVersionRef(unit, 1), CONTENT_VERSION_REF_PATTERN);
  assert.doesNotMatch("rooted-in-the-word/unit-01@0", CONTENT_VERSION_REF_PATTERN);
});

test("slugs are lowercase ASCII, hyphen-separated and URL-safe", () => {
  assert.match("rooted-in-the-word", SLUG_PATTERN);
  for (const bad of ["Rooted-In-The-Word", "rooted_in_the_word", "-rooted", "rooted--word", "dios-amó", "a/b", ""]) {
    assert.doesNotMatch(bad, SLUG_PATTERN, bad);
  }
  assert.equal(SLUG_MAX_LENGTH, 64);
  assert.equal(encodeURIComponent("rooted-in-the-word"), "rooted-in-the-word");
});

test("edition and locale defaults follow D-008 and D-009", () => {
  assert.equal(DEFAULT_BIBLE_EDITION_ID, "engwebp");
  assert.match(DEFAULT_BIBLE_EDITION_ID, BIBLE_EDITION_ID_PATTERN);
  assert.equal(DEFAULT_LOCALE_ID, "en");
  for (const ok of ["en", "es", "pt-BR", "zh-Hant", "es-419"]) assert.match(ok, LOCALE_ID_PATTERN, ok);
  for (const bad of ["EN", "en_US", "english"]) assert.doesNotMatch(bad, LOCALE_ID_PATTERN, bad);
});
