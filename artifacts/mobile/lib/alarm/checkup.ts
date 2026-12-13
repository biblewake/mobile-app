import type { AlarmPermissionStatus, PermissionState, ScheduledOccurrence } from "../contracts/alarm.ts";
import { alarmsHomeView, type HomeAlarm } from "./alarmsHome.ts";

export type Access = "allowed" | "blocked" | "unknown";
export function access(state?: PermissionState | "undetermined" | null): Access {
  if (state === "granted") return "allowed";
  return state === "denied" || state === "restricted" ? "blocked" : "unknown";
}

export interface Checkup {
  platform: "android" | "ios" | "web";
  bridge: string | null;
  permissions: AlarmPermissionStatus | null;
  scheduled: readonly ScheduledOccurrence[] | null;
  alarms: readonly HomeAlarm[];
  fetchError: boolean;
  configureError: boolean;
  now: number;
}

/** A saved or previously planned alarm alone cannot verify the OS schedule. */
export function alarmCheckup(input: Checkup) {
  const { platform, bridge, permissions, alarms } = input;
  const native =
    platform !== "web" &&
    (platform === "ios" ? bridge === "ios-alarmkit" : bridge === "android-contract" || bridge === "android-legacy");
  const permission = access(permissions?.scheduleAlarms);
  const blocked =
    permission === "blocked" ||
    (platform === "android" &&
      (access(permissions?.notifications) === "blocked" || access(permissions?.fullScreenIntent) === "blocked"));
  const view = alarmsHomeView({
    ...input,
    engine: "available",
    loaded: true,
    permissionIssue: false,
    scheduled: native && bridge !== "android-legacy" ? input.scheduled : null,
  });
  const hero = view.kind === "list" ? view.hero : null;
  const schedule = input.fetchError
    ? "readFailed"
    : !alarms.some((a) => a.enabled)
      ? "off"
      : !native
        ? "unknown"
        : hero?.kind === "schedulingIssue" || blocked
          ? "unconfirmed"
          : hero?.kind === "next" && hero.confirmed
            ? "scheduled"
            : "unknown";
  const target = hero?.kind === "next" ? hero.alarm : (alarms.find((a) => a.enabled) ?? alarms[0]);
  return {
    permission,
    blocked,
    schedule,
    native,
    testId: native && !input.fetchError ? target?.id : undefined,
  } as const;
}
