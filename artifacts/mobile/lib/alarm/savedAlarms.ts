/**
 * Two rules for saved alarms (context/AlarmContext), kept apart so node --test covers them.
 *
 * Deleting: an alarm the user deleted stays deleted. Its id is remembered on the phone until the
 * account has dropped it too, so a delete made offline can't come back with the next load and ring.
 *
 * Ids: AlarmKit takes only UUIDs. An alarm saved on an iPhone under another kind of id could never
 * be scheduled, so it gets a new one when it is read.
 */
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

interface Storage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const key = (userId: string) => `@bible_wake_deleted_alarms_v1:${userId}`;

export async function deletedAlarms(storage: Storage, userId: string): Promise<string[]> {
  try {
    const value: unknown = JSON.parse((await storage.getItem(key(userId))) ?? "[]");
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Best effort: a phone that can't store this still deletes, and only an offline delete could return. */
export async function setDeleted(storage: Storage, userId: string, id: string, deleted: boolean): Promise<void> {
  try {
    const ids = new Set(await deletedAlarms(storage, userId));
    if (deleted) ids.add(id);
    else ids.delete(id);
    if (ids.size) await storage.setItem(key(userId), JSON.stringify([...ids]));
    else await storage.removeItem(key(userId));
  } catch {
    // See above.
  }
}

/**
 * Finishes earlier deletes after a load. An alarm is hidden only once the phone has let go of it
 * (the app may have closed between the two steps); one it still holds is shown again.
 */
export async function finishDeletes(
  storage: Storage,
  userId: string,
  steps: { cancel(id: string): Promise<void>; drop(id: string): Promise<boolean> },
): Promise<{ gone: Set<string>; held: Set<string> }> {
  const gone = new Set<string>();
  const held = new Set<string>();
  for (const id of await deletedAlarms(storage, userId)) {
    try {
      await steps.cancel(id);
      gone.add(id);
    } catch {
      held.add(id);
      await setDeleted(storage, userId, id, false);
      continue;
    }
    if (await steps.drop(id).catch(() => false)) await setDeleted(storage, userId, id, false);
  }
  return { gone, held };
}

export function withUsableId<T extends { id: string }>(platform: string, alarm: T, newId: () => string): T {
  return platform === "ios" && !UUID.test(alarm.id) ? { ...alarm, id: newId() } : alarm;
}
