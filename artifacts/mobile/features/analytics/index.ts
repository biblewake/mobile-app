// The app's analytics client (BW-G2-09): the event dictionary's client events on this device.
// It replaces lib/mixpanel.ts.
//
//   import { track } from "@/features/analytics";
//   track("permission_result", { permission: "microphone", result: "granted", context: "recital" });
//
// - Only the 10 client events in lib/contracts/events.ts go out. Every property is checked
//   against the dictionary, and anything unlisted or mistyped is dropped (a warning in dev).
// - Identity is pseudonymous. Signed in, it is users.analytics_id; signed out, it is this
//   installation's id. Never an email, a name or the auth id (rule 7).
// - track() is synchronous, never throws and never waits. Sending happens later, in the
//   background, so analytics can never block a screen or the alarm (invariant 6).
// - Offline, events wait on the device (at most 500, oldest dropped) and go out on the next
//   launch, foreground or successful send, with their original time and event_id.
//
// Mount useAnalytics() once in the root layout. It also sends `app_opened`, and `alarm_stopped`
// from the native alarm module's events. Pure parts, tested: lib/analytics/.
import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Crypto from "expo-crypto";

import { createAlarmStopTracker } from "@/lib/analytics/alarmEvents";
import {
  buildTrackEvent,
  createClientEventQueue,
  prepareClientEvent,
  trackResult,
  type ClientEventName,
  type QueuedClientEvent,
  type SendResult,
} from "@/lib/analytics/clientEvents";
import type { EventProperties } from "@/lib/contracts/events";
import { nativeAlarm } from "@/features/alarm";
import { getInstallationId } from "@/features/settlement";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

export type { ClientEventName } from "@/lib/analytics/clientEvents";

const QUEUE_KEY = "@bible_wake/analytics_queue_v1";
const IDENTITY_KEY = "@bible_wake/analytics_identity_v1";
/**
 * The project token is public by design (it only allows sending events). Analytics are on hold
 * (D-026): with no EXPO_PUBLIC_MIXPANEL_TOKEN set, nothing is queued or sent.
 */
const MIXPANEL_TOKEN = process.env.EXPO_PUBLIC_MIXPANEL_TOKEN ?? "";
const MIXPANEL_HOST = (process.env.EXPO_PUBLIC_MIXPANEL_API_HOST || "https://api.mixpanel.com").replace(/\/$/, "");
/** Web previews, tests and builds without a token never send. */
const ENABLED = (Platform.OS === "ios" || Platform.OS === "android") && MIXPANEL_TOKEN !== "";

const appVersion = (): string => Constants.expoConfig?.version ?? "0.0.0";

// ── Identity ────────────────────────────────────────────────────────────────

/** The signed-in user's analytics_id, or null. Read synchronously by track(). */
let analyticsId: string | null = null;

async function restoreIdentity(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(IDENTITY_KEY);
    const stored = raw ? (JSON.parse(raw) as { userId?: string; analyticsId?: string }) : null;
    const { data } = await supabase.auth.getSession();
    if (stored?.analyticsId && stored.userId && stored.userId === data.session?.user.id) analyticsId = stored.analyticsId;
  } catch {
    // stays signed-out identity
  }
}

/** Reads users.analytics_id for the signed-in user (owner-readable, server-owned). */
async function loadIdentity(userId: string): Promise<void> {
  try {
    const { data, error } = await supabase.from("users").select("analytics_id").eq("id", userId).maybeSingle();
    const id = (data as { analytics_id?: string } | null)?.analytics_id;
    if (error || !id) return;
    analyticsId = id;
    await AsyncStorage.setItem(IDENTITY_KEY, JSON.stringify({ userId, analyticsId: id }));
    void flushSoon();
  } catch {
    // keep the device identity until the next sign-in or launch
  }
}

async function clearIdentity(): Promise<void> {
  analyticsId = null;
  await AsyncStorage.removeItem(IDENTITY_KEY).catch(() => {});
}

// ── Queue and transport ─────────────────────────────────────────────────────

/** The last send's network outcome: null until one has run. Used for the `offline` properties. */
let lastSendReachedServer: boolean | null = null;

async function send(batch: QueuedClientEvent[]): Promise<SendResult> {
  const installationId = await getInstallationId();
  try {
    const res = await fetch(`${MIXPANEL_HOST}/track?ip=0&verbose=1`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(batch.map((event) => buildTrackEvent(event, MIXPANEL_TOKEN, installationId))),
    });
    lastSendReachedServer = true;
    return trackResult(res.status);
  } catch {
    lastSendReachedServer = false;
    return "retry";
  }
}

