// The app's settlement client (BW-G2-10): reward settlement contract 1.3.0 on this device.
//
//   import { newActivitySessionId, settle } from "@/features/settlement";
//   const activitySessionId = newActivitySessionId();          // when the activity starts
//   ...
//   const outcome = await settle("lesson", {                    // when it finishes
//     activitySessionId, startedAtUtc, completedAtUtc: new Date().toISOString(),
//     passagePath, contentVersionRef, edition: "engwebp", completed: true, ...
//   });
//   outcome.status: "settled" (show outcome.response; play reactions only if firstDelivery),
//                   "rejected" (show nothing as earned), or "pending" (show "saved, syncing").
//
// Pending requests settle later. Mount useSettlementSync() once near the root so the queue
// flushes at launch, on foreground and on sign-in, and use subscribeSettlement() for the
// results. Home reads fetchHomeState() (server clock included), never a local guess.
// Pure parts, tested in lib/settlement/: requests.ts (builders) and queue.ts (the queue).
import { useEffect } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Crypto from "expo-crypto";
import { getCalendars } from "expo-localization";

import { HOME_FUNCTIONS } from "@/lib/contracts/reward-settlement";
import type { ActivityType, HomeState, SettlementRequest, SettlementResponse } from "@/lib/contracts/reward-settlement";
import { UUID_PATTERN } from "@/lib/contracts/ids";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

import { createPersonKeeper } from "./person";
import { createSettlementQueue, type QueueEvent, type SettleOutcome } from "./queue";
import { buildRequest, type SettleBody } from "./requests";
import { createSettlementTransport } from "./transport";

export type { QueueEvent, SettleOutcome } from "./queue";
export type { SettleBody } from "./requests";

const QUEUE_KEY = "@bible_wake/settlement_queue_v1";
const PERSON_KEY = "@bible_wake/settlement_person_v1";
const INSTALLATION_KEY = "@bible_wake/installation_id";

/** A new activity session id (UUIDv4), created when an activity starts (ids contract). */
export function newActivitySessionId(): string {
  return Crypto.randomUUID().toLowerCase();
}

let installationId: Promise<string> | null = null;

/** This installation's id (UUIDv4), created on first use and kept until the app's data is cleared. */
export function getInstallationId(): Promise<string> {
  installationId ??= (async () => {
    const stored = await AsyncStorage.getItem(INSTALLATION_KEY);
    if (stored && UUID_PATTERN.test(stored)) return stored;
    const id = Crypto.randomUUID().toLowerCase();
    await AsyncStorage.setItem(INSTALLATION_KEY, id);
    return id;
  })();
  return installationId;
}

function deviceTimeZone(): string {
  try {
    return getCalendars()[0]?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  } catch {
    return "UTC";
  }
}

const appVersion = (): string => Constants.expoConfig?.version ?? "0.0.0";

/** Sends through Supabase, with the token of the session that was checked. */
const transport = createSettlementTransport({
  session: async () => {
    if (!isSupabaseConfigured) return null;
    const { session } = (await supabase.auth.getSession()).data;
    return session ? { userId: session.user.id, token: session.access_token } : null;
  },
  call: async (rpc, request, token) => {
    const { data, error } = await supabase.rpc(rpc, { request }).setHeader("Authorization", `Bearer ${token}`);
    if (error || !data) throw new Error(error?.message ?? "empty settlement response");
    return data as SettlementResponse;
  },
});

const queue = createSettlementQueue({
  storage: {
    load: () => AsyncStorage.getItem(QUEUE_KEY),
    save: (value) => AsyncStorage.setItem(QUEUE_KEY, value),
  },
  transport,
  now: () => Date.now(),
});

/** Whose phone it is. An expired session changes nothing here; see person.ts. */
const person = createPersonKeeper({
  storage: {
    load: () => AsyncStorage.getItem(PERSON_KEY),
    save: (userId) => AsyncStorage.setItem(PERSON_KEY, userId),
    clear: () => AsyncStorage.removeItem(PERSON_KEY),
  },
  session: async () => (await supabase.auth.getSession()).data.session?.user.id ?? null,
  onChange: (userId) => queue.setPerson(userId),
});

