/**
 * The content the Learn tab shows (BW-G2-07). Release 1 ships the reviewed
 * Unit 1 bundle with the app, so the path works offline from the first open.
 * When BW-G2-08 loads content from the content tables, it replaces these
 * functions and the screens stay the same.
 */
import { useTranslation } from "react-i18next";

import type { ContentBundle, Passage } from "@/lib/contracts/content-schema";
import type { PassageRef } from "@/lib/contracts/ids";
import { passageRefMessage } from "@/lib/learn/path";
import unit01 from "@/fixtures/content/unit-01-gods-love.json";

/** The edition shown in Release 1 (D-008). */
export const RELEASE_EDITION = "engwebp";

const BUNDLES: readonly ContentBundle[] = [unit01 as unknown as ContentBundle];

/** The unit the Learn tab opens on: the first one, until progress across units exists. */
export function currentBundle(): ContentBundle {
  return BUNDLES[0];
}

export function findBundle(pathway: string, unit: string): ContentBundle | undefined {
  return BUNDLES.find((b) => b.pathway.slug === pathway && b.unit.slug === unit);
}

/** Passages in teaching order. */
export function orderedPassages(bundle: ContentBundle): Passage[] {
  const bySlug = new Map(bundle.passages.map((p) => [p.slug, p]));
  return bundle.unit.passages.map((slug) => bySlug.get(slug)).filter((p): p is Passage => p !== undefined);
}

/** The passage's verse text in the release edition, verses joined in order. Live text, never an image. */
export function passageText(bundle: ContentBundle, passage: Passage, edition = RELEASE_EDITION): string {
  const { book, chapter, verse } = passage.ref;
  const endChapter = passage.ref.endChapter ?? chapter;
  const endVerse = passage.ref.endVerse ?? verse;
  return bundle.verses
    .filter(
      (v) =>
        v.edition === edition &&
        v.book === book &&
        (v.chapter > chapter || (v.chapter === chapter && v.verse >= verse)) &&
        (v.chapter < endChapter || (v.chapter === endChapter && v.verse <= endVerse)),
    )
    .sort((a, b) => a.chapter - b.chapter || a.verse - b.verse)
    .map((v) => v.text)
    .join(" ");
}

/** "John 3:16", "Lamentations 3:22–23": the reference in the user's language. */
export function usePassageRef() {
  const { t } = useTranslation();
  return (ref: PassageRef) => {
    const book = t(`bible.books.${ref.book}` as "bible.books.JHN");
    const { key, values } = passageRefMessage(ref, book);
    return t(key, values);
  };
}

/** A localized content string, falling back to English (content is stored per locale, D-009). */
export function localized(value: Readonly<Record<string, string>>, language: string): string {
  return value[language] ?? value[language.split("-")[0]] ?? value.en ?? "";
}