const queue = createClientEventQueue({
  storage: { load: () => AsyncStorage.getItem(QUEUE_KEY), save: (value) => AsyncStorage.setItem(QUEUE_KEY, value) },
  send,
});

let flushTimer: ReturnType<typeof setTimeout> | null = null;
let retryDelayMs = 30_000;

/** Sends after a short pause, so a burst of events goes out as one request. */
function flushSoon(delayMs = 2_000): void {
  if (!ENABLED || flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void queue.flush().then((empty) => {
      if (empty) {
        retryDelayMs = 30_000;
      } else {
        flushSoon(retryDelayMs);
        retryDelayMs = Math.min(retryDelayMs * 2, 30 * 60_000);
      }
    });
  }, delayMs);
}

// ── Public API ──────────────────────────────────────────────────────────────

/**
 * Sends one client event (fire-and-forget). Unknown events and properties are dropped, never
 * sent. Properties left out are sent as null.
 */
export function track<N extends ClientEventName>(name: N, properties: Partial<EventProperties<N>>): void {
  try {
    if (!ENABLED) return;
    const prepared = prepareClientEvent(name, properties, {
      eventId: Crypto.randomUUID().toLowerCase(),
      occurredAtMs: Date.now(),
      analyticsId,
      appVersion: appVersion(),
      platform: Platform.OS === "ios" ? "ios" : "android",
    });
    if (!prepared.ok) {
      if (__DEV__) console.warn(`[analytics] dropped ${name}: ${prepared.reason}`);
      return;
    }
    queue.enqueue(prepared.event);
    flushSoon();
  } catch {
    // analytics never break the app
  }
}

/** Whether the device looked offline at the last send: null when unknown. */
export function lastKnownOffline(): boolean | null {
  return lastSendReachedServer === null ? null : !lastSendReachedServer;
}

let stop: (() => void) | null = null;

/** Starts identity, sending, `app_opened` and `alarm_stopped`. Idempotent; returns a stop function. */
export function startAnalytics(): () => void {
  if (stop) return stop;
  if (!ENABLED) return () => {};

  void (async () => {
    await restoreIdentity();
    let signedIn = false;
    try {
      const { data } = await supabase.auth.getSession();
      signedIn = isSupabaseConfigured && !!data.session;
      if (data.session) void loadIdentity(data.session.user.id);
    } catch {
      // signed-out
    }
    track("app_opened", { launch: "cold", signed_in: signedIn });
    flushSoon(0);
  })();

  let wasBackground = false;
  const appState = AppState.addEventListener("change", (state) => {
    if (state === "background") wasBackground = true;
    if (state === "active" && wasBackground) {
      wasBackground = false;
      void supabase.auth
        .getSession()
        .then(({ data }) => track("app_opened", { launch: "warm", signed_in: !!data.session }))
        .catch(() => track("app_opened", { launch: "warm", signed_in: null }));
      flushSoon(0);
    }
  });

  const auth = supabase.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") void clearIdentity();
    else if (session && event === "SIGNED_IN") void loadIdentity(session.user.id);
  });

  // Only listens: nothing here can delay a stop.
  const stopTracker = createAlarmStopTracker({ isOffline: lastKnownOffline });
  let alarmSub: { remove(): void } | null = null;
  try {
    alarmSub = nativeAlarm.addListener((event) => {
      try {
        const stopped = stopTracker.onEvent(event);
        if (stopped) track("alarm_stopped", stopped);
      } catch {
        // never affects the alarm
      }
    });
  } catch {
    alarmSub = null;
  }

  stop = () => {
    appState.remove();
    auth.data.subscription.unsubscribe();
    alarmSub?.remove();
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = null;
    stop = null;
  };
  return stop;
}

/** Mount once in the root layout. */
export function useAnalytics(): void {
  useEffect(() => startAnalytics(), []);
}

// ── Typed helpers for the call sites ───────────────────────────────────────

/** The ringing screen appeared (A3). Call once per ring, on mount. */
export function trackAlarmRingShown(p: { occurrenceKind: "scheduled" | "test" | null; coldStart: boolean | null; signedIn: boolean | null }): void {
  track("alarm_ring_shown", {
    occurrence_kind: p.occurrenceKind,
    cold_start: p.coldStart,
    offline: lastKnownOffline(),
    signed_in: p.signedIn,
  });
}