/**
 * They signed out on purpose: what is done from now on is no longer theirs. `drop` also forgets what
 * they had waiting, for a guest or a deleted account, which can never come back for it.
 */
export async function leavePerson(userId: string | null, { drop }: { drop: boolean }): Promise<void> {
  await person.forget();
  if (drop && userId) await queue.drop(userId).catch(() => {});
}

let retryTimer: ReturnType<typeof setTimeout> | null = null;

/** Wakes the queue when its next retry is due (backoff); sign-in and foreground also wake it. */
function scheduleRetry() {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  const due = queue.nextDueInMs();
  if (due === null) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void queue.flush().finally(scheduleRetry);
  }, Math.max(1_000, due));
}

queue.subscribe((event) => {
  if (event.type === "pending") scheduleRetry();
});

let stopSync: (() => void) | null = null;

/** Flushes now, then on every foreground and sign-in. Idempotent; returns a stop function. */
export function startSettlementSync(): () => void {
  if (stopSync) return stopSync;
  void person.ready().then(() => queue.flush()).finally(scheduleRetry);
  const appState = AppState.addEventListener("change", (state) => {
    if (state === "active") void queue.flush().finally(scheduleRetry);
  });
  const auth = supabase.auth.onAuthStateChange((event, session) => {
    // First, so the flush below is already for them. Losing a session is not signing out.
    if (session) void person.seen(session.user.id);
    if (session && (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION")) {
      void queue.flush({ signedIn: true }).finally(scheduleRetry);
    }
  });
  stopSync = () => {
    appState.remove();
    auth.data.subscription.unsubscribe();
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    stopSync = null;
  };
  return stopSync;
}

/** Mount once near the root (A5's layout) so queued settlements go out without a new activity. */
export function useSettlementSync(): void {
  useEffect(() => startSettlementSync(), []);
}

/**
 * Settles one finished activity: builds the request, stores it durably, sends it once.
 * Never throws for network or server trouble; those come back as `pending`.
 */
export async function settle<K extends ActivityType>(kind: K, body: SettleBody<K>): Promise<SettleOutcome> {
  startSettlementSync();
  const owner = await person.current();
  const request = buildRequest(kind, body, {
    installationId: await getInstallationId(),
    appVersion: appVersion(),
    deviceTimeZone: deviceTimeZone(),
    nowMs: Date.now(),
  });
  return queue.settle(request as SettlementRequest, owner);
}

/** Results of queued settlements as they arrive (and the pending list when it changes). */
export function subscribeSettlement(listener: (event: QueueEvent) => void): () => void {
  return queue.subscribe(listener);
}

/** What the current person has waiting to sync, for "saved, syncing" UI. Never another person's. */
export async function pendingSettlements() {
  await person.ready();
  await queue.load();
  return queue.pending();
}

/**
 * Sends everything the current person has waiting, now. True only when nothing is left: still offline,
 * too slow or an unreadable queue is false. Ask before a guest switches account: nobody can sign in as
 * that guest again, so what is left would never be counted.
 */
export async function sendPending(waitMs = 10_000): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await person.ready();
    await queue.load();
    if (!queue.pending().length) return true;
    await Promise.race([queue.flush({ all: true }), new Promise((resolve) => { timer = setTimeout(resolve, waitMs); })]);
    return queue.pending().length === 0;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    scheduleRetry();
  }
}

/**
 * The current person's bodies still waiting to settle, as built when each activity finished. For the device's own
 * view of what the user did (a lesson finished offline unlocks the next passage); never for XP,
 * streaks or mastery, which only settlement decides.
 */
export async function pendingRequests(): Promise<SettlementRequest[]> {
  await person.ready();
  await queue.load();
  return queue.mine().map((e) => e.request);
}

/** Home's server state (balances, streak, the active flight, story, server clock). Null when signed out or offline. */
export async function fetchHomeState(): Promise<HomeState | null> {
  const { data } = await supabase.auth.getSession();
  if (!isSupabaseConfigured || !data.session) return null;
  try {
    const { data: state, error } = await supabase.rpc(HOME_FUNCTIONS.getHomeState);
    return error || !state ? null : (state as HomeState);
  } catch {
    return null;
  }
}
