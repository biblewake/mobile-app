/**
 * The alarm session store: where the alarm flow (`none`, `ringing`,
 * `afterStop`) lives for `resolveRootLayer` (navigation contract §3.4).
 *
 * The flow comes from the alarm, not from the route. Until A3's native alarm
 * module lands (BW-G2-02), "the alarm" is today's ringing signals:
 * - the iOS AlarmKit launch payload,
 * - an Android alarm notification (cold start or tap),
 * - a `biblewake://alarm/ringing` link,
 * - the ringing screen itself, which registers the session when it mounts
 *   (so any way onto it, a test alarm included, counts) and ends it when it
 *   unmounts.
 * A3's module replaces the first three by reporting `getRinging()` here.
 */
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";

import type { AlarmFlow } from "@/lib/contracts/navigation";

export interface AlarmSession {
  flow: AlarmFlow;
  /** Route params for the ringing screen (alarm id, type, AlarmKit flag). */
  params: Readonly<Record<string, string>>;
}

const NONE: AlarmSession = { flow: "none", params: {} };

let session: AlarmSession = NONE;
const listeners = new Set<() => void>();

function set(next: AlarmSession) {
  session = next;
  for (const listener of listeners) listener();
}

/** An alarm is ringing (or was opened from its notification). A newer ring replaces the older one. */
export function beginAlarmRinging(params: Record<string, string>) {
  set({ flow: "ringing", params: { ...params } });
}

/** The ringing screen is showing. Starts a session if no signal did (a test alarm, say). */
export function registerAlarmScreen(params: Record<string, string>) {
  if (session.flow === "none") set({ flow: "ringing", params: { ...params } });
}

/** Stopped, and the recital that follows is open (still the alarm layer). */
export function markAlarmStopped() {
  if (session.flow !== "none") set({ ...session, flow: "afterStop" });
}

/** The user left the alarm flow. Gates apply again. */
export function endAlarmSession() {
  if (session.flow !== "none") set(NONE);
}

export function getAlarmSession(): AlarmSession {
  return session;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAlarmSession(): AlarmSession {
  return useSyncExternalStore(subscribe, getAlarmSession, getAlarmSession);
}

/**
 * For the ringing screen: registers the alarm session before the first paint
 * (a layout effect runs before the root layout's gate effect in the same
 * commit), and ends it when the screen goes away.
 */
export function useAlarmLayerScreen(params: Record<string, string | undefined>) {
  const initial = useRef(params);
  useLayoutEffect(() => {
    const clean: Record<string, string> = {};
    for (const [key, value] of Object.entries(initial.current)) if (value !== undefined) clean[key] = value;
    registerAlarmScreen(clean);
    return () => endAlarmSession();
  }, []);
}
