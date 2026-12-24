/**
 * Reports what the native alarm says is ringing to the alarm session store
 * (features/shell/alarmSession.ts), so the root layout brings up the ringing
 * screen above any gate (navigation contract §3.4, BW-G3-02).
 *
 * This covers a ring with no link: an iOS AlarmKit alarm alerting while the
 * app is open or opened, and an Android ring when the app is already in front
 * (the full-screen intent's link covers the rest, and still works).
 *
 * It reads `getRinging()` at start and on every foreground, and listens for
 * the module's `ringing` events. It never ends a session and never overrides
 * one that is already showing (a recital after Stop stays put). Mounted once,
 * in the root layout.
 */
import { useEffect } from "react";
import { AppState } from "react-native";

import { beginAlarmRinging, getAlarmSession } from "@/features/shell/alarmSession";
import { ringingRouteParams } from "@/lib/alarm/ringingScreen";
import type { RingingState } from "@/lib/contracts/alarm";

import { nativeAlarm } from "./index";
import { noteUnanswered } from "./useMissedAlarms";

function report(ringing: RingingState | null) {
  if (!ringing) return;
  if (getAlarmSession().flow !== "none") return;
  beginAlarmRinging(ringingRouteParams(ringing));
}

export function useNativeRingingSession() {
  useEffect(() => {
    const check = () => {
      nativeAlarm.getRinging().then(report, () => {});
    };
    check();
    const sub = nativeAlarm.addListener((event) => {
      if (event.type === "ringing") report(event.ringing);
      // Reported once, and this is the first listener: keep it. The ring above always comes first.
      noteUnanswered(event);
    });
    const app = AppState.addEventListener("change", (state) => {
      if (state === "active") check();
    });
    return () => {
      sub.remove();
      app.remove();
    };
  }, []);
}
