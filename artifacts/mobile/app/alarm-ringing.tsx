import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Dimensions,
  PanResponder,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import * as Haptics from "expo-haptics";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { useAlarms } from "@/context/AlarmContext";
import { useAuth } from "@/context/AuthContext";
import { getSoundById } from "@/constants/alarmSounds";
import RecitalFlow from "@/components/recital/RecitalFlow";
import WakeUpCheckFlow from "@/components/recital/WakeUpCheckFlow";
import { checksForAlarm, checkProgressKey, isRetiredAlarmEvent } from "@/lib/wakeUpChecks";
import { stopNativeAndroidAlarm } from "@/lib/androidAlarmNative";
import {
  findAlarmByRequestedId,
  shouldConsumeOneTimeAlarm,
} from "@/lib/androidAlarmLogic";
import { requestAndroidDeviceUnlock } from "@/lib/androidKeyguard";
import { completeAlarmDismissal } from "@/lib/alarmDismissal";
import { planSlideToStop } from "@/lib/alarmStopPath";
import { markAlarmStopped, useAlarmLayerScreen } from "@/features/shell/alarmSession";
import { occurrenceIdFor } from "@/features/alarm";
import { occurrenceFromRing } from "@/lib/alarmRecital";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const SLIDE_THRESHOLD = SCREEN_WIDTH * 0.55;
const TRACK_WIDTH = SCREEN_WIDTH - 64;
const THUMB_SIZE = 56;

function useCurrentTime() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function formatClock(date: Date) {
  let h = date.getHours();
  const m = date.getMinutes().toString().padStart(2, "0");
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return { time: `${h}:${m}`, ampm };
}

