/**
 * Alarms that are set on this phone but that the account doesn't have yet, because saving there
 * failed. They ring, so they stay in the list, and every load tries to save them again. What is
 * armed is what is listed.
 */
interface Storage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}
interface Saved {
  id: string;
}

const key = (userId: string) => `@bible_wake_unsaved_alarms_v1:${userId}`;

/** Never throws: an unreadable store must not hide the account's alarms. */
export async function readUnsaved<T extends Saved>(storage: Storage, userId: string): Promise<T[]> {
  try {
    const value: unknown = JSON.parse((await storage.getItem(key(userId))) ?? "[]");
    return Array.isArray(value) ? value.filter((a) => typeof a?.id === "string") : [];
  } catch {
    return [];
  }
}

export async function writeUnsaved(storage: Storage, userId: string, alarms: readonly Saved[]): Promise<void> {
  try {
    if (alarms.length) await storage.setItem(key(userId), JSON.stringify(alarms));
    else await storage.removeItem(key(userId));
  } catch (error) {
    console.warn("[BibleWake] Could not keep an unsaved alarm:", error);
  }
}

/** The list with the unsaved alarms it doesn't have. For a load that failed. */
export function withUnsaved<T extends Saved>(list: readonly T[], unsaved: readonly T[]): T[] {
  return [...list, ...unsaved.filter((u) => !list.some((a) => a.id === u.id))];
}

/**
 * Saves them to the account and joins them with what it returned. Where both have an alarm, the
 * phone's is the later one: the save arrived but its answer didn't, and it may have been edited since.
 */
export async function saveUnsaved<T extends Saved>(
  storage: Storage,
  userId: string,
  fromAccount: readonly T[],
  { deleted, save }: { deleted: ReadonlySet<string>; save(alarm: T): Promise<boolean> },
): Promise<{ alarms: T[]; waiting: Set<string> }> {
  const all = await readUnsaved<T>(storage, userId);
  if (!all.length) return { alarms: [...fromAccount], waiting: new Set() };
  const unsaved = all.filter((a) => !deleted.has(a.id));
  const waiting: T[] = [];
  for (const alarm of unsaved) if (!(await save(alarm).catch(() => false))) waiting.push(alarm);
  await writeUnsaved(storage, userId, waiting);
  return {
    alarms: withUnsaved(fromAccount.map((a) => unsaved.find((u) => u.id === a.id) ?? a), unsaved),
    waiting: new Set(waiting.map((a) => a.id)),
  };
}
