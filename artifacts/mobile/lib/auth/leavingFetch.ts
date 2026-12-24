/**
 * Signing out on purpose always removes the session from this phone, online or offline.
 *
 * supabase-js asks the server first and keeps the session when it can't be reached (also with
 * `scope: "local"`), so the next start or refresh signs the person back in. It does remove the session
 * itself whenever the server says it is gone. So while someone signs out, this `fetch` (the library's
 * own `global.fetch` option) gives that answer at once, and tells the real server separately. The
 * session is only in memory by then: if the server can't be told, it is not kept to try later.
 *
 * Outside a sign-out it changes one thing: it does the retries of a session refresh itself, on the
 * library's schedule, because the library's own waiting (up to 13 seconds) can't be interrupted.
 */
type Fetch = typeof fetch;

const LOGOUT = "/auth/v1/logout";
const REFRESH = "/auth/v1/token?grant_type=refresh_token";
/** What the library treats as "server not reachable" (auth-js lib/fetch.ts). */
const UNREACHABLE = [502, 503, 504, 520, 521, 522, 523, 524, 530];
/** From here on the library doesn't retry a refresh again (its limit is 30 s, less its first wait). */
const GIVE_UP_MS = 29_900;

export interface LeavingOptions {
  /** How long to try to tell the server. Signing in again waits for this. */
  tellMs?: number;
  giveUpMs?: number;
}

export function createLeavingFetch(base: Fetch, { tellMs = 5_000, giveUpMs = GIVE_UP_MS }: LeavingOptions = {}) {
  let leaving = false;
  let interrupt = () => {};
  /** Resolves, with nothing, when someone signs out. */
  let interrupted: Promise<null>;
  const arm = () => {
    interrupted = new Promise((resolve) => { interrupt = () => resolve(null); });
  };
  arm();
  let stop = new AbortController();
  let telling: Promise<unknown>[] = [];

  /** Ends the session on the server, in the background. */
  const tell = (input: string, init: RequestInit | undefined) => {
    telling.push(base(input, { ...init, signal: stop.signal }).catch(() => {}));
  };
  /** A refresh was on its way: its answer holds the only token that can still end the session. */
  const tellAfter = (url: string, init: RequestInit | undefined, refresh: Promise<Response>) => {
    telling.push(refresh.then(async (response) => {
      const token = response.ok ? ((await response.json()) as { access_token?: string }).access_token : null;
      if (!token) return;
      const headers = new Headers(init?.headers);
      headers.set("Authorization", `Bearer ${token}`);
      await base(url.replace(REFRESH, `${LOGOUT}?scope=global`), { method: "POST", headers, signal: stop.signal });
    }).catch(() => {}));
  };
  const gone = () => new Response(JSON.stringify({ code: "refresh_token_not_found", message: "Signed out" }), {
    status: 400, headers: { "Content-Type": "application/json" },
  });

  async function refresh(url: string, init: RequestInit | undefined): Promise<Response> {
    const started = Date.now();
    const left = interrupted; // Kept: a refresh begun before a sign-out never outlives it.
    for (let attempt = 0; ; attempt += 1) {
      const request = base(url, init);
      const answer = await Promise.race([
        left,
        request.then((response) => ({ response, error: null }), (error: unknown) => ({ response: null, error })),
      ]);
      if (!answer) {
        tellAfter(url, init, request);
        return gone();
      }
      if (answer.response && !UNREACHABLE.includes(answer.response.status)) return answer.response;
      const remaining = giveUpMs - (Date.now() - started);
      if (remaining <= 0) {
        if (answer.response) return answer.response;
        throw answer.error;
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      const pause = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), Math.min(200 * 2 ** attempt, remaining)); });
      await Promise.race([left, pause]);
      clearTimeout(timer);
    }
  }

  const leavingFetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : "url" in input ? input.url : String(input);
    if (url.includes(REFRESH)) return refresh(url, init);
    if (leaving && url.includes(LOGOUT)) {
      tell(url, init);
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    return base(input, init);
  }) as Fetch;

  /**
   * Runs the library's sign-out. Resolves once the session is gone from this phone; `told` resolves
   * when the server has answered or can't be reached. Wait for `told` before anyone signs in again:
   * it ends every session of the account, a new one included.
   */
  async function leave(signOut: () => Promise<unknown>): Promise<{ told: Promise<void> }> {
    leaving = true;
    interrupt();
    try {
      await signOut();
    } finally {
      leaving = false;
      arm();
    }
    const [requests, controller] = [telling, stop];
    telling = [];
    stop = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<void>((resolve) => {
      timer = setTimeout(() => { controller.abort(); resolve(); }, tellMs);
    });
    return { told: Promise.race([Promise.all(requests).then(() => {}), late]).finally(() => clearTimeout(timer)) };
  }

  return { fetch: leavingFetch, leave };
}
