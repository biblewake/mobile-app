type SessionResult = {
  data: { session: { access_token: string } | null };
  error: unknown;
};

interface GuestAuth {
  getSession(): Promise<SessionResult>;
  signInAnonymously(): Promise<SessionResult>;
}

/** One shared request for the first lesson and onboarding finish. Never cache a token. */
export function guestSessionManager(auth: GuestAuth) {
  let changingIdentity = false;
  let pending: Promise<boolean> | undefined;

  async function prepare(): Promise<boolean> {
    const { data, error } = await auth.getSession();
    // A failed session read is not evidence that the user is signed out.
    if (error) return false;
    if (data.session) return !!data.session.access_token;
    const result = await auth.signInAnonymously();
    return !result.error && !!result.data.session?.access_token;
  }

  function ensure() {
    if (changingIdentity) return Promise.resolve(false);
    pending ??= prepare().catch(() => false).finally(() => { pending = undefined; });
    return pending;
  }

  // A recorder can join an existing request but must never initiate sign-in itself.
  // A slow network must leave typing available. Don't cancel or duplicate the real signup.
  async function waitForPending(ms = 5000) {
    if (!pending) return true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        pending,
        new Promise<false>((resolve) => { timer = setTimeout(() => resolve(false), ms); }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  // Supabase persists a guest session before its signup promise resolves. A late
  // response must never overwrite a provider session or undo a sign-out.
  async function changeIdentity(action: () => Promise<boolean>, ms = 5000) {
    if (changingIdentity) return false;
    changingIdentity = true;
    try {
      if (pending) {
        await waitForPending(ms);
        if (pending) return false;
      }
      return await action();
    } finally {
      changingIdentity = false;
    }
  }

  return { ensure, waitForPending, changeIdentity };
}
