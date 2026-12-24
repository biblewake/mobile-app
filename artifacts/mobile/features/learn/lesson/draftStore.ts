/** The one paused lesson on this device (lib/learn/lessonDraft.ts). Losing it only costs a resume. */
import AsyncStorage from "@react-native-async-storage/async-storage";

import { parseDraft, type LessonDraft } from "@/lib/learn/lessonDraft";

const KEY = "bw.lessonDraft.v1";

// Writes run in order, so a late save can't bring back a draft that was just cleared.
let queue: Promise<unknown> = Promise.resolve();
const enqueue = (write: () => Promise<unknown>) => {
  queue = queue.then(write).catch(() => undefined);
};

export function saveLessonDraft(draft: LessonDraft) {
  enqueue(() => AsyncStorage.setItem(KEY, JSON.stringify(draft)));
}

export function clearLessonDraft() {
  enqueue(() => AsyncStorage.removeItem(KEY));
}

export async function loadLessonDraft(): Promise<LessonDraft | null> {
  await queue;
  try {
    return parseDraft(await AsyncStorage.getItem(KEY));
  } catch {
    return null;
  }
}
