// The durable settlement queue (BW-G2-10; reward settlement contract, "Offline completion",
// "What the client shows before settlement" and "Queue on the device"). Pure: storage,
// transport and clock are injected, so lib/settlement tests run it under Node.
//
//   * A request is written to storage when the activity finishes, before any network call.
//   * It is keyed by activitySessionId, so the same activity can't be queued twice, and every
//     retry sends the original body; only clientSentAtUtc changes.
//   * It leaves the queue only on `settled` or a non-retryable rejection. `server_error` and
//     network failures retry with exponential backoff; `not_authenticated` waits for a sign-in.
//   * A settled response is delivered to listeners once per session (`firstDelivery`), so a
//     replay after a lost response never plays a reaction twice.
//   * Each request belongs to the person who did the activity. It is sent, shown and counted only
//     while the phone is theirs (setPerson). One made before anybody signed in has no owner, and
//     becomes the first person's who does.
//   * While a request waits, the app shows it as PendingSettlement: never a local guess.
import { RETRYABLE_ERROR_CODES } from "../../lib/contracts/reward-settlement.ts";
import type {
  ActivityType,
  PendingSettlement,
  RejectedResponse,
  SettledResponse,
  SettlementErrorCode,
  SettlementRequest,
  SettlementResponse,
} from "../../lib/contracts/reward-settlement.ts";
import { rpcFor, utcInstant } from "./requests.ts";

/** Where the queue lives between launches (AsyncStorage in the app). */
export interface QueueStorage {
  load(): Promise<string | null>;
  save(value: string): Promise<void>;
}

/** Sends one request. Resolves with the server's response; throws when it never got one (offline). */
export interface SettlementTransport {
  /** `owner` is the user it must be sent for. Check it against the session right before sending. */
  send(rpc: string, request: SettlementRequest, owner: string | null): Promise<SettlementResponse>;
}

export interface QueueEntry {
  /** The body as built when the activity finished; clientSentAtUtc is refreshed per attempt. */
  request: SettlementRequest;
  /** The user who did it. Null: nobody was signed in yet. Older versions stored no owner. */
  owner: string | null;
  queuedAtUtc: string;
  attempts: number;
  /** Epoch ms of the earliest next attempt. */
  nextAttemptAtMs: number;
  /** Set by a `not_authenticated` answer; cleared by a sign-in. */
  waitingForSignIn: boolean;
  lastError: SettlementErrorCode | "network" | null;
}

export type SettleOutcome =
  | { status: "settled"; response: SettledResponse; firstDelivery: boolean }
  | { status: "rejected"; response: RejectedResponse }
  | PendingSettlement;

export type QueueEvent =
  /** `activityType` is the settled request's (added for the companion's reaction, QA-12). */
  | { type: "settled"; response: SettledResponse; firstDelivery: boolean; activityType: ActivityType }
  | { type: "rejected"; response: RejectedResponse }
  | { type: "pending"; pending: PendingSettlement[] };

export interface QueueOptions {
  storage: QueueStorage;
  transport: SettlementTransport;
  /** Device clock, epoch ms. */
  now: () => number;
  /** 0..1, for backoff jitter. */
  random?: () => number;
  /** First retry delay. */
  baseDelayMs?: number;
  /** Longest retry delay. */
  maxDelayMs?: number;
}

export const QUEUE_STORAGE_VERSION = 1;
/** Remembered settled session ids, so a later replay is not delivered as new. */
export const DELIVERED_MEMORY = 500;

interface StoredQueue {
  version: number;
  entries: QueueEntry[];
  delivered: string[];
}

const isRejected = (r: SettlementResponse): r is RejectedResponse => r?.status === "rejected";
const isSettled = (r: SettlementResponse): r is SettledResponse => r?.status === "settled";

/** Exponential backoff with jitter: base * 2^(attempt-1), capped, scaled by 0.5..1. */
export function backoffMs(attempt: number, random: number, baseMs: number, maxMs: number): number {
  const exp = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt - 1));
  return Math.round(exp * (0.5 + random / 2));
}