export default function AlarmRingingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    alarmId: string;
    type: "verse" | "wakeup";
    isTest?: string;
    fromAlarmKit?: string;
    nativeOccurrence?: string;
    occurrenceId?: string;
    scheduledForUtc?: string;
    snoozeCount?: string;
  }>();
  // The alarm layer (navigation contract §3.4): while this screen is up, the
  // root layout neither redirects away from it nor draws a gate over it.
  useAlarmLayerScreen(params);
  const { alarms, markOneTimeAlarmConsumed } = useAlarms();
  const { user, profile } = useAuth();
  const now = useCurrentTime();
  const [guestTranslation, setGuestTranslation] = useState<string>("NIV");

  // For guest users (no profile), read translation from AsyncStorage
  // Key matches the one written by settings.tsx: "@bible_wake_preferred_translation"
  useEffect(() => {
    if (!user && !profile) {
      AsyncStorage.getItem("@bible_wake_preferred_translation")
        .then((val) => { if (val) setGuestTranslation(val); })
        .catch(() => {});
    }
  }, [user, profile]);
  const { time, ampm } = formatClock(now);

  // Never substitute another alarm on a cold launch. A notification can carry
  // an alarm id while the provider is still hydrating; rendering null until
  // that exact record is available prevents completing the wrong alarm.
  const alarm = findAlarmByRequestedId(alarms, params.alarmId);
  const isTest = params.isTest === "true";
  const retiredFollowUp = isRetiredAlarmEvent(params);

  useEffect(() => {
    if (!retiredFollowUp) return;
    void stopNativeAndroidAlarm().catch(() => {});
    router.replace("/(tabs)");
  }, [retiredFollowUp]);

  useEffect(() => {
    if (!retiredFollowUp && alarm && shouldConsumeOneTimeAlarm({
      scheduleType: alarm.scheduleType,
      isTest,
      isNativeOccurrence: params.nativeOccurrence === "true",
    })) {
      markOneTimeAlarmConsumed(alarm.id);
    }
  }, [alarm?.id, alarm?.scheduleType, isTest, markOneTimeAlarmConsumed, params.nativeOccurrence, retiredFollowUp]);
  // The alarm record determines its challenge; notification type does not.
  // Every alarm always needs some challenge (verse recital or typed phrase),
  // so this always resolves to a real value once the alarm has loaded.
  const alarmType: "verse" | "normal" = alarm?.alarmType ?? "verse";

  // When launched via AlarmKit dismiss, the native alarm UI already handled sound
  // and the user already slid to stop at the native level — skip straight to
  // the recital/challenge flow (both "verse" and "normal" alarms need one).
  const fromAlarmKit = params.fromAlarmKit === "true";
  const checks = checksForAlarm(alarm ?? {});
  const [openedAt] = useState(() => new Date());
  const progressKey = checkProgressKey(user?.id ?? "guest", params.alarmId, openedAt, isTest);
  const launchStarted = useRef(false);
  const [phase, setPhase] = useState<
    "ringing" | "checks" | "recital" | "preparing"
  >(fromAlarmKit ? "preparing" : "ringing");

  // Stopped: the checks and recital that follow are still the alarm layer.
  useEffect(() => {
    if (phase === "checks" || phase === "recital") markAlarmStopped();
  }, [phase]);

  // Stop first (D-003, BW-G2-08): a verse recital is rewarded, never enforced, so the sound is
  // silenced as the recital begins, also after wake-up checks (D-024 keeps it ringing only through
  // the checks). Nothing here waits on scoring, transcription, network or access.
  useEffect(() => {
    if (phase === "recital" && alarmType === "verse") void stopAlarm();
    // stopAlarm is re-created each render; the phase change is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, alarmType]);

  // The occurrence a recital settles against, when the ring carried one (settlement contract).
  const [occurrence] = useState(() => occurrenceFromRing(params, occurrenceIdFor));

  useEffect(() => {
    if (retiredFollowUp || !fromAlarmKit || !alarm || launchStarted.current) return;
    launchStarted.current = true;
    setPhase(checks.length ? "checks" : "recital");
  }, [alarm?.id, fromAlarmKit, checks.length, retiredFollowUp]);

  const soundRef = useRef<AudioPlayer | null>(null);
  const alarmStopRef = useRef(false);
  const playbackTaskRef = useRef<Promise<void>>(Promise.resolve());

  const thumbX = useRef(new Animated.Value(0)).current;
  const trackOpacity = useRef(new Animated.Value(1)).current;
  const [slid, setSlid] = useState(false);

  useEffect(() => {
    let mounted = true;
    const playAlarm = async () => {
      if (!mounted || !alarm || retiredFollowUp || alarmStopRef.current) return;
      // Android playback is owned by the foreground AlarmService. Starting a
      // second JS audio player here would layer duplicate audio over the service.
      if (Platform.OS === "android" && !isTest) return;
      try {
        // Native Android delivery remains owned by AlarmService. Configure the
        // JS player for iOS/background playback and foreground alarm tests.
        await setAudioModeAsync({
          playsInSilentMode: true,
          interruptionMode: "doNotMix",
          allowsRecording: false,
          shouldPlayInBackground: true,
          shouldRouteThroughEarpiece: false,
        });
        const soundId = alarm?.soundId;
        const soundMeta = soundId ? getSoundById(soundId) : null;
        const source = soundMeta
          ? soundMeta.getSource()
          : require("@/assets/sounds/bright/chirps.mp3");
        const sound = createAudioPlayer(source);
        sound.loop = true;
        sound.volume = 1;
        if (!mounted || alarmStopRef.current) {
          sound.remove();
          return;
        }
        soundRef.current = sound;
        sound.play();
      } catch (_) {}
    };
    // Serialize session configuration so pausing can await any in-flight
    // playback setup before the microphone enables recording.
    playbackTaskRef.current = playbackTaskRef.current.then(playAlarm);
    return () => {
      mounted = false;
      soundRef.current?.pause();
      soundRef.current?.remove();
      soundRef.current = null;
    };
  }, [alarm, isTest, retiredFollowUp]);

  const stopAlarm = async (requirePause = false) => {
    alarmStopRef.current = true;
    let nativeStopError: unknown;
    if (!isTest) {
      await stopNativeAndroidAlarm().catch((error) => { nativeStopError = error; });
    }
    await playbackTaskRef.current;
    try {
      soundRef.current?.pause();
      soundRef.current?.remove();
      soundRef.current = null;
    } catch (error) {
      if (requirePause) throw error;
    }
    if (requirePause && nativeStopError) throw nativeStopError;
  };

  // PanResponder is created once. Read the current hydrated alarm, not its
  // initial empty-render closure, when the slide animation finishes.
  const beginChallenge = useRef<() => Promise<void>>(async () => {});
  beginChallenge.current = async () => {
    // Decision extracted to lib/alarmStopPath.ts for the stop-path tests.
    const plan = planSlideToStop({
      alarmLoaded: !!alarm,
      checksCount: checks.length,
    });
    if (!plan.proceed) return;
    if (plan.nextPhase === "home") {
      // No alarm record (offline cold start): silence the native alarm and
      // leave. Nothing here needs the record (native alarm contract §4.1).
      setSlid(true);
      await handleDismiss();
      return;
    }
    // Silencing never waits for an unlock (contract §4.6): stop first; the
    // unlock only guards the checks and the recital that follow.
    if (plan.stopRingingNow) await stopAlarm();
    if (Platform.OS === "android" && !(await requestAndroidDeviceUnlock())) {
      thumbX.setValue(0);
      trackOpacity.setValue(1);
      return;
    }
    setSlid(true);
    setPhase(plan.nextPhase);
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !slid,
      onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dx) > 5,
      onPanResponderMove: (_, gs) => {
        const x = Math.max(0, Math.min(gs.dx, TRACK_WIDTH - THUMB_SIZE));
        thumbX.setValue(x);
      },
      onPanResponderRelease: async (_, gs) => {
        if (gs.dx >= SLIDE_THRESHOLD) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          Animated.parallel([
            Animated.timing(thumbX, {
              toValue: TRACK_WIDTH - THUMB_SIZE,
              duration: 120,
              useNativeDriver: true,
            }),
            Animated.timing(trackOpacity, {
              toValue: 0,
              duration: 220,
              useNativeDriver: true,
            }),
          ]).start(() => {
            void beginChallenge.current();
          });
        } else {
          Animated.spring(thumbX, {
            toValue: 0,
            useNativeDriver: true,
            tension: 80,
            friction: 10,
          }).start();
        }
      },
    })
  ).current;

  const handleDismiss = async () => {
    await completeAlarmDismissal({
      requestUnlock:
        Platform.OS === "android" ? requestAndroidDeviceUnlock : undefined,
      stopAlarm,
      navigateHome: () => router.replace("/(tabs)"),
    });
    await AsyncStorage.removeItem(progressKey).catch(() => {});
  };

  const handleReturnToRinging = async () => {
    const wasStopped = alarmStopRef.current;
    alarmStopRef.current = false;
    setPhase("ringing");
    setSlid(false);
    thumbX.setValue(0);
    trackOpacity.setValue(1);
    if (!wasStopped || (Platform.OS === "android" && !isTest)) return;
    try {
      await setAudioModeAsync({
        playsInSilentMode: true,
        interruptionMode: "doNotMix",
        allowsRecording: false,
        shouldPlayInBackground: true,
        shouldRouteThroughEarpiece: false,
      });
      const soundId = alarm?.soundId;
      const soundMeta = soundId ? getSoundById(soundId) : null;
      const source = soundMeta
        ? soundMeta.getSource()
        : require("@/assets/sounds/bright/chirps.mp3");
      const sound = createAudioPlayer(source);
      sound.loop = true;
      sound.volume = 1;
      soundRef.current = sound;
      sound.play();
    } catch (_) {}
  };

  if (retiredFollowUp || phase === "preparing") {
    return <View style={styles.container} />;
  }

  if (phase === "checks") {
    if (!alarm) return <View style={styles.container} />;
    return (
      <WakeUpCheckFlow
        key={progressKey}
        checks={checks}
        difficulty={alarm.mathDifficulty ?? 2}
        progressKey={progressKey}
        onComplete={() => setPhase("recital")}
        onReturnToRinging={handleReturnToRinging}
      />
    );
  }

  if (phase === "recital") {
    if (!alarm) return <View style={styles.container} />;
    return (
      <RecitalFlow
        alarmId={alarm?.id ?? ""}
        alarmType={alarmType}
        verseReference={alarm?.verseRef ?? ""}
        verseText={alarm?.verseText ?? ""}
        verseVersion={profile?.preferred_translation ?? guestTranslation}
        isTest={params.isTest === "true"}
        completedWakeUpChecks={checks}
        occurrence={occurrence}
        onDismiss={handleDismiss}
        onReturnToRinging={handleReturnToRinging}
        onAlarmStop={stopAlarm}
        onBeforeRecording={() => stopAlarm(true)}
      />
    );
  }

  return (
    <View style={styles.container}>
      {Platform.OS !== "web" && <StatusBar hidden />}
      <View style={[styles.topContent, { paddingTop: insets.top + 40 }]}>
        <Text style={styles.label}>
          {alarmType === "normal" ? "Wake-up Check" : "Recite Verse"}
        </Text>
        <Text style={styles.clockTime}>{time}</Text>
        <Text style={styles.ampm}>{ampm}</Text>
        <Text style={styles.subtitle}>Bible Wake</Text>
      </View>

      <Animated.View style={[styles.slideTrack, { opacity: trackOpacity }]}>
        <Text style={styles.slideHint}>slide to stop</Text>
        <Animated.View
          {...panResponder.panHandlers}
          style={[
            styles.thumb,
            { transform: [{ translateX: thumbX }] },
          ]}
        >
          <Text style={styles.thumbArrow}>›</Text>
        </Animated.View>
      </Animated.View>
      <View style={{ height: insets.bottom + 32 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0D0D0D",
    justifyContent: "space-between",
    alignItems: "center",
  },
  topContent: {
    alignItems: "center",
    gap: 8,
    flex: 1,
    justifyContent: "center",
  },
  label: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    color: "rgba(255,255,255,0.5)",
    textTransform: "uppercase",
    letterSpacing: 1.5,
    marginBottom: 16,
  },
  clockTime: {
    fontSize: 88,
    fontFamily: "Inter_700Bold",
    color: "#FFFFFF",
    letterSpacing: -4,
    lineHeight: 96,
  },
  ampm: {
    fontSize: 22,
    fontFamily: "Inter_400Regular",
    color: "rgba(255,255,255,0.7)",
    marginTop: -8,
  },
  subtitle: {
    fontSize: 16,
    fontFamily: "Inter_500Medium",
    color: "rgba(255,255,255,0.35)",
    marginTop: 16,
    letterSpacing: 2,
    textTransform: "uppercase",
  },
  slideTrack: {
    width: SCREEN_WIDTH - 64,
    height: 64,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderRadius: 32,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    justifyContent: "center",
    alignItems: "flex-start",
    paddingLeft: 4,
    marginBottom: 16,
    overflow: "hidden",
  },
  slideHint: {
    position: "absolute",
    width: "100%",
    textAlign: "center",
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    color: "rgba(255,255,255,0.35)",
    letterSpacing: 1,
  },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 4,
  },
  thumbArrow: {
    fontSize: 28,
    color: "#1C1C1E",
    marginTop: -2,
    marginLeft: 2,
  },
});
