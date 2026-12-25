/**
 * The ringing screen, `alarm.ringing` (navigation contract §3.2; BW-G3-02).
 *
 * SAFETY-CRITICAL (native alarm contract §4, D-003, D-006):
 * - Renders from native state (`nativeAlarm.getRinging()`), never from the JS alarm list or the
 *   network. Stop is on screen from the first frame and needs nothing but native state: no
 *   record, cache, account, access, microphone, network or unlock.
 * - D-046: a Scripture alarm with no wake-up checks opens straight on its verse. The large microphone
 *   is its Stop: one tap silences natively first, then listening starts. The hold-to-stop page below
 *   remains for normal alarms, alarms with checks, and while the alarm or its verse isn't loaded.
 * - Stop there is press-and-hold (about 1 s, against pocket taps) with a fill ring; screen readers get a
 *   one-step "activate" action. Stopping without reciting is never shamed: it says good morning.
 * - No paywall, gate, sign-in or access check here (lib/access.test.mjs). The alarm layer keeps
 *   every gate off this screen (useAlarmLayerScreen).
 * - D-024: wake-up checks keep the alarm ringing until they are done; the verse recital stops the
 *   sound when it begins (D-003: rewarded, never enforced).
 * - D-027: a check that can't run falls back to math, and after 3 failed tries or 2 minutes the
 *   checks show an in-app Stop (components/recital/WakeUpCheckFlow.tsx, lib/wakeUpCheckFallback.ts).
 * - The dove is a bundled still, never Rive: nothing here depends on the companion.
 *
 * Every link form opens it (lib/incomingLink.ts): the legacy `alarm-ringing` link, its path, and
 * the contract's `alarm/ringing?alarmId&occurrenceId&scheduledForUtc&kind`. With no link (iOS
 * AlarmKit, or the app already open) the alarm session brings it up from `getRinging()`.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import * as Haptics from "expo-haptics";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Animated, Easing, Image, Platform, ScrollView, StatusBar, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle } from "react-native-svg";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import type { ErrorFallbackProps } from "@/components/ErrorFallback";
import ReciteVisible from "@/components/recital/ReciteVisible";
import RecitalFlow from "@/components/recital/RecitalFlow";
import WakeUpCheckFlow from "@/components/recital/WakeUpCheckFlow";
import { getSoundById } from "@/constants/alarmSounds";
import { useAlarms } from "@/context/AlarmContext";
import { useAuth } from "@/context/AuthContext";
import { nativeAlarm, occurrenceIdFor } from "@/features/alarm";
import { trackAlarmRingShown } from "@/features/analytics";
import { alarmVerseEditionLabel } from "@/features/learn/alarmVerses";
import { markAlarmStopped, useAlarmLayerScreen } from "@/features/shell/alarmSession";
import {
  adoptOccurrenceId,
  cleanRingParams,
  confirmSilence,
  isTestRing,
  primaryAction,
  recitalVerse,
  returnToAlarmHelp,
  ringAlarmId,
  ringParamsForRecital,
  secondRingOffered,
  snoozeOffered,
  STOP_HOLD_MS,
  type RecitalVerse,
  type RingRouteParams,
} from "@/lib/alarm/ringingScreen";
import { completeAlarmDismissal } from "@/lib/alarmDismissal";
import { occurrenceFromRing, type AlarmOccurrence } from "@/lib/alarmRecital";
import { planSlideToStop } from "@/lib/alarmStopPath";
import { findAlarmByRequestedId, shouldConsumeOneTimeAlarm } from "@/lib/androidAlarmLogic";
import { requestAndroidDeviceUnlock } from "@/lib/androidKeyguard";
import type { RingingState, ScheduledOccurrence, StopReason } from "@/lib/contracts/alarm";
import { alarmColors, lightColors as L } from "@/lib/contracts/tokens";
import { checkProgressKey, checksForAlarm, isRetiredAlarmEvent } from "@/lib/wakeUpChecks";
import { checkRunKey, clearCheckAttempts } from "@/lib/wakeUpCheckFallback";

const C = alarmColors;
const HOLD_SIZE = 96;
const HOLD_STROKE = 6;
const HOLD_RADIUS = (HOLD_SIZE - HOLD_STROKE) / 2;
const HOLD_CIRCUMFERENCE = 2 * Math.PI * HOLD_RADIUS;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** The verse reference from the offline cache ("John 3:16"), or null. */
function cachedReference(ringing: RingingState | null, bookName: (book: string) => string): string | null {
  const passage = ringing?.cached?.spec.passage;
  if (!passage) return null;
  const r = passage.reference;
  const book = bookName(r.book);
  const end = r.endChapter && r.endChapter !== r.chapter ? `–${r.endChapter}:${r.endVerse}` : r.endVerse ? `–${r.endVerse}` : "";
  return `${book} ${r.chapter}:${r.verse}${end}`;
}

