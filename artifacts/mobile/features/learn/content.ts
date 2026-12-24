/**
 * The content the Learn tab and the lesson, review and confession flows read (BW-G2-08).
 *
 * Bundles come from the content store (features/learn/contentStore.ts): the reviewed Unit 1
 * bundle shipped with the app, replaced by the cached or freshly downloaded version from the
 * content tables when one validates. Learning works offline from the first open.
 *
 * `currentBundle()` and `findBundle()` read the store as it is now; components that should
 * update when a download lands use `useCurrentBundle()` / `useBundle()`, which also start the
 * first load.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import type { ContentBundle, Passage } from "@/lib/contracts/content-schema";
import type { PassageRef } from "@/lib/contracts/ids";
import { passageRefMessage } from "@/lib/learn/path";

import { contentStore } from "./contentStore";

/** The edition shown in Release 1 (D-008). */
export const RELEASE_EDITION = "engwebp";

/** The unit the Learn tab opens on: the first one, until progress across units exists. */
export function currentBundle(): ContentBundle {
  return contentStore.list()[0];
}

export function findBundle(pathway: string, unit: string): ContentBundle | undefined {
  return contentStore.get(`${pathway}/${unit}`);
}

/** Re-renders when the store changes, and starts the first load (cache, then download). */
function useContentVersion(): number {
  useEffect(() => {
    void contentStore.ensureLoaded();
  }, []);
  return useSyncExternalStore(contentStore.subscribe, contentStore.version, contentStore.version);
}

/** `currentBundle()`, kept current as content loads. */
export function useCurrentBundle(): ContentBundle {
  useContentVersion();
  return currentBundle();
}

/** Every unit on the device, in pathway then unit order, kept current as content loads. */
export function useBundles(): readonly ContentBundle[] {
  const version = useContentVersion();
  // `version` is the store's change counter: a new value means new bundles.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => contentStore.list(), [version]);
}

/** `findBundle()`, kept current as content loads. */
export function useBundle(pathway: string, unit: string): ContentBundle | undefined {
  useContentVersion();
  return findBundle(pathway, unit);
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
