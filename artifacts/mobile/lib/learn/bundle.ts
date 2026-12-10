/**
 * Content bundle validation and the choice between bundles (BW-G2-08), from the content schema
 * contract's "Error and offline behaviour":
 *
 * - The device downloads one bundle per unit and caches it; learning works fully offline from the
 *   cache (and, before the first download, from the bundle shipped with the app).
 * - A bundle that fails validation is rejected and the previous one is kept. The client reports a
 *   `content_invalid` diagnostic with no content text.
 * - A bundle with an unknown `schemaVersion` major number is ignored.
 *
 * Pure functions: the tests run them in Node. features/learn/contentStore.ts wires storage and the
 * network.
 */
import type { ContentBundle } from "../contracts/content-schema.ts";
import {
  CONTENT_SCHEMA_VERSION,
  DISPLAY_NOTE_KINDS,
  NORMALIZATION_STEPS,
  NOTE_AUDIENCES,
  REVIEW_STATUSES,
} from "../contracts/content-schema.ts";
import {
  BIBLE_EDITION_ID_PATTERN,
  CONTENT_VERSION_REF_PATTERN,
  DEFAULT_LOCALE_ID,
  LOCALE_ID_PATTERN,
  PASSAGE_PATH_PATTERN,
  SLUG_PATTERN,
  UNIT_PATH_PATTERN,
  UNIT_SLUG_PATTERN,
  USFM_BOOKS,
  contentVersionRef,
  passagePath,
  passageSlug,
  unitPath,
} from "../contracts/ids.ts";
import { normalizeText } from "./normalize.ts";

const normalize = (text: string) => normalizeText(text, NORMALIZATION_STEPS);

/** The major number of a schema version ("1.0.0" -> 1), or null when it isn't one. */
export function schemaMajor(version: unknown): number | null {
  if (typeof version !== "string") return null;
  const m = /^(\d+)\.\d+\.\d+$/.exec(version);
  return m ? Number(m[1]) : null;
}