/**
 * If anything on this screen throws, the app's root error screen must not replace it with only a
 * Restart button (QA-11b): this fallback keeps a Stop that needs nothing but the native module.
 */
function RingingCrashFallback({ resetError }: ErrorFallbackProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const stopAndGoHome = async () => {
    await nativeAlarm.stop({ reason: "slide" });
    router.replace("/(tabs)");
  };
  return (
    <View style={[styles.fill, styles.crash]} testID="alarm-ringing-crash">
      <Text style={styles.label} accessibilityRole="header">{t("alarm.ringing.title")}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("alarm.ringing.stop")}
        onPress={() => void stopAndGoHome()}
        style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
        testID="alarm-ringing-crash-stop"
      >
        <Text style={styles.primaryText}>{t("alarm.ringing.stop")}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={resetError} style={({ pressed }) => [styles.snooze, pressed && styles.pressed]}>
        <Text style={styles.snoozeText}>{t("actions.tryAgain")}</Text>
      </Pressable>
    </View>
  );
}

export default function AlarmRingingRoute() {
  const raw = useLocalSearchParams();
  const [params] = useState(() => cleanRingParams(raw));
  // The alarm layer (navigation contract §3.4): while this route is up, no gate redirects or covers
  // it. It lives here, OUTSIDE the error boundary, so a crash that swaps the screen for its
  // fallback doesn't end the alarm session while the alarm still rings (QA-11b).
  useAlarmLayerScreen(params as Record<string, string | undefined>);
  return (
    <ErrorBoundary FallbackComponent={RingingCrashFallback}>
      <AlarmRingingScreen params={params} />
    </ErrorBoundary>
  );
}

