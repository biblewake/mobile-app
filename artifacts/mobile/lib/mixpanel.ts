/**
 * Mixpanel analytics singleton for Bible Wake.
 *
 * Initialization is async (native bridge must be ready). All calls made before
 * init() resolves are queued and flushed in order once the bridge is up. If
 * init fails, the queue is discarded and every subsequent call is a no-op —
 * tracking errors can never crash the app.
 *
 * Token: 9cc6bb429f651c224cab7d3518504b95
 */

import { Mixpanel } from "mixpanel-react-native";
import { Platform } from "react-native";

const MIXPANEL_TOKEN = "9cc6bb429f651c224cab7d3518504b95";

// Prevent the queue from growing unbounded if init hangs for a long time.
const MAX_QUEUE_SIZE = 100;

// ─── Internal state ───────────────────────────────────────────────────────────

type State = "pending" | "ready" | "disabled";

type QueuedOp =
  | { kind: "track"; event: string; props: Record<string, unknown> }
  | { kind: "identify"; userId: string; people: Record<string, string> }
  | { kind: "reset" };

let mp: Mixpanel | null = null;
let state: State = "pending";
let queue: QueuedOp[] = [];

// ─── Internal helpers ─────────────────────────────────────────────────────────

function execOp(op: QueuedOp): void {
  if (!mp) return;
  try {
    switch (op.kind) {
      case "track":
        mp.track(op.event, op.props);
        break;
      case "identify":
        mp.identify(op.userId);
        if (Object.keys(op.people).length > 0) {
          mp.getPeople().set(op.people);
        }
        break;
      case "reset":
        mp.reset();
        break;
    }
  } catch {
    // never propagate tracking errors
  }
}

function flush(): void {
  const ops = queue;
  queue = [];
  for (const op of ops) execOp(op);
}

/**
 * Enqueue an operation. When already ready, execute immediately.
 * When disabled (init failed), silently discard.
 */
function enqueue(op: QueuedOp): void {
  if (state === "disabled") return;

  if (state === "ready") {
    execOp(op);
    return;
  }

  // state === "pending" — buffer until init resolves
  if (queue.length < MAX_QUEUE_SIZE) {
    queue.push(op);
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Initialize Mixpanel. Call once in a root-layout useEffect. Idempotent.
 * Queued operations are replayed in order once this resolves.
 * On failure, all queued operations are discarded and subsequent calls no-op.
 */
export async function initMixpanel(): Promise<void> {
  if (Platform.OS === "web") {
    state = "disabled";
    queue = [];
    return;
  }
  if (state !== "pending") return; // already initialized or disabled

  try {
    mp = new Mixpanel(MIXPANEL_TOKEN, /* trackAutomaticEvents */ false);
    await mp.init();
    state = "ready";
    flush(); // replay any events queued before init completed
  } catch {
    mp = null;
    state = "disabled";
    queue = []; // discard — init failed, nothing to replay
  }
}

/**
 * Track an event. Safe to call before initMixpanel() resolves — the event
 * is buffered and replayed in order once initialization completes.
 */
export function mpTrack(
  event: string,
  properties?: Record<string, unknown>
): void {
  enqueue({ kind: "track", event, props: properties ?? {} });
}

/**
 * Identify the authenticated user. Call after a successful sign-in.
 * Uses the Supabase user UUID as distinct_id (stable, never PII).
 */
export function mpIdentify(
  userId: string,
  props?: { name?: string; email?: string }
): void {
  const people: Record<string, string> = {};
  if (props?.name) people["$name"] = props.name;
  if (props?.email) people["$email"] = props.email;
  enqueue({ kind: "identify", userId, people });
}

/**
 * Reset on logout. Clears distinct_id so User A's events don't merge
 * with User B's profile when User B logs in on the same device.
 */
export function mpReset(): void {
  enqueue({ kind: "reset" });
}