export function createSettlementQueue(options: QueueOptions) {
  const { storage, transport, now } = options;
  const random = options.random ?? Math.random;
  const baseDelayMs = options.baseDelayMs ?? 2_000;
  const maxDelayMs = options.maxDelayMs ?? 15 * 60_000;

  let entries = new Map<string, QueueEntry>();
  let delivered: string[] = [];
  let loaded: Promise<void> | null = null;
  let ready = false;
  /** Whose phone it is now (features/settlement/person.ts). */
  let person: string | null = null;
  let flushing: Promise<void> | null = null;
  /** One attempt per session at a time, whether started by settle() or flush(). */
  const inFlight = new Map<string, Promise<SettleOutcome>>();
  /** Final outcomes of recent sessions, for a settle() that finds its entry already gone. */
  const finalOutcomes = new Map<string, SettleOutcome>();
  const listeners = new Set<(event: QueueEvent) => void>();

  const emit = (event: QueueEvent) => {
    for (const listener of listeners) {
      try {
        listener(event);
      } catch {
        // A listener's failure never affects the queue.
      }
    }
  };

  const pendingOf = (entry: QueueEntry): PendingSettlement => ({
    status: "pending",
    activitySessionId: entry.request.activitySessionId,
    activityType: entry.request.activityType as ActivityType,
    queuedAtUtc: entry.queuedAtUtc,
    attempts: entry.attempts,
  });

  /** The current person's entries, and those of nobody yet. Another person's are never shown or sent. */
  const isMine = (entry: QueueEntry) => entry.owner === null || entry.owner === person;
  const mine = (): QueueEntry[] => [...entries.values()].filter(isMine);

  /** What was done before anybody signed in becomes this person's. True when something changed. */
  const claim = (): boolean => {
    if (!person) return false;
    const free = [...entries.values()].filter((e) => e.owner === null);
    for (const entry of free) entry.owner = person;
    return free.length > 0;
  };

  const pending = (): PendingSettlement[] =>
    mine().sort((a, b) => a.queuedAtUtc.localeCompare(b.queuedAtUtc)).map(pendingOf);

  const persist = async () => {
    const stored: StoredQueue = { version: QUEUE_STORAGE_VERSION, entries: [...entries.values()], delivered };
    await storage.save(JSON.stringify(stored));
  };

  function load(): Promise<void> {
    loaded ??= (async () => {
      const raw = await storage.load();
      if (!raw) return;
      try {
        const stored = JSON.parse(raw) as StoredQueue;
        if (stored?.version !== QUEUE_STORAGE_VERSION || !Array.isArray(stored.entries)) return;
        entries = new Map(stored.entries.map((e) => [e.request.activitySessionId, { ...e, owner: typeof e.owner === "string" ? e.owner : null }]));
        delivered = Array.isArray(stored.delivered) ? stored.delivered.slice(-DELIVERED_MEMORY) : [];
      } catch {
        // Unreadable storage starts an empty queue rather than blocking every settlement.
      }
    })().then(async () => {
      ready = true;
      if (claim()) await persist().catch(() => {});
    }).catch((error) => {
      // The read itself failed: what is waiting is unknown, so the next call reads again.
      loaded = null;
      throw error;
    });
    return loaded;
  }

  /** Records a delivery; true the first time this session is delivered. */
  const markDelivered = (sessionId: string): boolean => {
    if (delivered.includes(sessionId)) return false;
    delivered = [...delivered, sessionId].slice(-DELIVERED_MEMORY);
    return true;
  };

  const rememberFinal = (sessionId: string, outcome: SettleOutcome) => {
    finalOutcomes.set(sessionId, outcome);
    if (finalOutcomes.size > 50) finalOutcomes.delete(finalOutcomes.keys().next().value as string);
  };

  /** Attempts a queued session once, sharing an attempt already in flight. */
  function run(sessionId: string): Promise<SettleOutcome> {
    const running = inFlight.get(sessionId);
    if (running) return running;
    const entry = entries.get(sessionId);
    if (!entry) {
      const final = finalOutcomes.get(sessionId);
      return final ? Promise.resolve(final) : Promise.reject(new Error(`settlement ${sessionId} is not queued`));
    }
    const promise = attempt(entry).finally(() => inFlight.delete(sessionId));
    inFlight.set(sessionId, promise);
    return promise;
  }

  /** One attempt for one entry. Returns the outcome; updates and persists the queue. */
  async function attempt(entry: QueueEntry): Promise<SettleOutcome> {
    if (!isMine(entry)) return pendingOf(entry);
    if (entry.owner === null && person) {
      // Written first: if the answer is lost, it is sent again for the same person, never the next one.
      entry.owner = person;
      await persist();
    }
    const sessionId = entry.request.activitySessionId;
    const request = { ...entry.request, clientSentAtUtc: utcInstant(now()) } as SettlementRequest;
    let response: SettlementResponse | null = null;
    try {
      response = await transport.send(rpcFor(request.activityType as ActivityType), request, entry.owner);
    } catch {
      response = null;
    }

    if (response && isSettled(response)) {
      entries.delete(sessionId);
      const firstDelivery = markDelivered(sessionId);
      await persist();
      const outcome: SettleOutcome = { status: "settled", response, firstDelivery };
      rememberFinal(sessionId, outcome);
      // The phone may be someone else's by now: nothing of theirs changed.
      if (isMine(entry)) emit({ type: "settled", response, firstDelivery, activityType: request.activityType as ActivityType });
      emit({ type: "pending", pending: pending() });
      return outcome;
    }
    if (response && isRejected(response) && !(RETRYABLE_ERROR_CODES as readonly string[]).includes(response.error)) {
      entries.delete(sessionId);
      await persist();
      const outcome: SettleOutcome = { status: "rejected", response };
      rememberFinal(sessionId, outcome);
      if (isMine(entry)) emit({ type: "rejected", response });
      emit({ type: "pending", pending: pending() });
      return outcome;
    }

    // Still queued: offline, a server error, a malformed answer or not signed in yet.
    entry.attempts += 1;
    if (response && isRejected(response) && response.error === "not_authenticated") {
      entry.waitingForSignIn = true;
      entry.lastError = "not_authenticated";
      entry.nextAttemptAtMs = now();
    } else {
      entry.lastError = response && isRejected(response) ? response.error : "network";
      entry.nextAttemptAtMs = now() + backoffMs(entry.attempts, random(), baseDelayMs, maxDelayMs);
    }
    await persist();
    emit({ type: "pending", pending: pending() });
    return pendingOf(entry);
  }

  /**
   * Queues a request (durably, before any network call) and tries it once. A request whose
   * session is already queued keeps its original body. Resolves with the outcome; a pending
   * outcome settles later through flush() and the listeners. `owner` is who did the activity.
   */
  async function settle(request: SettlementRequest, owner: string | null = person): Promise<SettleOutcome> {
    await load();
    const sessionId = request.activitySessionId;
    let entry = entries.get(sessionId);
    if (!entry) {
      entry = {
        request,
        owner,
        queuedAtUtc: utcInstant(now()),
        attempts: 0,
        nextAttemptAtMs: now(),
        waitingForSignIn: false,
        lastError: null,
      };
      entries.set(sessionId, entry);
      await persist();
      emit({ type: "pending", pending: pending() });
    }
    return run(sessionId);
  }

  /**
   * Sends the current person's due entries, oldest first, one at a time. Entries waiting for a
   * sign-in are skipped unless `signedIn` is set. `all` sends everything now, whatever its next retry
   * time. Those two run once more after a run already going, which may have started for someone
   * else; other concurrent calls share one run.
   */
  function flush(opts: { signedIn?: boolean; all?: boolean } = {}): Promise<void> {
    if (flushing) return opts.all || opts.signedIn ? flushing.catch(() => {}).then(() => flush(opts)) : flushing;
    flushing = (async () => {
      await load();
      if (opts.signedIn || opts.all) {
        for (const entry of mine()) {
          if (entry.waitingForSignIn || opts.all) {
            entry.waitingForSignIn = false;
            entry.nextAttemptAtMs = now();
          }
        }
      }
      const due = mine()
        .filter((e) => !e.waitingForSignIn && e.nextAttemptAtMs <= now())
        .sort((a, b) => a.queuedAtUtc.localeCompare(b.queuedAtUtc));
      for (const entry of due) {
        const sessionId = entry.request.activitySessionId;
        if (entries.has(sessionId)) await run(sessionId);
      }
    })().finally(() => {
      flushing = null;
    });
    return flushing;
  }

  /** Milliseconds until the next entry is due (null when none is waiting on a timer). */
  function nextDueInMs(): number | null {
    const times = mine().filter((e) => !e.waitingForSignIn).map((e) => e.nextAttemptAtMs);
    if (times.length === 0) return null;
    return Math.max(0, Math.min(...times) - now());
  }

  /** The phone is this person's from now on. Null: they signed out on purpose, or nobody has yet. */
  function setPerson(userId: string | null): void {
    if (userId === person) return;
    person = userId;
    if (!ready) return; // load() claims.
    const claimed = claim();
    if (person) {
      // Retry delays from their last visit don't hold them up now that they are back.
      for (const entry of mine()) {
        entry.waitingForSignIn = false;
        entry.nextAttemptAtMs = now();
      }
    }
    if (claimed) void persist().catch(() => {});
    emit({ type: "pending", pending: pending() });
  }

  /** Forgets what this user still had waiting: their account is gone, or was a guest who signed out. */
  async function drop(userId: string): Promise<void> {
    await load();
    const gone = [...entries.values()].filter((e) => e.owner === userId);
    if (!gone.length) return;
    for (const entry of gone) entries.delete(entry.request.activitySessionId);
    await persist();
    emit({ type: "pending", pending: pending() });
  }

  function subscribe(listener: (event: QueueEvent) => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  return {
    load,
    settle,
    flush,
    pending,
    mine,
    setPerson,
    drop,
    nextDueInMs,
    subscribe,
    /** For diagnostics and tests only: everybody's stored entries. */
    entries: (): QueueEntry[] => [...entries.values()],
  };
}

export type SettlementQueue = ReturnType<typeof createSettlementQueue>;