function AlarmRingingScreen({ params }: { params: RingRouteParams }) {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const generation = useRef(0);
  const lastNativeId = useRef<string | null>(null);
  /** Native has answered once: from then on a different occurrence is a new ring. */
  const identified = useRef(false);
  const [goodMorning, setGoodMorning] = useState(false);
  /** When a confirmed snooze rings again, shown for a moment before leaving. */
  const [snoozedUntil, setSnoozedUntil] = useState<string | null>(null);
  const sawRealRing = useRef(false);
  const sawNativeRing = useRef(false);
  /** This ring is over (system Stop, or the unlock was refused) but the verse is still open: offer a way out. */
  const [ended, setEnded] = useState(false);
  const [held, setHeld] = useState(false);
  const beginning = useRef(false);

  const { alarms, isLoaded: alarmsLoaded, markOneTimeAlarmConsumed } = useAlarms();
  const { user } = useAuth();
  const now = useClock();

  // ── Native state ───────────────────────────────────────────────────────────
  /** undefined while the first read is in flight; null when nothing rings natively. */
  const [ringing, setRinging] = useState<RingingState | null | undefined>(undefined);
  const [engineSnoozes, setEngineSnoozes] = useState(false);
  const [listed, setListed] = useState<readonly ScheduledOccurrence[]>([]);
  const phaseRef = useRef<"ringing" | "checks" | "recital">("ringing");
  /** Say when it rings again, then go. Never stay: the ring needs this route free. */
  const showSnoozed = (reringAtUtc: string) => {
    const at = generation.current;
    setSnoozedUntil(new Date(reringAtUtc).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }));
    setTimeout(() => {
      if (generation.current === at) router.replace("/(tabs)");
    }, 1800);
  };
  useEffect(() => {
    let live = true;
    let signalled = false;
    const observe = (value: RingingState | null) => {
      if (!live) return;
      if (value && value.occurrenceId !== lastNativeId.current) {
        // The first answer only names the ring this screen opened for. Counting it as a new ring
        // would void a Stop that is already being held.
        if (identified.current) generation.current++;
        lastNativeId.current = value.occurrenceId;
        setSnoozedUntil(null);
        setEnded(false);
        setGoodMorning(false);
      }
      if (value) sawNativeRing.current = true;
      identified.current = true;
      if (value?.kind === "scheduled") sawRealRing.current = true;
      setRinging(value);
    };
    void nativeAlarm.getRinging().then((r) => !signalled && observe(r), () => !signalled && observe(null));
    void nativeAlarm.getCapabilities().then((c) => live && setEngineSnoozes(c.snooze), () => {});
    void nativeAlarm.list().then((l) => live && setListed(l), () => {});
    const sub = nativeAlarm.addListener((event) => {
      if (event.type === "ringing") {
        signalled = true;
        observe(event.ringing);
      }
      if (event.type === "stopped" || event.type === "snoozed") {
        signalled = true;
        const mine = lastNativeId.current === event.occurrenceId;
        if (mine) lastNativeId.current = null;
        // Stopped or snoozed from the system's own buttons while the verse is open.
        if (mine && phaseRef.current === "ringing" && !beginning.current) {
          if (event.type === "stopped") setEnded(true);
          else showSnoozed(event.reringAtUtc);
        }
        setRinging((r) => (r && r.occurrenceId !== event.occurrenceId ? r : null));
      }
    });
    return () => {
      live = false;
      generation.current++;
      sub.remove();
    };
  }, []);
  const ring = ringing ?? null;

  // Keep the active checks and mode stable if another ring arrives or the account changes.
  const [startedAlarm, setStartedAlarm] = useState<(typeof alarms)[number] | null>(null);
  const [startedTest, setStartedTest] = useState<boolean | null>(null);
  const nativeRecord = findAlarmByRequestedId(alarms, ringAlarmId(params, ring) ?? undefined);
  const alarm = startedAlarm ?? nativeRecord;
  const isTest = isTestRing(params, ring);
  const retiredFollowUp = isRetiredAlarmEvent(params);
  const alarmType: "verse" | "normal" = alarm?.alarmType ?? "verse";
  const checks = checksForAlarm(alarm ?? {});
  // The verse for the recital: the alarm record, else the native offline cache (§4.8, QA-11d), but
  // the cache only once the alarms have finished loading: until then, Stop only.
  const cachedRef = cachedReference(ring, (book) => t(`bible.books.${book}` as "bible.books.JHN"));
  const verse = recitalVerse(alarm ?? null, ring, cachedRef, alarmsLoaded);
  const fromAlarmKit = params.fromAlarmKit === "true";
  const [openedAt] = useState(() => new Date());
  const progressKey = checkProgressKey(user?.id ?? "guest", params.alarmId ?? ring?.alarmId ?? "", openedAt, isTest);
  /**
   * Fixed when the checks first start (D-027): a sign-in or a late native read that changes
   * `progressKey` mid-run can't remount the checks and restart their clock. The run key is this
   * screen's own, so a snoozed or repeated ring of the same alarm that day starts fresh.
   */
  const [checkRun, setCheckRun] = useState<{ progressKey: string; runKey: string } | null>(null);
  const beginCheckRun = () =>
    setCheckRun((run) => run ?? { progressKey, runKey: checkRunKey(progressKey, openedAt.getTime()) });
  useEffect(() => {
    if (!checkRun) return;
    const { runKey } = checkRun;
    return () => clearCheckAttempts(runKey);
  }, [checkRun]);

  const [phase, setPhase] = useState<"ringing" | "checks" | "recital">("ringing");
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  /** The verse fixed when the checks or recital begin, so a record that loads later can't swap it mid-recital. */
  const [startedVerse, setStartedVerse] = useState<RecitalVerse | null>(null);
  const recital = startedVerse ?? verse;
  // The ring this screen is about: another one during the checks or recital gets its own Stop (QA-11a).
  const [currentOccurrenceId, setCurrentOccurrenceId] = useState<string | null>(params.occurrenceId ?? null);
  useEffect(() => {
    setCurrentOccurrenceId((current) => adoptOccurrenceId(current, phase, ring));
  }, [phase, ring]);
  const [occurrence, setOccurrence] = useState<AlarmOccurrence | null>(null);

  // Analytics: once per screen (BW-G2-09). Synchronous and never throws.
  const tracked = useRef(false);
  useEffect(() => {
    if (tracked.current || ringing === undefined) return;
    tracked.current = true;
    trackAlarmRingShown({ occurrenceKind: isTest ? "test" : ring ? "scheduled" : null, coldStart: null, signedIn: !!user });
  }, [ringing, ring, isTest, user]);

  // Stopped: the checks and recital that follow are still the alarm layer.
  useEffect(() => {
    if (phase === "checks" || phase === "recital") markAlarmStopped();
  }, [phase]);

  useEffect(() => {
    if (!retiredFollowUp) return;
    void nativeAlarm.stop({ reason: "slide" });
    router.replace("/(tabs)");
  }, [retiredFollowUp, router]);

  useEffect(() => {
    if (!retiredFollowUp && nativeRecord && shouldConsumeOneTimeAlarm({
      scheduleType: nativeRecord.scheduleType,
      isTest,
      isNativeOccurrence: params.nativeOccurrence === "true" || (!!ring && ring.kind === "scheduled"),
    })) {
      markOneTimeAlarmConsumed(nativeRecord.id);
    }
  }, [nativeRecord?.id, nativeRecord?.scheduleType, isTest, markOneTimeAlarmConsumed, params.nativeOccurrence, ring, retiredFollowUp]);

  // The system's own Stop already silenced it (AlarmKit launch): go on to the checks or recital.
  const launchStarted = useRef(false);
  useEffect(() => {
    if (retiredFollowUp || !fromAlarmKit || !verse || launchStarted.current) return;
    if (!alarmsLoaded) return;
    launchStarted.current = true;
    if (alarmType === "normal") {
      setGoodMorning(true);
      router.replace("/(tabs)");
      return;
    }
    setStartedAlarm(alarm ?? null);
    setStartedTest(isTest);
    setStartedVerse(verse);
    setOccurrence(occurrenceFromRing(ringParamsForRecital(params, ring, listed), occurrenceIdFor));
    if (checks.length) beginCheckRun();
    setPhase(checks.length ? "checks" : "recital");
  }, [verse, fromAlarmKit, checks.length, retiredFollowUp, params, ring, listed, alarmsLoaded, alarmType]);

  // ── Sound ──────────────────────────────────────────────────────────────────
  // The native alarm owns the sound (AlarmService, AlarmKit). The JS player plays only for a
  // preview test ring that nothing native is ringing (Settings → preview).
  const soundRef = useRef<AudioPlayer | null>(null);
  const stoppedRef = useRef(false);
  const playbackTaskRef = useRef<Promise<void>>(Promise.resolve());
  const previewSound = isTest && ringing === null && !fromAlarmKit;
  useEffect(() => {
    if (!previewSound || !alarm || sawRealRing.current || sawNativeRing.current) return;
    let mounted = true;
    playbackTaskRef.current = playbackTaskRef.current.then(async () => {
      if (!mounted || stoppedRef.current) return;
      try {
        await setAudioModeAsync({
          playsInSilentMode: true,
          interruptionMode: "doNotMix",
          allowsRecording: false,
          shouldPlayInBackground: true,
          shouldRouteThroughEarpiece: false,
        });
        const meta = alarm.soundId ? getSoundById(alarm.soundId) : null;
        const sound = createAudioPlayer(meta ? meta.getSource() : require("@/assets/sounds/bright/chirps.mp3"));
        sound.loop = true;
        if (!mounted || stoppedRef.current) {
          sound.remove();
          return;
        }
        soundRef.current = sound;
        sound.play();
      } catch {
        // A preview without sound is fine.
      }
    });
    return () => {
      mounted = false;
      soundRef.current?.pause();
      soundRef.current?.remove();
      soundRef.current = null;
    };
  }, [previewSound, alarm]);

  const [silent, setSilent] = useState(false);
  const interrupted = secondRingOffered(phase, ring, currentOccurrenceId);
  const version = generation.current;
  // A second ring has its own Stop. Ignore late callbacks, including delayed dismissal.
  const stillCurrent = () => !interrupted && generation.current === version;
  const stopAlarm = async (requirePause = false, reason: StopReason = "slide") => {
    try {
      if (!stillCurrent()) throw new Error("Alarm changed");
      stoppedRef.current = true;
      // Start native first. A stalled bridge must never keep a local test ringing.
      const [result] = await Promise.all([
        nativeAlarm.stop({ occurrenceId: ring?.occurrenceId, reason }),
        (async () => {
          try {
            soundRef.current?.pause();
          } finally {
            soundRef.current?.remove();
            soundRef.current = null;
          }
          await playbackTaskRef.current;
        })(),
      ]);
      await confirmSilence(result, () => nativeAlarm.getRinging(), stillCurrent);
      if (phase === "recital") setSilent(true);
    } catch (error) {
      // Background pauses leave Stop on screen. Explicit transitions must abort.
      if (requirePause) throw error;
    }
  };

  // Stop first (D-003, BW-G2-08): a verse recital is rewarded, never enforced, so the sound is
  // silenced as the recital begins, also after wake-up checks (D-024 keeps it ringing only through
  // the checks). Nothing here waits on scoring, transcription, network or access.
  useEffect(() => {
    if (interrupted) return;
    if (phase === "recital" && alarmType === "verse") void stopAlarm();
    else setSilent(false);
    // stopAlarm is re-created each render; the phase change is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, alarmType, interrupted, version]);

  const leave = async (alreadyStopped = false, to?: Href) => {
    if (!stillCurrent()) return;
    await completeAlarmDismissal({
      requestUnlock: Platform.OS === "android" ? requestAndroidDeviceUnlock : undefined,
      stopAlarm: () => alreadyStopped ? Promise.resolve() : stopAlarm(true),
      navigateHome: () => stillCurrent() && router.replace(to ?? (returnToAlarmHelp(params, sawRealRing.current)
        ? (hrefForScreen("me.alarmHelp", {}) + "?testFinished=1") as Href
        : "/(tabs)")),
    }).catch(() => {});
    if (!stillCurrent()) return;
    await AsyncStorage.removeItem(checkRun?.progressKey ?? progressKey).catch(() => {});
    if (checkRun) clearCheckAttempts(checkRun.runKey);
  };

  // ── Actions ────────────────────────────────────────────────────────────────
  /** Stop without reciting: silence, a quiet "good morning", then Home. Never shamed (D-003). */
  const stopAndLeave = async () => {
    if (!await stopAlarm(true).then(() => stillCurrent(), () => false)) return;
    // Also the checks' in-app Stop (D-027): back on the ring phase for the good-morning caption.
    setPhase("ringing");
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setGoodMorning(true);
    setTimeout(() => void leave(true), 900);
  };

  /** The microphone on the ringing verse was tapped: go straight to listening. */
  const [startNow, setStartNow] = useState(false);
  /**
   * One start at a time: a second tap would read the ring after native has forgotten it. A repeat
   * tap still silences, so a stalled start can never leave the alarm without a Stop.
   */
  const beginOnce = async () => {
    if (beginning.current) {
      void nativeAlarm.stop({ reason: "slide" }).catch(() => {});
      return;
    }
    beginning.current = true;
    try {
      await beginChallenge.current();
    } finally {
      beginning.current = false;
    }
  };

  /** "Say today's verse": wake-up checks first while it rings (D-024), then the recital. */
  const beginChallenge = useRef<() => Promise<void>>(async () => {});
  beginChallenge.current = async () => {
    // Decision in lib/alarmStopPath.ts, covered by the stop-path tests.
    const plan = planSlideToStop({ alarmLoaded: !!verse, checksCount: checks.length });
    if (!plan.proceed) return;
    if (plan.nextPhase === "home") {
      await stopAndLeave();
      return;
    }
    // Silencing never waits for an unlock (contract §4.6): stop first; the unlock only guards
    // the checks and the recital that follow.
    if (plan.stopRingingNow && !await stopAlarm(true).then(() => stillCurrent(), () => false)) return;
    if (Platform.OS === "android" && !(await requestAndroidDeviceUnlock())) {
      if (plan.stopRingingNow && stillCurrent()) setEnded(true);
      return;
    }
    if (!stillCurrent()) return;
    // The ring's occurrence and snooze count, captured before native forgets the ring.
    setStartedAlarm(alarm ?? null);
    setStartedTest(isTest);
    setStartedVerse(verse);
    setOccurrence(occurrenceFromRing(ringParamsForRecital(params, ring, listed), occurrenceIdFor));
    if (plan.nextPhase === "recital") {
      // Silence was confirmed above, so the recital opens without a Stop page in between.
      setSilent(true);
      setStartNow(true);
    }
    if (plan.nextPhase === "checks") beginCheckRun();
    setPhase(plan.nextPhase);
  };

  const snooze = async () => {
    const result = await nativeAlarm.snooze({ occurrenceId: ring?.occurrenceId }).catch(() => null);
    if (result?.snoozed && stillCurrent()) showSnoozed(result.reringAtUtc);
  };

  const handleReturnToRinging = () => setPhase("ringing");

  // ── Hold to stop ─────────────────────────────────────────────────────────────
  const hold = useRef(new Animated.Value(0)).current;
  const holding = useRef<Animated.CompositeAnimation | null>(null);
  const stopHeld = useRef(stopAndLeave);
  stopHeld.current = stopAndLeave;
  const onHoldStart = () => {
    setHeld(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    holding.current = Animated.timing(hold, { toValue: 1, duration: STOP_HOLD_MS, easing: Easing.linear, useNativeDriver: false });
    holding.current.start(({ finished }) => {
      // The latest render's Stop: a hold that outlives a render still stops whatever rings now.
      if (finished) void stopHeld.current();
    });
  };
  const onHoldEnd = () => {
    setHeld(false);
    holding.current?.stop();
    Animated.timing(hold, { toValue: 0, duration: 150, useNativeDriver: false }).start();
  };
  const ringOffset = hold.interpolate({ inputRange: [0, 1], outputRange: [HOLD_CIRCUMFERENCE, 0] });

  // ── Phases after the ring ────────────────────────────────────────────────────
  if (retiredFollowUp) return <View style={styles.fill} />;

  /** Another alarm rang during the checks or recital: an in-app Stop for it, over the flow. */
  const withSecondRingStop = (flow: React.ReactElement) => (
    <View style={styles.fillPlain}>
      <View style={styles.fillPlain} pointerEvents={interrupted ? "none" : "auto"}
        accessibilityElementsHidden={interrupted} importantForAccessibility={interrupted ? "no-hide-descendants" : "auto"}>
        {flow}
      </View>
      {secondRingOffered(phase, ring, currentOccurrenceId) && (
        <View style={[styles.secondRing, { top: insets.top + 8 }]} testID="alarm-second-ring">
          <Text style={styles.secondRingText}>{t("alarm.ringing.anotherAlarm")}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("alarm.ringing.stop")}
            onPress={() => void nativeAlarm.stop({ occurrenceId: ring?.occurrenceId, reason: "slide" }).catch(() => {})}
            style={({ pressed }) => [styles.secondRingStop, pressed && styles.pressed]}
            testID="alarm-second-ring-stop"
          >
            <Text style={styles.holdText}>{t("alarm.ringing.stop")}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );

  if (phase === "checks" && alarm && checkRun) {
    return withSecondRingStop(
      <WakeUpCheckFlow
        key={checkRun.runKey}
        checks={checks}
        difficulty={alarm.mathDifficulty ?? 2}
        progressKey={checkRun.progressKey}
        runKey={checkRun.runKey}
        onComplete={() => setPhase("recital")}
        onReturnToRinging={handleReturnToRinging}
        onStop={() => void stopAndLeave()}
      />,
    );
  }

  if (phase === "recital" && recital) {
    // Keep a visible Stop while the native silencing promise is still in flight.
    if (!silent && interrupted) return (withSecondRingStop(<View />));
    if (!silent) return (
      <View style={[styles.fill, styles.crash]}>
        <Pressable accessibilityRole="button" onPress={() => void stopAndLeave()} style={styles.primary}>
          <Text style={styles.primaryText}>{t("alarm.ringing.stop")}</Text>
        </Pressable>
      </View>
    );
    return withSecondRingStop(
      <RecitalFlow
        alarmId={recital.alarmId}
        alarmType={recital.source === "cache" ? "verse" : alarmType}
        verseReference={recital.reference}
        verseText={recital.text}
        interrupted={interrupted}
        verseMode={startedAlarm?.verseMode}
        startNow={startNow}
        isTest={(startedTest ?? isTest) || occurrence?.kind === "test"}
        completedWakeUpChecks={checks}
        occurrence={occurrence}
        onDismiss={() => void leave()}
        // Confirms silence once more, then the result opens on its own route, after this screen has gone.
        onFinished={() => void leave(false, hrefForScreen("activity.wakeResult", {}) as Href)}
        onReturnToRinging={handleReturnToRinging}
        onAlarmStop={stopAlarm}
        onBeforeRecording={() => stopAlarm(true)}
      />,
    );
  }

  // ── The ring ───────────────────────────────────────────────────────────────
  const reference = cachedRef ?? (alarm?.verseRef || null);
  const action = primaryAction(!!verse);
  const canBegin = alarmsLoaded && action === "recital" && alarmType === "verse" && !!verse?.text;
  const time = now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const minutes = ring?.cached?.spec.snooze.minutes ?? 9;

  // D-046: straight to the verse. Its microphone needs no permission or network to stop the alarm.
  // Not while Stop is being held: swapping the page would cancel the hold.
  if (canBegin && verse && !checks.length && !goodMorning && !snoozedUntil && !held) {
    return (
      <View style={styles.fill} testID="alarm-ringing-verse">
        {Platform.OS !== "web" && <StatusBar hidden />}
        <ReciteVisible
          reference={verse.reference}
          text={verse.text}
          verseMode={alarm?.verseMode ?? "memory"}
          ringing={!ended}
          onContinue={() => void beginOnce()}
          onLeave={ended ? () => void leave(true) : undefined}
        />
      </View>
    );
  }

  return (
    <View style={styles.fill} testID="alarm-ringing-screen">
      {Platform.OS !== "web" && <StatusBar hidden />}
      <ScrollView contentContainerStyle={styles.summary} style={{ flex: 1 }}>
        <View style={styles.scene}>
          <Image source={require("@/assets/illustrations/v3/forest-dawn.webp")} style={StyleSheet.absoluteFill} resizeMode="cover" accessible={false} />
          <Image source={require("@/assets/illustrations/v3/dove-v3-wave.webp")} style={styles.dove} resizeMode="contain" accessible={false} />
        </View>
        <View style={styles.top}>
          {isTest && <Text style={styles.badge}>{t("alarm.ringing.test")}</Text>}
          <Text style={styles.label} accessibilityRole="header">{t("alarm.ringing.goodMorning")}</Text>
          <Text style={styles.time} adjustsFontSizeToFit numberOfLines={1}>{time}</Text>
          {alarmsLoaded && alarm?.name ? <Text numberOfLines={2} style={styles.reference}>{alarm.name}</Text> : null}
          {canBegin && reference && (
            <View style={styles.passage}>
              <Text style={styles.label}>{t("wakeFlow.word")}</Text>
              <Text style={styles.reference}>{reference} · {alarmVerseEditionLabel()}</Text>
              <Text style={styles.reference}>{t("wakeFlow.checkFirst")}</Text>
            </View>
          )}
        </View>
      </ScrollView>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 24 }]}>
        {canBegin && !goodMorning && !snoozedUntil && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("alarm.ringing.wakeUpCheck")}
            onPress={() => void beginOnce()}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
            testID="alarm-ringing-recital"
          >
            <Text style={styles.primaryText}>{t("alarm.ringing.wakeUpCheck")}</Text>
          </Pressable>
        )}

        {goodMorning ? (
          <Text style={styles.goodMorning} accessibilityLiveRegion="polite">{isTest ? t("wakeFlow.testComplete") : t("alarm.ringing.goodMorning")}</Text>
        ) : (
          <View style={styles.controls}>
            {alarmsLoaded && !!verse && snoozeOffered(ring, engineSnoozes) && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("alarm.ringing.snoozeFor", { count: minutes })}
                onPress={() => void snooze()}
                style={({ pressed }) => [styles.snooze, pressed && styles.pressed]}
                testID="alarm-ringing-snooze"
              >
                <Text style={styles.snoozeText}>{t("alarm.ringing.snoozeFor", { count: minutes })}</Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("alarm.ringing.stop")}
              accessibilityHint={t("alarm.ringing.holdHint")}
              accessibilityActions={[{ name: "activate" }]}
              onAccessibilityAction={() => void stopAndLeave()}
              onPressIn={onHoldStart}
              onPressOut={onHoldEnd}
              hitSlop={12}
              style={styles.holdTarget}
              testID="alarm-ringing-stop"
            >
              <Svg width={HOLD_SIZE} height={HOLD_SIZE} style={StyleSheet.absoluteFill}>
                <Circle cx={HOLD_SIZE / 2} cy={HOLD_SIZE / 2} r={HOLD_RADIUS} stroke={C["alarm.surface"]} strokeWidth={HOLD_STROKE} fill="none" />
                <AnimatedCircle
                  cx={HOLD_SIZE / 2}
                  cy={HOLD_SIZE / 2}
                  r={HOLD_RADIUS}
                  stroke={C["alarm.holdRing"]}
                  strokeWidth={HOLD_STROKE}
                  fill="none"
                  strokeDasharray={`${HOLD_CIRCUMFERENCE} ${HOLD_CIRCUMFERENCE}`}
                  strokeDashoffset={ringOffset}
                  strokeLinecap="round"
                  transform={`rotate(-90 ${HOLD_SIZE / 2} ${HOLD_SIZE / 2})`}
                />
              </Svg>
              <View style={styles.holdButton}>
                <Text style={styles.holdText} numberOfLines={1} adjustsFontSizeToFit>{t("alarm.ringing.stop")}</Text>
              </View>
            </Pressable>
          </View>
        )}
        {/* Stop stays on screen even for this moment: only the caption changes. */}
        {!goodMorning && (
          <Text style={styles.holdCaption} accessibilityLiveRegion="polite">
            {snoozedUntil ? t("wakeFlow.snoozed", { time: snoozedUntil }) : t("alarm.ringing.holdToStop")}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: L["bg.canvas"] },
  summary: { flexGrow: 1 },
  scene: { height: 202, backgroundColor: L["bg.info"], overflow: "hidden" },
  passage: { alignSelf: "stretch", gap: 6, padding: 16, marginTop: 10, backgroundColor: L["bg.info"], borderRadius: 18 },
  fillPlain: { flex: 1 },
  crash: { alignItems: "center", justifyContent: "center", gap: 24, paddingHorizontal: 24 },
  secondRing: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 20,
    backgroundColor: C["alarm.surface"],
  },
  secondRingText: { flex: 1, color: C["alarm.text"], fontSize: 16, fontFamily: "Inter_600SemiBold" },
  secondRingStop: {
    minHeight: 64,
    minWidth: 96,
    borderRadius: 32,
    paddingHorizontal: 16,
    backgroundColor: C["alarm.dusk"],
    alignItems: "center",
    justifyContent: "center",
  },
  top: { alignItems: "center", padding: 20, gap: 6, marginTop: -16, backgroundColor: L["bg.canvas"], borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  badge: { color: L["text.accent"], backgroundColor: L["bg.streak"], paddingHorizontal: 14, paddingVertical: 6, borderRadius: 12, overflow: "hidden", fontFamily: "Inter_700Bold" },
  label: { color: L["text.link"], fontSize: 16, fontFamily: "Inter_700Bold", textAlign: "center" },
  time: { color: L["text.primary"], fontSize: 72, fontFamily: "Inter_700Bold", letterSpacing: -2 },
  reference: { color: L["text.secondary"], fontSize: 16, fontFamily: "Inter_500Medium", textAlign: "center" },
  dove: { width: 110, height: 88, position: "absolute", right: "12%", bottom: 15 },
  bottom: { alignItems: "center", paddingHorizontal: 16, gap: 10, paddingTop: 10 },
  primary: {
    minHeight: 64,
    alignSelf: "stretch",
    borderRadius: 18,
    backgroundColor: L["fill.brand"],
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  primaryText: { color: L["bg.surface"], fontSize: 20, fontFamily: "Inter_700Bold", textAlign: "center" },
  controls: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 16, maxWidth: "100%" },
  snooze: {
    minHeight: 64,
    flexShrink: 1,
    minWidth: 86,
    paddingHorizontal: 20,
    borderRadius: 32,
    backgroundColor: C["alarm.surface"],
    alignItems: "center",
    justifyContent: "center",
  },
  snoozeText: { color: C["alarm.text"], fontSize: 18, fontFamily: "Inter_600SemiBold" },
  holdTarget: { width: HOLD_SIZE, height: HOLD_SIZE, alignItems: "center", justifyContent: "center" },
  holdButton: {
    width: HOLD_SIZE - 2 * HOLD_STROKE - 8,
    height: HOLD_SIZE - 2 * HOLD_STROKE - 8,
    borderRadius: HOLD_SIZE,
    backgroundColor: C["alarm.dusk"],
    alignItems: "center",
    justifyContent: "center",
  },
  holdText: { color: C["alarm.text"], fontSize: 18, fontFamily: "Inter_700Bold", paddingHorizontal: 6 },
  holdCaption: { color: L["text.secondary"], fontSize: 15, fontFamily: "Inter_500Medium" },
  goodMorning: { color: L["text.primary"], fontSize: 28, fontFamily: "Inter_700Bold", minHeight: 96, textAlignVertical: "center" },
  pressed: { opacity: 0.85 },
});
