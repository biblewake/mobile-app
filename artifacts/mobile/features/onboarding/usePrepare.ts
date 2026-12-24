/**
 * The preparing screen's real work (P14.02): a guest session if one can be had, the content, the
 * weekly goal, and the alarm. The alarm rules are in lib/onboarding/prepare.ts.
 */
import { randomUUID } from "expo-crypto";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAlarms } from "@/context/AlarmContext";
import { useAuth } from "@/context/AuthContext";
import { keepWeeklyGoal } from "@/features/home/weeklyGoal";
import { contentStore } from "@/features/learn/contentStore";
import { pendingSettlements } from "@/features/settlement";
import { useAlarmSession } from "@/features/shell/alarmSession";
import type { Journey } from "@/lib/onboarding/journey";
import { alarmOwner, planAlarm } from "@/lib/onboarding/prepare";
import { guestSession, isSupabaseConfigured } from "@/lib/supabase";

import { getOnboardingDraft, onboardingAlarmSettings, updateOnboardingDraft, useOnboardingDraft } from "./draft";
import { alarmVerse } from "./finish";

export type TaskState = "working" | "done" | "later" | "none" | "failed";
export interface Preparation {
  verses: TaskState;
  goal: TaskState;
  practice: TaskState;
  alarm: TaskState;
}
const START: Preparation = { verses: "working", goal: "working", practice: "working", alarm: "working" };

/** A server that doesn't answer never holds the screen longer than this. */
const PATIENCE_MS = 15_000;

function savePatch(patch: Partial<Journey>): Promise<boolean> {
  const journey = getOnboardingDraft().journey;
  return journey ? updateOnboardingDraft({ journey: { ...journey, ...patch } }) : Promise.resolve(false);
}

export function usePrepare() {
  const { t } = useTranslation();
  const { user, isLoading } = useAuth();
  const { alarms, isLoaded, alarmsFetchError, addAlarm, updateAlarm, deleteAlarm, retryLoadAlarms } = useAlarms();
  const { flow } = useAlarmSession();
  const draft = useOnboardingDraft();
  const [tasks, setTasks] = useState<Preparation>(START);
  const [guest, setGuest] = useState<boolean | null>(null);
  const [attempt, setAttempt] = useState(0);
  const running = useRef(false);
  const set = useCallback((patch: Partial<Preparation>) => setTasks((now) => ({ ...now, ...patch })), []);

  const userId = user?.id ?? null;
  const owner = isLoading ? null : alarmOwner(userId, guest, isSupabaseConfigured);
  const chosen = draft.alarm;

  // Without a session, ask for a guest one. "No" (offline) is an answer too: the phone alone will do.
  useEffect(() => {
    if (isLoading || userId || guest !== null || !isSupabaseConfigured || flow !== "none") return;
    let active = true;
    const timer = setTimeout(() => { if (active) set({ alarm: "failed" }); }, PATIENCE_MS);
    void guestSession.ensure().then((ok) => {
      // A session that did start arrives through useAuth.
      if (active && !ok) setGuest(false);
    });
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isLoading, userId, guest, flow, set, attempt]);

  useEffect(() => {
    let active = true;
    void contentStore.ensureLoaded().catch(() => {}).then(() => { if (active) set({ verses: "done" }); });
    return () => { active = false; };
  }, [set]);

  // Everything that belongs to someone: once it is known who.
  useEffect(() => {
    if (owner === null) return;
    let active = true;
    const goal = getOnboardingDraft().journey?.intro.answers.goal;
    void (async () => {
      const saved = goal ? await keepWeeklyGoal(goal, userId) : null;
      const waiting = (await pendingSettlements().catch(() => [])).length;
      if (active) set({ goal: !goal ? "none" : saved ? "done" : "later", practice: waiting ? "later" : "done" });
    })();
    return () => { active = false; };
  }, [owner, userId, set]);

  // The alarm, once the list it goes into has been read, and never while one is ringing.
  useEffect(() => {
    if (owner === null || flow !== "none" || running.current || tasks.alarm !== "working") return;
    const journey = getOnboardingDraft().journey;
    if (!journey) return;
    if (chosen && !journey.alarmId && !isLoaded) return;
    running.current = true;
    void (async () => {
      const plan = planAlarm(journey, !!chosen, alarms, randomUUID);
      let id: string | undefined;
      let state: TaskState = "none";
      if (plan.kind === "done") [id, state] = [plan.id, "done"];
      else if (plan.kind !== "none") {
        if (alarmsFetchError || !chosen) throw new Error("list");
        // Kept before anything is scheduled, so a second try uses the same id.
        if (!(await savePatch({ registrationId: plan.id }))) throw new Error("storage");
        const verse = alarmVerse();
        const result = plan.kind === "rearm"
          ? await updateAlarm(plan.id, { enabled: true })
          : await addAlarm({ ...onboardingAlarmSettings(chosen), enabled: true, name: t("makeYours.morning"), verseRef: verse.ref, verseText: verse.text }, { id: plan.id, owner });
        if (!result.success) throw new Error("alarm");
        [id, state] = [plan.id, "done"];
      }
      await savePatch({ alarmId: id, preparedFor: owner });
      set({ alarm: state });
    })()
      .catch(() => set({ alarm: "failed" }))
      .finally(() => { running.current = false; });
  }, [owner, flow, tasks.alarm, chosen, isLoaded, alarms, alarmsFetchError, addAlarm, updateAlarm, set, t]);

  const retry = useCallback(() => {
    if (alarmsFetchError) retryLoadAlarms();
    setGuest(null);
    setAttempt((n) => n + 1);
    set({ alarm: "working" });
  }, [alarmsFetchError, retryLoadAlarms, set]);

  const withoutAlarm = useCallback(() => {
    // Saved but never confirmed by the phone: it must not stay in the list as if it would ring.
    const half = alarms.find((a) => a.id === getOnboardingDraft().journey?.registrationId);
    if (half) void Promise.resolve(deleteAlarm(half.id)).catch(() => {});
    updateOnboardingDraft({ alarm: null });
    void savePatch({ registrationId: undefined, preparedFor: owner ?? "local" }).then(() => set({ alarm: "none" }));
  }, [alarms, deleteAlarm, owner, set]);

  return { tasks, ready: Object.values(tasks).every((state) => state !== "working" && state !== "failed"), retry, withoutAlarm };
}
