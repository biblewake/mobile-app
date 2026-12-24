// Whose practice this is (reward settlement contract, "Whose practice it is"). Remembers the last user
// this phone had a session for, so practice after an expired session is still theirs. Only signing
// out on purpose, or someone else signing in, changes that. Pure: storage and session are injected.

export interface PersonOptions {
  storage: { load(): Promise<string | null>; save(userId: string): Promise<void>; clear(): Promise<void> };
  /** The user of the session on this phone. Only asked when nobody is remembered yet. */
  session(): Promise<string | null>;
  onChange(userId: string | null): void;
  /** Finishing an activity never waits longer than this for the session. */
  waitMs?: number;
}

export function createPersonKeeper({ storage, session, onChange, waitMs = 2_000 }: PersonOptions) {
  let person: string | null = null;
  /** A session was seen or ended since launch: that beats what storage says. */
  let decided = false;
  let loading: Promise<void> | null = null;
  let writes: Promise<void> = Promise.resolve();

  const become = (userId: string | null) => {
    decided = true;
    if (userId === person) return;
    person = userId;
    onChange(userId);
  };
  const write = (action: () => Promise<void>) => (writes = writes.then(action).catch(() => {}));

  /** What storage remembers. Never throws. */
  function ready(): Promise<void> {
    loading ??= storage.load().catch(() => null).then((userId) => {
      if (decided || !userId) return;
      person = userId;
      onChange(userId);
    });
    return loading;
  }

  return {
    ready,
    /** A session is open for this user. Takes effect at once. */
    seen(userId: string): Promise<void> {
      const known = userId === person;
      become(userId);
      return known ? writes : write(() => storage.save(userId));
    },
    /** They signed out on purpose, or their account is gone. */
    forget(): Promise<void> {
      become(null);
      return write(() => storage.clear());
    },
    /** Who is practising now; null when nobody ever signed in, or the last person signed out. */
    async current(): Promise<string | null> {
      await ready();
      if (person || decided) return person;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const userId = await Promise.race([
        session().catch(() => null),
        new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), waitMs); }),
      ]).finally(() => clearTimeout(timer));
      if (userId && !decided) void this.seen(userId);
      return person;
    },
  };
}
