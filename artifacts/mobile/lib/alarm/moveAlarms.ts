/**
 * Alarms made without an account move to the account at sign-in, so everything armed on the phone is
 * in the list and can be changed or deleted.
 *
 * Two places can hold them:
 * - on the phone only (no session): they keep their id, so the armed alarm simply goes on
 * - in an anonymous session: signing in is a different user, and the ids belong to the old one, so
 *   each alarm gets a new id, is armed under it, and only then is the old one cancelled
 *
 * Alarms never move from one real account to another.
 */
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export interface Storage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export const MOVE_KEYS = {
  /** Alarms on the phone only (AlarmContext). */
  local: "@bible_wake_alarms",
  /** The signed-in user's alarms, with their owner (AlarmContext, lib/alarm/recoveryCache.ts). */
  cache: "@bible_wake_alarms_cache",
  /** Set by older versions, which copied the local alarms once and left them in place. */
  copiedBefore: "@bible_wake_supabase_migration_v1",
  /** The anonymous user of this phone, while there is one. */
  anonymous: "@bible_wake_anonymous_user_v1",
  /** Alarms taken from an anonymous session, until the account has them. */
  carried: "@bible_wake_alarms_to_move_v1",
} as const;
const KEY = MOVE_KEYS;

interface Saved {
  id: string;
}

async function readJson(storage: Storage, key: string): Promise<unknown> {
  try {
    return JSON.parse((await storage.getItem(key)) ?? "null");
  } catch {
    return null;
  }
}
const alarmsIn = <T extends Saved>(value: unknown): T[] => (Array.isArray(value) ? value.filter((a) => typeof a?.id === "string") : []);

/**
 * Call first when a user signs in: the cache is about to be replaced by the new user's alarms.
 * Remembers an anonymous user, or takes that user's alarms along when someone else signs in.
 */
export async function noteUser(storage: Storage, user: { id: string; anonymous: boolean }): Promise<void> {
  const before = await storage.getItem(KEY.anonymous);
  if (before && before !== user.id) {
    const cache = (await readJson(storage, KEY.cache)) as { owner?: unknown; alarms?: unknown } | null;
    const alarms = cache?.owner === before ? alarmsIn(cache.alarms) : [];
    if (alarms.length) await storage.setItem(KEY.carried, JSON.stringify({ to: user.id, alarms }));
  }
  // An anonymous user who adds an email keeps the same id and simply stops being anonymous.
  if (user.anonymous) await storage.setItem(KEY.anonymous, user.id);
  else if (before) await storage.removeItem(KEY.anonymous);
}

/** Whether this user is still only a guest here. False when unknown, or once a login was linked. */
export async function isAnonymousUser(storage: Storage, userId: string | null): Promise<boolean> {
  return !!userId && (await storage.getItem(KEY.anonymous).catch(() => null)) === userId;
}

/** Signing out on purpose ends the anonymous session: whoever signs in next is someone else. */
export async function forgetAnonymous(storage: Storage): Promise<void> {
  await storage.removeItem(KEY.anonymous);
  await storage.removeItem(KEY.carried);
}

export interface Move<T extends Saved> {
  alarm: T;
  id: string;
  /** The id it is armed under now, when that has to change. */
  oldId: string | null;
}

export interface MoveSteps<T extends Saved> {
  /** The same id every time for the same alarm and account, so a repeated move adds nothing. */
  newId(oldId: string): string;
  /** Adds the rows, leaving any that already exist. Throws when it can't. */
  insert(moves: readonly Move<T>[]): Promise<void>;
  arm(alarm: T): Promise<void>;
  cancel(id: string): Promise<void>;
}

/** Moves what there is. True when alarms were added. On failure everything stays for the next try. */
export async function moveAlarms<T extends Saved>(storage: Storage, userId: string, steps: MoveSteps<T>): Promise<boolean> {
  const local = alarmsIn<T>(await readJson(storage, KEY.local));
  const copiedBefore = !!(await storage.getItem(KEY.copiedBefore));
  const stash = (await readJson(storage, KEY.carried)) as { to?: unknown; alarms?: unknown } | null;
  const carried = stash?.to === userId ? alarmsIn<T>(stash.alarms) : [];

  // Older versions left what they had copied behind, under ids that aren't UUIDs. Not twice.
  const stays = copiedBefore ? local.filter((a) => !UUID.test(a.id)) : [];
  const moves: Move<T>[] = [
    ...local.filter((a) => !stays.includes(a)).map((alarm) =>
      UUID.test(alarm.id) ? { alarm, id: alarm.id.toLowerCase(), oldId: null } : { alarm, id: steps.newId(alarm.id), oldId: alarm.id }),
    ...carried.map((alarm) => ({ alarm, id: steps.newId(alarm.id), oldId: alarm.id })),
  ];
  if (moves.length) await steps.insert(moves);

  for (const { alarm, id, oldId } of moves) {
    if (!oldId) continue;
    try {
      // The new one first: for a moment there are two, never none.
      await steps.arm({ ...alarm, id });
      await steps.cancel(oldId);
    } catch (error) {
      // Not armed under the new id: Alarms shows that, and the old one is left to wake them.
      console.warn("[alarm] could not re-arm a moved alarm", error);
    }
  }
  if (local.length !== stays.length) await storage.setItem(KEY.local, JSON.stringify(stays));
  if (stash) await storage.removeItem(KEY.carried);
  await storage.setItem(KEY.copiedBefore, "1");
  return moves.length > 0;
}

// ── Telling the list ─────────────────────────────────────────────────────────

const listeners = new Set<() => void>();
/** The account's alarms may have been read before the move finished: read them again. */
export function announceMoved(): void {
  listeners.forEach((listener) => listener());
}
export function onAlarmsMoved(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