/** True when this app can read bundles of that schema version (same major). */
export function isSupportedSchema(version: unknown): boolean {
  return schemaMajor(version) === schemaMajor(CONTENT_SCHEMA_VERSION);
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Structural and content checks for a bundle, the same as the contract test's reference validator.
 * Returns a list of problems (empty when valid). Problems name fields and keys only, never content
 * text, so they can go into a diagnostic. Never throws, whatever the input.
 */
export function validateBundle(input: unknown): string[] {
  const problems: string[] = [];
  const check = (ok: unknown, msg: string) => {
    if (!ok) problems.push(msg);
  };
  try {
    if (!isObject(input)) return ["bundle: not an object"];
    const b = input as unknown as ContentBundle;
    check(isSupportedSchema(b.schemaVersion), "schemaVersion");
    if (!isObject(b.pathway) || !isObject(b.unit) || !Array.isArray(b.editions) || !Array.isArray(b.verses)
        || !Array.isArray(b.passages) || !Array.isArray(b.scoring)) {
      return [...problems, "bundle: missing pathway, unit, editions, verses, passages or scoring"];
    }

    const localized = (value: unknown, where: string) => {
      if (!isObject(value)) {
        problems.push(`${where}: localized object`);
        return;
      }
      check(value[DEFAULT_LOCALE_ID] !== undefined, `${where}: has default locale`);
      for (const key of Object.keys(value)) check(LOCALE_ID_PATTERN.test(key), `${where}: locale key`);
    };
    const editionIds = new Set<string>(b.editions.map((e) => e.id));
    const perEdition = (value: unknown, where: string) => {
      if (!isObject(value)) {
        problems.push(`${where}: per-edition object`);
        return;
      }
      for (const key of Object.keys(value)) check(editionIds.has(key), `${where}: unknown edition`);
    };

    check(SLUG_PATTERN.test(b.pathway.slug), "pathway.slug");
    check(REVIEW_STATUSES.includes(b.pathway.reviewStatus), "pathway.reviewStatus");
    localized(b.pathway.title, "pathway.title");

    const u = b.unit;
    check(UNIT_SLUG_PATTERN.test(u.slug), "unit.slug");
    check(u.pathway === b.pathway.slug, "unit.pathway");
    check(u.path === unitPath(u.pathway, u.slug) && UNIT_PATH_PATTERN.test(u.path), "unit.path");
    check(Number.isInteger(u.contentVersion) && u.contentVersion >= 1, "unit.contentVersion");
    check(u.contentVersionRef === contentVersionRef(u.path, u.contentVersion), "unit.contentVersionRef");
    check(CONTENT_VERSION_REF_PATTERN.test(u.contentVersionRef), "unit.contentVersionRef pattern");
    check(REVIEW_STATUSES.includes(u.reviewStatus), "unit.reviewStatus");
    localized(u.title, "unit.title");
    check(Array.isArray(u.passages) && JSON.stringify(u.passages) === JSON.stringify(b.passages.map((p) => p.slug)),
      "unit.passages order");

    for (const e of b.editions) {
      check(BIBLE_EDITION_ID_PATTERN.test(e.id), "edition.id");
      check(LOCALE_ID_PATTERN.test(e.locale), "edition.locale");
      check(e.source?.format === "usfm" && /^\d{4}-\d{2}-\d{2}$/.test(e.source?.retrievedOn ?? ""), "edition.source");
    }
    const verseKeys = new Set<string>();
    for (const v of b.verses) {
      const key = `${v.edition} ${v.book} ${v.chapter}:${v.verse}`;
      check(!verseKeys.has(key), `verse ${key}: duplicate`);
      verseKeys.add(key);
      check(editionIds.has(v.edition), `verse ${key}: edition`);
      check((USFM_BOOKS as readonly string[]).includes(v.book), `verse ${key}: book`);
      check(typeof v.text === "string" && v.text.length > 0 && v.text === v.text.trim(), `verse ${key}: text`);
    }
    const textOf = (p: ContentBundle["passages"][number], edition: string) => {
      const { book, chapter, verse } = p.ref;
      const endChapter = p.ref.endChapter ?? chapter;
      const endVerse = p.ref.endVerse ?? verse;
      return b.verses
        .filter((v) => v.edition === edition && v.book === book)
        .filter((v) => (v.chapter > chapter || (v.chapter === chapter && v.verse >= verse))
          && (v.chapter < endChapter || (v.chapter === endChapter && v.verse <= endVerse)))
        .sort((x, y) => x.chapter - y.chapter || x.verse - y.verse)
        .map((v) => v.text)
        .join(" ");
    };

    b.passages.forEach((p, i) => {
      const where = `passage ${p.slug}`;
      check(p.position === i + 1, `${where}: position`);
      check(p.slug === passageSlug(p.ref), `${where}: slug derived from ref`);
      check(p.path === passagePath(u.pathway, u.slug, p.slug) && PASSAGE_PATH_PATTERN.test(p.path), `${where}: path`);
      check([1, 2, 3, 4, 5].includes(p.difficulty), `${where}: difficulty`);
      perEdition(p.chunks, `${where}.chunks`);
      perEdition(p.nearMisses, `${where}.nearMisses`);
      perEdition(p.display, `${where}.display`);
      localized(p.explanations, `${where}.explanations`);
      if (p.context !== null) localized(p.context, `${where}.context`);
      check(p.confession?.kind === "paraphrase", `${where}: confession labeled paraphrase`);
      localized(p.confession?.text, `${where}.confession`);
      for (const n of p.notes ?? []) check((NOTE_AUDIENCES as readonly string[]).includes(n.audience), `${where}: note audience`);
      for (const edition of editionIds) {
        const text = textOf(p, edition);
        check(text.length > 0, `${where}: verse text for ${edition}`);
        const chunks = p.chunks?.[edition];
        check(Array.isArray(chunks) && normalize(chunks.join(" ")) === normalize(text), `${where}: chunks rebuild the text (${edition})`);
        for (const d of p.display?.[edition] ?? []) check((DISPLAY_NOTE_KINDS as readonly string[]).includes(d.kind), `${where}: display kind`);
        for (const nm of p.nearMisses?.[edition] ?? []) check(normalize(text).includes(nm.expected), `${where}: near-miss is in the text`);
      }
      const editionLocales = new Set<string>(b.editions.map((e) => e.locale));
      for (const [locale, list] of Object.entries(p.explanations ?? {})) {
        if (!editionLocales.has(locale)) continue;
        const texts = b.editions.filter((e) => e.locale === locale).map((e) => normalize(textOf(p, e.id)));
        for (const ex of list) check(texts.some((t) => t.includes(normalize(ex.term))), `${where}: explained term is in the text`);
      }
    });

    for (const s of b.scoring) {
      check(editionIds.has(s.edition), "scoring.edition");
      check(JSON.stringify(s.normalization) === JSON.stringify([...NORMALIZATION_STEPS]), "scoring.normalization order");
      for (const eq of s.equivalences ?? []) {
        check(eq.forms.length >= 2, "scoring.equivalence has two forms");
        for (const f of eq.forms) check(f === normalize(f), "scoring.equivalence form is normalized");
      }
    }
    for (const e of editionIds) check(b.scoring.some((s) => s.edition === e), `scoring rules for ${e}`);
  } catch {
    problems.push("bundle: malformed");
  }
  return problems;
}

/**
 * A content diagnostic: ids, versions and counts only, never content text (rule 7). Sent as the
 * `content_bundle_rejected` event (events contract 1.3.0; lib/learn/contentEvents.ts).
 */
export interface ContentDiagnostic {
  kind: "content_invalid" | "content_schema_unsupported";
  /** `schema`: unknown major version; `validation`: failed checks; `unit_mismatch`: another unit's bundle. */
  reason: "schema" | "validation" | "unit_mismatch";
  unitPath: string | null;
  contentVersion: number | null;
  /** The bundle's first edition id, when it has one. */
  edition: string | null;
  /** The first failing passage's path, or null when the problem isn't in a passage. */
  passagePath: string | null;
  problemCount: number;
  /** The first few problem labels (field names, not content). */
  problems: string[];
}

export interface BundleChoice {
  /** The bundle to show now (null only when there was none and the fetched one was rejected). */
  bundle: ContentBundle | null;
  /** True when `bundle` is new and should be written to the cache. */
  store: boolean;
  diagnostic: ContentDiagnostic | null;
}

function unitInfo(input: unknown): { unitPath: string | null; contentVersion: number | null; edition: string | null } {
  const unit = isObject(input) && isObject(input.unit) ? input.unit : null;
  const editions = isObject(input) && Array.isArray(input.editions) ? input.editions : [];
  const first: unknown = editions[0];
  return {
    unitPath: unit && typeof unit.path === "string" ? unit.path : null,
    contentVersion: unit && typeof unit.contentVersion === "number" ? unit.contentVersion : null,
    edition: isObject(first) && typeof first.id === "string" ? first.id : null,
  };
}

/** The path of the first passage named in the problems ("passage jhn-3-16: …"), if any. */
function failingPassagePath(problems: readonly string[], unitPath: string | null): string | null {
  for (const p of problems) {
    const m = /^passage ([a-z0-9-]+)[:.]/.exec(p);
    if (m) return unitPath ? `${unitPath}/${m[1]}` : null;
  }
  return null;
}

/**
 * Chooses between the bundle in use (cached, or shipped with the app; null for a unit the app
 * doesn't know yet) and one just fetched. A valid fetched bundle of the same unit wins, whatever
 * its version: the server decides which version a user may see (published, or a draft under
 * content preview). An unsupported or invalid one is ignored and the current bundle stays.
 */
export function chooseBundle(current: ContentBundle | null, fetched: unknown): BundleChoice {
  if (fetched === null || fetched === undefined) return { bundle: current, store: false, diagnostic: null };
  const info = unitInfo(fetched);
  if (isObject(fetched) && !isSupportedSchema(fetched.schemaVersion)) {
    return {
      bundle: current,
      store: false,
      diagnostic: { kind: "content_schema_unsupported", reason: "schema", ...info, passagePath: null, problemCount: 1, problems: ["schemaVersion"] },
    };
  }
  const problems = validateBundle(fetched);
  const mismatch = problems.length === 0 && current !== null && info.unitPath !== current.unit.path;
  if (mismatch) problems.push("unit.path does not match the requested unit");
  if (problems.length > 0) {
    return {
      bundle: current,
      store: false,
      diagnostic: {
        kind: "content_invalid",
        reason: mismatch ? "unit_mismatch" : "validation",
        ...info,
        passagePath: failingPassagePath(problems, info.unitPath),
        problemCount: problems.length,
        problems: problems.slice(0, 5),
      },
    };
  }
  const bundle = fetched as ContentBundle;
  const same = current !== null && JSON.stringify(bundle) === JSON.stringify(current);
  return { bundle: same ? current : bundle, store: !same, diagnostic: null };
}

/**
 * Picks the newest visible version per unit from content_unit_versions rows (highest `version`).
 * Row order doesn't matter.
 */
export function latestPerUnit<T extends { pathway_slug: string; unit_slug: string; version: number }>(rows: readonly T[]): T[] {
  const best = new Map<string, T>();
  for (const row of rows) {
    const key = `${row.pathway_slug}/${row.unit_slug}`;
    const seen = best.get(key);
    if (!seen || row.version > seen.version) best.set(key, row);
  }
  return [...best.values()].sort((a, b) => `${a.pathway_slug}/${a.unit_slug}`.localeCompare(`${b.pathway_slug}/${b.unit_slug}`));
}
