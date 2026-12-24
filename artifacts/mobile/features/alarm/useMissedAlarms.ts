/**
 * Records a missed Scripture alarm with the account (outcome `missed`), so Home and Alarms can offer
 * another way to make the day count. It earns nothing, and a recital finished later outranks it.
 *
 * The phone may report a miss before anyone is signed in or the alarms have loaded, and it reports it
 * once, so reports are kept on the phone until an alarm of the current account explains them.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getCalendars } from "expo-localization";
import { useEffect, useSyncExternalStore } from "react";

import { useAlarms } from "@/context/AlarmContext";
import { useAuth } from "@/context/AuthContext";
import { newActivitySessionId, settle } from "@/features/settlement";
import type { NativeAlarmEvent } from "@/lib/contracts/alarm";

import { matchMissed, stillUseful, unansweredFrom, type Unanswered } from "./missed";

const KEY = "@bible_wake_unanswered_alarms_v1";

let version = 0;
const listeners = new Set<() => void>();
/** One change at a time, so two reports can't overwrite each other. */
let queue: Promise<void> = Promise.resolve();

async function read(): Promise<Unanswered[]> {
  try {
    const value: unknown = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "[]");
    return Array.isArray(value) ? (value as Unanswered[]).filter((i) => typeof i?.occurrenceId === "string" && stillUseful(i, Date.now())) : [];
  } catch {
    return [];
  }
}

function change(update: (items: Unanswered[]) => Unanswered[] | Promise<Unanswered[]>): Promise<void> {
  queue = queue
    .then(async () => AsyncStorage.setItem(KEY, JSON.stringify(await update(await read()))))
    .catch((error) => console.warn("[alarm] could not keep a missed alarm", error));
  return queue;
}

/** For the root's native listener. Never throws and never waits. */
export function noteUnanswered(event: NativeAlarmEvent): void {
  const item = unansweredFrom(event, new Date().toISOString());
  if (!item) return;
  void change((items) => (items.some((i) => i.occurrenceId === item.occurrenceId) ? items : [...items, item])).then(() => {
    version += 1;
    listeners.forEach((listener) => listener());
  });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const current = () => version;

export function useMissedAlarms(): void {
  const { user } = useAuth();
  const { alarms, isLoaded, alarmsFetchError } = useAlarms();
  const reported = useSyncExternalStore(subscribe, current, current);
  const userId = user?.id;
  useEffect(() => {
    if (!userId || !isLoaded || alarmsFetchError || alarms.length === 0) return;
    void change(async (items) => {
      const waiting: Unanswered[] = [];
      for (const item of items) {
        const match = matchMissed(item, alarms, getCalendars()[0]?.timeZone ?? "UTC", newActivitySessionId());
        if (match.kind === "none") waiting.push(item);
        // The settlement queue keeps it from here, offline too.
        else if (match.kind === "scripture") void settle("alarm_recital", match.body).catch(() => {});
      }
      return waiting;
    });
  }, [userId, alarms, isLoaded, alarmsFetchError, reported]);
}
