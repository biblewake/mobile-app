/**
 * Alarm verses for the app (QA-05): the seeded WEB passages from the content store, with
 * references formatted in the user's language. The rules are in lib/learn/alarmVerses.ts.
 *
 * Used by the alarm editor (the picker) and by AlarmContext, which resolves every loaded alarm to
 * its WEB passage, so native scheduling, the notification and the ringing screen only ever see
 * seeded text (rule 1, D-008).
 */
import { useEffect, useMemo, useSyncExternalStore } from "react";

import i18n from "@/lib/i18n";
import type { PassageRef } from "@/lib/contracts/ids";
import type { AlarmScripture } from "@/lib/contracts/reward-settlement";
import { alarmVerseChoices, recitedPassage, resolveAlarmVerse, type AlarmVerseChoice } from "@/lib/learn/alarmVerses";
import { passageRefMessage } from "@/lib/learn/path";

import { RELEASE_EDITION } from "./content";
import { contentStore } from "./contentStore";

/** "John 3:16", "Lamentations 3:22–23", in the app's language. */
export function formatPassageRef(ref: PassageRef): string {
  const book = i18n.t(`bible.books.${ref.book}` as "bible.books.JHN");
  const { key, values } = passageRefMessage(ref, book);
  return i18n.t(key, values);
}

/** The edition label shown beside every alarm verse ("WEB"). */
export function alarmVerseEditionLabel(): string {
  return i18n.t(`bible.editionShort.${RELEASE_EDITION}` as "bible.editionShort.engwebp");
}

/** Every passage an alarm can use, from the bundles on the device (shipped, cached or downloaded). */
export function currentAlarmVerseChoices(): AlarmVerseChoice[] {
  return alarmVerseChoices(contentStore.list(), RELEASE_EDITION);
}

/**
 * `currentAlarmVerseChoices()`, kept current: re-reads when the content store changes (a cached or
 * downloaded bundle replaces the shipped one, or a new unit arrives), and starts the store's first
 * load. For the alarm editor's picker.
 */
export function useAlarmVerseChoices(): AlarmVerseChoice[] {
  useEffect(() => {
    void contentStore.ensureLoaded();
  }, []);
  const version = useSyncExternalStore(contentStore.subscribe, contentStore.version, contentStore.version);
  // `version` is the store's change counter: a new value means new bundles.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => currentAlarmVerseChoices(), [version]);
}

/** The passage a recital settles with, from the content on this device. Never throws. */
export function alarmScripture(reference: string, text: string): AlarmScripture | null {
  try {
    return recitedPassage({ reference, text }, currentAlarmVerseChoices(), RELEASE_EDITION, formatPassageRef);
  } catch {
    return null;
  }
}

/**
 * The alarm with its verse replaced by the matching WEB passage (or the default one). Alarms
 * without content to resolve against keep what they have; there is always the shipped Unit 1.
 */
export function withWebVerse<T extends { verseRef: string; verseText: string }>(alarm: T): T {
  // Never throws: a failure here must not empty the saved alarms (AlarmContext's load catch).
  let resolved: ReturnType<typeof resolveAlarmVerse>;
  try {
    resolved = resolveAlarmVerse(alarm, currentAlarmVerseChoices(), formatPassageRef);
  } catch {
    return alarm;
  }
  if (!resolved) return alarm;
  if (resolved.verseRef === alarm.verseRef && resolved.verseText === alarm.verseText) return alarm;
  return { ...alarm, verseRef: resolved.verseRef, verseText: resolved.verseText };
}
